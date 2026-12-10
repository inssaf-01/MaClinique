import { Injectable, UnauthorizedException } from "@nestjs/common";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "./auth.types";

type LoginUser = { id: string; email: string; displayName: string; passwordHash?: string | null; isPlatformAdmin?: boolean; organizationLinks: { organizationId: string; active: boolean; role: string }[]; doctorProfile: { id: string } | null };

@Injectable()
export class AuthService {
  private readonly secret = process.env.AUTH_SECRET ?? "change-me-in-production";
  constructor(private readonly prisma: PrismaService) {}

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, include: { organizationLinks: true, doctorProfile: true } }) as unknown as LoginUser | null;
    if (!user?.passwordHash || !this.verifyPassword(password, user.passwordHash)) throw new UnauthorizedException("Email ou mot de passe incorrect.");
    const session = await this.createSession(user);
    return { ...session, refreshToken: await this.createRefreshToken(user.id) };
  }

  async refresh(rawToken: string) {
    if (!rawToken) throw new UnauthorizedException("Refresh token manquant.");
    const tokenHash = this.hashToken(rawToken);
    const row = await (this.prisma as any).refreshToken.findUnique({ where: { tokenHash }, include: { user: { include: { organizationLinks: true, doctorProfile: true } } } });
    if (!row || row.revokedAt || row.expiresAt <= new Date()) throw new UnauthorizedException("Refresh token invalide ou expiré.");
    // Rotation atomique : un refresh token déjà utilisé ne peut pas être rejoué.
    const rotated = await (this.prisma as any).refreshToken.updateMany({ where: { id: row.id, revokedAt: null, expiresAt: { gt: new Date() } }, data: { revokedAt: new Date() } });
    if (rotated.count !== 1) throw new UnauthorizedException("Refresh token déjà utilisé ou expiré.");
    const session = await this.createSession(row.user as LoginUser);
    return { ...session, refreshToken: await this.createRefreshToken(row.userId) };
  }

  async revoke(rawToken?: string) {
    if (rawToken) await (this.prisma as any).refreshToken.updateMany({ where: { tokenHash: this.hashToken(rawToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  private async createSession(user: LoginUser) {
    const membership = user.organizationLinks.find((link) => link.active);
    if (!membership && !user.isPlatformAdmin) throw new UnauthorizedException("Aucun établissement actif pour ce compte.");
    const organizationId = membership?.organizationId ?? "";
    const roles = user.organizationLinks.filter((link) => link.organizationId === organizationId && link.active).map((link) => link.role);
    // L'administrateur plateforme n'est pas membre d'un établissement : ses
    // droits sont donc la totalité des permissions actives définies en base.
    // Pour les autres comptes, les droits proviennent exclusivement des
    // liaisons RolePermission persistées.
    const permissionRows = user.isPlatformAdmin
      ? await (this.prisma as any).permission.findMany({ where: { isActive: true }, select: { code: true } }).catch(() => [] as { code: string }[])
      : await (this.prisma as any).rolePermission.findMany({ where: { role: { in: roles }, permission: { isActive: true } }, include: { permission: true } }).catch(() => [] as { permission: { code: string } }[]);
    const dynamicPermissions: string[] = user.isPlatformAdmin
      ? (permissionRows as { code: string }[]).map((row) => row.code)
      : (permissionRows as { permission: { code: string } }[]).map((row) => row.permission.code);
    const effectivePermissions: string[] = [...new Set(dynamicPermissions)];
    const authUser: AuthUser = { userId: user.id, organizationId, doctorId: user.doctorProfile?.id ?? null, roles, permissions: effectivePermissions, isPlatformAdmin: Boolean(user.isPlatformAdmin) };
    return { accessToken: this.sign(authUser), user: { id: user.id, name: user.displayName, email: user.email, doctorId: authUser.doctorId, organizationId, roles, permissions: authUser.permissions, isPlatformAdmin: user.isPlatformAdmin } };
  }

  private async createRefreshToken(userId: string) {
    const raw = randomBytes(48).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    // Le secret brut reste uniquement dans le cookie httpOnly ; seule son empreinte est persistée en base.
    await (this.prisma as any).$transaction([
      (this.prisma as any).refreshToken.deleteMany({ where: { userId, OR: [{ expiresAt: { lte: new Date() } }, { revokedAt: { not: null } }] } }),
      (this.prisma as any).refreshToken.create({ data: { tokenHash: this.hashToken(raw), userId, expiresAt } }),
    ]);
    return raw;
  }
  private hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }

  verify(token: string): AuthUser {
    const [encoded, signature] = token.split(".");
    if (!encoded || !signature) throw new UnauthorizedException("Session invalide.");
    const expected = createHmac("sha256", this.secret).update(encoded).digest("base64url");
    if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new UnauthorizedException("Session invalide.");
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as AuthUser & { exp: number };
    if (payload.exp < Date.now()) throw new UnauthorizedException("Session expirée.");
    return payload;
  }

  static hashPassword(password: string) { const salt = randomBytes(16).toString("hex"); return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`; }
  private sign(user: AuthUser) { const encoded = Buffer.from(JSON.stringify({ ...user, exp: Date.now() + 8 * 60 * 60 * 1000 })).toString("base64url"); return `${encoded}.${createHmac("sha256", this.secret).update(encoded).digest("base64url")}`; }
  private verifyPassword(password: string, stored: string) { const [salt, hash] = stored.split(":"); if (!salt || !hash) return false; const actual = scryptSync(password, salt, 64); const expected = Buffer.from(hash, "hex"); return actual.length === expected.length && timingSafeEqual(actual, expected); }
}
