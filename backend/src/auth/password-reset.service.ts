import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { PasswordResetEventType, Prisma } from "@prisma/client";
import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaService } from "../prisma/prisma.service";
import { hashPassword } from "./passwords";
import { ResetMailer } from "./reset-mailer.service";

const minute = 60_000;
const codeLifetime = 10 * minute;
const maximumCodeAttempts = 5;

type RateLimit = {
  counted: PasswordResetEventType[];
  limited: PasswordResetEventType;
  perAccount: number;
  perAddress: number;
  window: number;
  cooldown: number;
};

const requestLimit: RateLimit = {
  counted: ["REQUESTED"],
  limited: "REQUEST_LIMITED",
  perAccount: 5,
  perAddress: 20,
  window: 60 * minute,
  cooldown: minute,
};

const verificationLimit: RateLimit = {
  counted: ["VERIFY_REJECTED", "PASSWORD_RESET"],
  limited: "VERIFY_LIMITED",
  perAccount: 10,
  perAddress: 40,
  window: 15 * minute,
  cooldown: 0,
};

type Identity = { email: string; emailKey: string; ipKey: string; secret: string };
type ChallengeReference = { userId?: string; challengeId?: string };

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: ResetMailer,
  ) {}

  async issueAdminCode(userId: string, organizationId?: string): Promise<{ email: string; code: string; expiresAt: Date }> {
    const secret = process.env.PASSWORD_RESET_SECRET?.trim() || process.env.AUTH_SECRET?.trim() || "";
    if (Buffer.byteLength(secret) < 32 || secret === "change-this-secret-in-development-and-production") throw new ServiceUnavailableException("La réinitialisation du mot de passe est indisponible.");
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true, email: true, authVersion: true, passwordHash: true } });
      if (!user?.passwordHash) throw new NotFoundException("Utilisateur introuvable.");
      if (organizationId && !(await tx.organizationMember.findFirst({ where: { userId, organizationId, active: true }, select: { id: true } }))) throw new NotFoundException("Utilisateur introuvable dans cet établissement.");
      const id = randomUUID(); const code = String(randomInt(1_000_000)).padStart(6, "0"); const expiresAt = new Date(Date.now() + codeLifetime);
      await tx.passwordResetChallenge.upsert({ where: { userId }, update: { id, emailKey: this.digest(secret, "email", user.email), codeDigest: this.digest(secret, "code", `${id}:${code}`), authVersion: user.authVersion, attempts: 0, expiresAt }, create: { userId, id, emailKey: this.digest(secret, "email", user.email), codeDigest: this.digest(secret, "code", `${id}:${code}`), authVersion: user.authVersion, expiresAt } });
      return { email: user.email, code, expiresAt };
    });
    return result;
  }

  async request(email: string, ip: string): Promise<{ ok: true }> {
    const identity = this.identity(email, ip);
    const [message] = await Promise.all([
      this.withIdentityLock(identity, async (tx, now) => {
        if (await this.rateLimited(tx, identity, now, requestLimit)) return;

        const user = await this.lockAccount(tx, identity.email);
        if (!user) {
          await this.journal(tx, identity, now, "REQUESTED");
          return;
        }

        const challengeId = randomUUID();
        const code = String(randomInt(1_000_000)).padStart(6, "0");
        const challenge = {
          id: challengeId,
          emailKey: identity.emailKey,
          codeDigest: this.digest(identity.secret, "code", `${challengeId}:${code}`),
          authVersion: user.authVersion,
          attempts: 0,
          expiresAt: new Date(now.getTime() + codeLifetime),
        };
        await tx.passwordResetChallenge.upsert({
          where: { userId: user.id },
          update: challenge,
          create: { ...challenge, userId: user.id },
        });
        await this.journal(tx, identity, now, "REQUESTED", { userId: user.id, challengeId });
        return { userId: user.id, challengeId, code };
      }),
      delay(randomInt(150, 251)),
    ]);

    // SMTP can take longer than the database transaction. The public response
    // is independent of whether delivery is attempted, accepted or rejected.
    if (message) {
      void this.deliver(identity, message).catch(() => {
        this.logger.error("Impossible de journaliser le résultat de la remise du code.");
      });
    }
    return { ok: true };
  }

  async confirm(email: string, code: string, password: string, ip: string): Promise<{ ok: true }> {
    const identity = this.identity(email, ip);
    const updated = await this.withIdentityLock(identity, async (tx, now) => {
      if (await this.rateLimited(tx, identity, now, verificationLimit)) return false;

      const user = await this.lockAccount(tx, identity.email);
      const challenge = user && await tx.passwordResetChallenge.findUnique({ where: { userId: user.id } });
      if (user && challenge?.codeDigest && challenge.emailKey === identity.emailKey &&
          challenge.authVersion === user.authVersion && challenge.expiresAt > now &&
          challenge.attempts < maximumCodeAttempts) {
        const expected = Buffer.from(challenge.codeDigest, "hex");
        const proposed = Buffer.from(this.digest(identity.secret, "code", `${challenge.id}:${code}`), "hex");
        if (expected.length === proposed.length && timingSafeEqual(expected, proposed)) {
          await tx.user.update({
            where: { id: user.id },
            data: { passwordHash: await hashPassword(password), authVersion: { increment: 1 }, isActive: true, failedLoginAttempts: 0, lockedAt: null },
          });
          await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } });
          await tx.passwordResetChallenge.delete({ where: { userId: user.id } });
          await this.journal(tx, identity, now, "PASSWORD_RESET", { userId: user.id, challengeId: challenge.id });
          return true;
        }

        const attempts = challenge.attempts + 1;
        await tx.passwordResetChallenge.update({
          where: { userId: user.id },
          data: { attempts, codeDigest: attempts >= maximumCodeAttempts ? null : challenge.codeDigest },
        });
      }

      await this.journal(tx, identity, now, "VERIFY_REJECTED", { userId: user?.id, challengeId: challenge?.id });
      return false;
    });

    if (!updated) throw new BadRequestException("Code incorrect ou expiré. Demandez un nouveau code si nécessaire.");
    return { ok: true };
  }

  private async deliver(identity: Identity, message: { userId: string; challengeId: string; code: string }) {
    const accepted = await this.mailer.sendCode(identity.email, message.code).then(() => true, () => false);
    await this.withIdentityLock(identity, async (tx, now) => {
      const users = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "User" WHERE id = ${message.userId}::uuid FOR UPDATE
      `;
      if (!accepted && users.length) {
        await tx.passwordResetChallenge.updateMany({
          where: { id: message.challengeId },
          data: { codeDigest: null },
        });
      }
      await this.journal(tx, identity, now, accepted ? "DELIVERY_ACCEPTED" : "DELIVERY_FAILED", {
        userId: users[0]?.id,
        challengeId: message.challengeId,
      });
    });
  }

  private identity(email: string, ip: string): Identity {
    const secret = process.env.PASSWORD_RESET_SECRET?.trim() || process.env.AUTH_SECRET?.trim() || "";
    if (Buffer.byteLength(secret) < 32 || secret === "change-this-secret-in-development-and-production") {
      throw new ServiceUnavailableException("La réinitialisation du mot de passe est indisponible.");
    }
    const normalized = email.trim().toLowerCase();
    return {
      email: normalized,
      emailKey: this.digest(secret, "email", normalized),
      ipKey: this.digest(secret, "ip", ip || "unknown"),
      secret,
    };
  }

  private digest(secret: string, purpose: string, value: string) {
    return createHmac("sha256", secret).update(`maclinique-password-reset:${purpose}\0${value}`).digest("hex");
  }

  private withIdentityLock<T>(identity: Identity, work: (tx: Prisma.TransactionClient, now: Date) => Promise<T>) {
    return this.prisma.$transaction(async (tx) => {
      // Keep limits effective across instances and use the same lock order
      // for requests, verifications and delivery updates.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`reset:email:${identity.emailKey}`}, 0))`;
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`reset:ip:${identity.ipKey}`}, 0))`;
      return work(tx, new Date());
    });
  }

  private async lockAccount(tx: Prisma.TransactionClient, email: string) {
    const users = await tx.$queryRaw<{ id: string; authVersion: number }[]>`
      SELECT id, "authVersion" FROM "User"
      WHERE email = ${email} AND "passwordHash" IS NOT NULL FOR UPDATE
    `;
    return users[0];
  }

  private async rateLimited(tx: Prisma.TransactionClient, identity: Identity, now: Date, policy: RateLimit) {
    const counted = { type: { in: policy.counted }, createdAt: { gte: new Date(now.getTime() - policy.window) } };
    const addressAttempts = await tx.passwordResetEvent.count({ where: { ipKey: identity.ipKey, ...counted } });
    if (addressAttempts >= policy.perAddress) {
      await this.journalLimit(tx, identity, now, policy.limited, { ipKey: identity.ipKey });
      return true;
    }

    const accountAttempts = await tx.passwordResetEvent.findMany({
      where: { emailKey: identity.emailKey, ...counted },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
      take: policy.perAccount,
    });
    const latest = accountAttempts[0]?.createdAt.getTime() ?? 0;
    if (accountAttempts.length >= policy.perAccount || now.getTime() - latest < policy.cooldown) {
      await this.journalLimit(tx, identity, now, policy.limited, { emailKey: identity.emailKey });
      return true;
    }
    return false;
  }

  private async journalLimit(
    tx: Prisma.TransactionClient,
    identity: Identity,
    now: Date,
    type: PasswordResetEventType,
    scope: Pick<Prisma.PasswordResetEventWhereInput, "emailKey" | "ipKey">,
  ) {
    // Coalesce repeated rate limit events to avoid a write on every blocked request.
    const recent = await tx.passwordResetEvent.findFirst({
      where: { ...scope, type, createdAt: { gte: new Date(now.getTime() - minute) } },
      select: { id: true },
    });
    if (!recent) await this.journal(tx, identity, now, type);
  }

  private async journal(
    tx: Prisma.TransactionClient,
    identity: Identity,
    createdAt: Date,
    type: PasswordResetEventType,
    challenge?: ChallengeReference,
  ) {
    await tx.passwordResetEvent.create({
      data: { type, createdAt, emailKey: identity.emailKey, ipKey: identity.ipKey, ...challenge },
    });
  }
}
