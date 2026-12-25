import { BadRequestException, ConflictException, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "./auth.types";
import { hashPassword, verifyPassword } from "./passwords";

const sessionIncludes = {
  organizationLinks: {
    where: { active: true, organization: { isActive: true } },
    select: { role: true, roleId: true, organizationId: true, active: true, organization: { select: { name: true, isActive: true } } },
    orderBy: [{ organization: { name: "asc" } }, { organizationId: "asc" }],
  },
  doctorProfile: { select: { id: true } },
  nurseProfile: { select: { id: true } },
} satisfies Prisma.UserInclude;

type LoginUser = Prisma.UserGetPayload<{ include: typeof sessionIncludes }>;
type LockedUser = Pick<LoginUser, "authVersion" | "email" | "passwordHash" | "isActive" | "lockedAt" | "failedLoginAttempts">;

const dummyPasswordHash = `scrypt:v1:${"0".repeat(32)}:${"0".repeat(128)}`;

@Injectable()
export class AuthService {
  private readonly secret: string | Buffer;

  constructor(private readonly prisma: PrismaService) {
    const configuredSecret = process.env.AUTH_SECRET?.trim() ?? "";
    const usableSecret = Buffer.byteLength(configuredSecret) >= 32 && configuredSecret !== "change-this-secret-in-development-and-production";
    if (process.env.NODE_ENV === "production" && !usableSecret) {
      throw new Error("AUTH_SECRET doit contenir au moins 32 octets en production.");
    }
    this.secret = usableSecret ? configuredSecret : randomBytes(32);
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, include: sessionIncludes });
    if (user && (!user.isActive || user.lockedAt)) throw new UnauthorizedException("Compte désactivé après trop de tentatives. Contactez un administrateur.");
    const { valid, needsUpgrade } = await verifyPassword(password, user?.passwordHash ?? dummyPasswordHash);
    if (!user?.passwordHash || !valid) {
      if (user) {
        await this.prisma.$transaction(async tx => {
          const current = await this.lockUser(tx, user.id);
          if (!current || current.passwordHash !== user.passwordHash) return;
          const attempts = current.failedLoginAttempts + 1;
          await tx.user.update({ where: { id: user.id }, data: { failedLoginAttempts: attempts, ...(attempts >= 5 ? { isActive: false, lockedAt: new Date(), authVersion: { increment: 1 } } : {}) } });
          if (attempts >= 5) await tx.refreshToken.deleteMany({ where: { userId: user.id } });
        });
      }
      throw new UnauthorizedException(user && user.failedLoginAttempts + 1 >= 5 ? "Compte désactivé après 5 tentatives incorrectes. Contactez un administrateur." : "Email ou mot de passe incorrect.");
    }
    const activeUser = await this.prisma.$transaction(async tx => {
      const current = await this.lockUser(tx, user.id);
      if (!current?.isActive || current.lockedAt || current.passwordHash !== user.passwordHash || current.authVersion !== user.authVersion) throw new UnauthorizedException("Session expirée.");
      return tx.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0 }, include: sessionIncludes });
    });
    const session = await this.createSession(activeUser);
    const upgradedHash = needsUpgrade ? await hashPassword(password) : undefined;
    return { ...session, refreshToken: await this.createRefreshToken(activeUser, undefined, upgradedHash) };
  }

  async refresh(rawToken: string, preferredOrganizationId?: string, requireOrganization = false) {
    if (!rawToken) throw new UnauthorizedException("Refresh token manquant.");
    const tokenHash = this.hashToken(rawToken);
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash }, include: { user: { include: sessionIncludes } } });
    if (!row || row.revokedAt || row.expiresAt <= new Date()) throw new UnauthorizedException("Refresh token invalide ou expiré.");
    const session = await this.createSession(row.user, preferredOrganizationId, requireOrganization);
    const refreshToken = await this.createRefreshToken(row.user, row.id);
    return { ...session, refreshToken };
  }

  async revoke(rawToken?: string) {
    if (rawToken) await this.prisma.refreshToken.updateMany({ where: { tokenHash: this.hashToken(rawToken), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async updateProfile(actor: AuthUser, input: { displayName: string; email: string; currentPassword?: string }) {
    const displayName = input.displayName.trim();
    const email = input.email.trim().toLowerCase();
    if (displayName.length < 2) throw new BadRequestException("Saisissez un nom d’au moins 2 caractères.");

    const existing = await this.prisma.user.findUnique({
      where: { id: actor.userId }, select: { authVersion: true, email: true, passwordHash: true },
    });
    if (!existing || existing.authVersion !== actor.authVersion) throw new UnauthorizedException("Session expirée.");
    const emailChanged = existing.email !== email;
    if (emailChanged && (!input.currentPassword || !existing.passwordHash || !(await verifyPassword(input.currentPassword, existing.passwordHash)).valid)) {
      throw new BadRequestException("Saisissez votre mot de passe actuel pour modifier l’adresse e-mail.");
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const locked = await this.lockUser(tx, actor.userId);
        if (!locked || locked.authVersion !== actor.authVersion) throw new UnauthorizedException("Session expirée.");
        if (locked.email !== existing.email) throw new ConflictException("L’adresse e-mail du profil vient d’être modifiée.");
        const updated = await tx.user.update({
          where: { id: actor.userId }, data: { displayName, email }, select: { id: true, displayName: true, email: true },
        });
        if (emailChanged) await tx.passwordResetChallenge.deleteMany({ where: { userId: actor.userId } });
        return { id: updated.id, name: updated.displayName, email: updated.email };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Cette adresse e-mail est déjà utilisée.");
      }
      throw error;
    }
  }

  async changePassword(actor: AuthUser, currentPassword: string, newPassword: string) {
    const existing = await this.prisma.user.findUnique({ where: { id: actor.userId }, select: { authVersion: true, passwordHash: true } });
    if (!existing || existing.authVersion !== actor.authVersion) throw new UnauthorizedException("Session expirée.");
    if (!existing.passwordHash || !(await verifyPassword(currentPassword, existing.passwordHash)).valid) {
      throw new BadRequestException("Le mot de passe actuel est incorrect.");
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{12,128}$/.test(newPassword)) {
      throw new BadRequestException("Le nouveau mot de passe doit contenir au moins 12 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial.");
    }
    if (newPassword === currentPassword) throw new BadRequestException("Le nouveau mot de passe doit être différent de l’ancien.");
    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction(async tx => {
      const locked = await this.lockUser(tx, actor.userId);
      if (!locked?.isActive || locked.authVersion !== actor.authVersion || locked.passwordHash !== existing.passwordHash) throw new UnauthorizedException("Session expirée.");
      await tx.user.update({ where: { id: actor.userId }, data: { passwordHash, authVersion: { increment: 1 } } });
      await tx.refreshToken.deleteMany({ where: { userId: actor.userId } });
      await tx.passwordResetChallenge.deleteMany({ where: { userId: actor.userId } });
    });
    return { ok: true };
  }

  private async createSession(user: LoginUser, preferredOrganizationId?: string, requireOrganization = false) {
    if (!user.isActive || user.lockedAt) throw new UnauthorizedException("Compte désactivé. Contactez un administrateur.");
    const preferred = user.organizationLinks.find((link) => link.organizationId === preferredOrganizationId);
    if (requireOrganization && !preferred) throw new ForbiddenException("Ce compte n’est pas rattaché à cet établissement actif.");
    const membership = preferred ?? user.organizationLinks[0];
    if (!membership && !user.isPlatformAdmin) throw new UnauthorizedException("Aucun établissement actif pour ce compte.");
    const organizationId = membership?.organizationId ?? "";
    const memberships = user.organizationLinks.filter((link) => link.organizationId === organizationId);
    const roles = memberships.map((link) => link.role);
    const organizationsById = new Map<string, { id: string; name: string }>();
    if (user.isPlatformAdmin) {
      for (const link of user.organizationLinks) organizationsById.set(link.organizationId, { id: link.organizationId, name: link.organization.name });
    } else {
      const accessibleLinks = await Promise.all(user.organizationLinks.map(async (link) => {
        const roleFilter = link.roleId ? { id: link.roleId } : { code: link.role };
        const permission = await (this.prisma as any).rolePermission.findFirst({
          where: { OR: [
            { organizationRole: { organizationId: link.organizationId, ...roleFilter, isActive: true } },
            { organizationRoleId: null, role: link.role },
          ], permission: { isActive: true, OR: [{ code: { endsWith: ":read" } }, { code: { endsWith: ":write" } }] } },
          select: { permission: { select: { code: true } } },
        }).catch(() => null);
        return permission ? link : null;
      }));
      for (const link of accessibleLinks) if (link) organizationsById.set(link.organizationId, { id: link.organizationId, name: link.organization.name });
    }
    // L'administrateur plateforme n'est pas membre d'un établissement : ses
    // droits sont donc la totalité des permissions actives définies en base.
    // Pour les autres comptes, les droits proviennent exclusivement des
    // liaisons RolePermission persistées.
    const permissionRows = user.isPlatformAdmin
      ? await (this.prisma as any).permission.findMany({ where: { isActive: true }, select: { code: true } }).catch(() => [] as { code: string }[])
      : await (this.prisma as any).rolePermission.findMany({ where: { OR: [
          { organizationRole: { organizationId, OR: memberships.filter((m) => m.role !== "PATIENT").map((m) => m.roleId ? { id: m.roleId } : { code: m.role }), isActive: true } },
          { organizationRoleId: null, role: { in: memberships.filter((m) => m.role !== "PATIENT").map((m) => m.role) } },
        ], permission: { isActive: true } }, include: { permission: true } }).catch(() => [] as { permission: { code: string } }[]);
    const dynamicPermissions: string[] = user.isPlatformAdmin
      ? (permissionRows as { code: string }[]).map((row) => row.code)
      : (permissionRows as { permission: { code: string } }[]).map((row) => row.permission.code);
    const effectivePermissions: string[] = [...new Set(dynamicPermissions)];
    const doctorId = roles.some(role => ["DOCTOR", "CABINET_ADMIN"].includes(role)) ? user.doctorProfile?.id ?? null : null;
    const nurseId = roles.includes("NURSE") ? user.nurseProfile?.id ?? null : null;
    const authUser: AuthUser = { userId: user.id, organizationId, doctorId, nurseId, roles, permissions: effectivePermissions, isPlatformAdmin: user.isPlatformAdmin, authVersion: user.authVersion };
    return { accessToken: this.sign(authUser), user: { id: user.id, name: user.displayName, email: user.email, doctorId: authUser.doctorId, nurseId: authUser.nurseId, organizationId, organizations: [...organizationsById.values()], roles, permissions: authUser.permissions, isPlatformAdmin: user.isPlatformAdmin } };
  }

  private async createRefreshToken(user: LoginUser, previousTokenId?: string, upgradedHash?: string) {
    const raw = randomBytes(48).toString("base64url");
    // Le secret brut reste uniquement dans le cookie httpOnly ; seule son empreinte est persistée en base.
    await this.prisma.$transaction(async (tx) => {
      // La réinitialisation prend le même verrou avant de révoquer les sessions.
      const locked = await this.lockUser(tx, user.id);
      if (!locked?.isActive || locked.lockedAt || locked.authVersion !== user.authVersion || locked.email !== user.email) {
        throw new UnauthorizedException("Session expirée.");
      }
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      if (previousTokenId) {
        const rotated = await tx.refreshToken.updateMany({ where: { id: previousTokenId, revokedAt: null, expiresAt: { gt: now } }, data: { revokedAt: now } });
        if (rotated.count !== 1) throw new UnauthorizedException("Refresh token déjà utilisé ou expiré.");
      }
      if (upgradedHash && locked.passwordHash === user.passwordHash) {
        await tx.user.update({ where: { id: user.id }, data: { passwordHash: upgradedHash } });
      }
      await tx.refreshToken.deleteMany({ where: { userId: user.id, OR: [{ expiresAt: { lte: now } }, { revokedAt: { not: null } }] } });
      await tx.refreshToken.create({ data: { tokenHash: this.hashToken(raw), userId: user.id, expiresAt } });
    });
    return raw;
  }

  private async lockUser(tx: Prisma.TransactionClient, id: string) {
    const [user] = await tx.$queryRaw<LockedUser[]>`SELECT "authVersion", "email", "passwordHash", "isActive", "lockedAt", "failedLoginAttempts" FROM "User" WHERE "id" = ${id}::uuid FOR UPDATE`;
    return user;
  }

  private hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }

  async authenticate(token: string): Promise<AuthUser> {
    const user = this.verify(token);
    const current = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: {
        authVersion: true,
        isActive: true,
        lockedAt: true,
        isPlatformAdmin: true,
        organizationLinks: user.isPlatformAdmin || !user.organizationId ? false : {
          where: { organizationId: user.organizationId, active: true, organization: { isActive: true } },
          select: { role: true, roleId: true },
        },
      },
    });
    if (!current?.isActive || current.lockedAt || current.authVersion !== user.authVersion || current.isPlatformAdmin !== user.isPlatformAdmin) {
      throw new UnauthorizedException("Session expirée.");
    }
    if (user.isPlatformAdmin) {
      const rows = await this.prisma.permission.findMany({ where: { isActive: true }, select: { code: true } });
      return { ...user, permissions: rows.map(row => row.code) };
    }

    const memberships = current.organizationLinks;
    if (!memberships?.length || memberships.length !== user.roles.length || memberships.some(({ role }) => !user.roles.includes(role))) {
      throw new UnauthorizedException("Les rattachements de cette session ont changé.");
    }
    {
      const staffRoleIds = memberships.flatMap(({ role, roleId }) => role === "PATIENT" ? [] : [roleId]);
      const staffRoles = memberships.flatMap(({ role }) => role === "PATIENT" ? [] : [role]);
      const staffPermissions = staffRoles.length ? await this.prisma.rolePermission.findMany({
        where: { OR: [
          { organizationRole: { organizationId: user.organizationId, OR: staffRoleIds.map((id, index) => id ? { id } : { code: staffRoles[index] }), isActive: true } },
          { organizationRoleId: null, role: { in: memberships.filter(m => m.role !== "PATIENT" && !m.roleId).map(m => m.role) } },
        ], permission: { isActive: true } },
        select: { permission: { select: { code: true } } },
      }) : [];
      const allowed = new Set(staffPermissions.map(({ permission }) => permission.code));
      return { ...user, permissions: [...allowed] };
    }
  }

  private verify(token: string): AuthUser {
    const [encoded, signature, extra] = token.split(".");
    if (!encoded || !signature || extra !== undefined || !/^[\w-]{43}$/.test(signature)) {
      throw new UnauthorizedException("Session invalide.");
    }
    const expected = createHmac("sha256", this.secret).update(encoded).digest("base64url");
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) throw new UnauthorizedException("Session invalide.");
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Omit<AuthUser, "authVersion"> & { authVersion?: number; exp: number };
    if (!Number.isFinite(payload.exp) || payload.exp <= Date.now()) throw new UnauthorizedException("Session expirée.");
    return { ...payload, authVersion: payload.authVersion ?? 0 };
  }

  private sign(user: AuthUser) { const encoded = Buffer.from(JSON.stringify({ ...user, exp: Date.now() + 8 * 60 * 60 * 1000 })).toString("base64url"); return `${encoded}.${createHmac("sha256", this.secret).update(encoded).digest("base64url")}`; }
}
