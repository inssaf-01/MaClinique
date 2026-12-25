import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type OrganizationMemberRole } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../auth/passwords";
import { lockSchedule } from "../clinic/schedule";
import { replaceOrganizationCountries, requireOrganizationCountryIds } from "../prisma/organization-countries";
import { PrismaService } from "../prisma/prisma.service";
import { readPlatformOverview } from "./platform-overview";
import { decryptField } from "../security/field-encryption";
import { PatientArchiveService } from "../clinic/patient-archive.service";

type StaffInput = { organizationId: string; email: string; displayName: string; password: string; specialty?: string; department?: string };
type UserRole = OrganizationMemberRole | "PLATFORM_ADMIN";
type RoleAssignment = { role?: UserRole; roles?: UserRole[] };
type UserInput = Omit<StaffInput, "organizationId"> & { organizationId?: string; patientId?: string } & RoleAssignment;
type UserScope = { isPlatformAdmin: boolean; organizationId?: string; role?: UserRole };
type ParameterCategoryInput = { code: string; label: string; labelEn?: string; description?: string };
type ParameterInput = ParameterCategoryInput & { category: string; labelEn?: string };

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService, private readonly patientArchive: PatientArchiveService) {}

  async addDoctor(input: StaffInput) {
    return this.addUser({ ...input, role: "DOCTOR" });
  }

  async addNurse(input: StaffInput) {
    return this.addUser({ ...input, role: "NURSE" });
  }

  async addStaffAffiliation(input: { userId: string; organizationId: string; role: "DOCTOR" | "NURSE" }) {
    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.findUnique({ where: { id: input.organizationId }, select: { id: true } });
      if (!organization) throw new NotFoundException("Établissement introuvable.");
      await this.lockUser(tx, input.userId);
      const user = await tx.user.findUnique({ where: { id: input.userId }, include: { doctorProfile: true, nurseProfile: true } });
      if (!user || user.isPlatformAdmin) throw new NotFoundException("Professionnel introuvable.");
      if (!(input.role === "DOCTOR" ? user.doctorProfile : user.nurseProfile)) {
        throw new BadRequestException("Le profil professionnel doit correspondre au rôle demandé.");
      }
      return tx.organizationMember.upsert({
        where: { organizationId_userId_role: input },
        update: { active: true },
        create: input,
      });
    });
  }

  async addUser(input: UserInput) {
    const roles = this.requestedRoles(input);
    if (!roles.length) throw new BadRequestException("Sélectionnez au moins un rôle.");
    const isPlatformAdmin = roles.includes("PLATFORM_ADMIN");
    if (roles.includes("PATIENT") !== Boolean(input.patientId)) {
      throw new BadRequestException("Sélectionnez une fiche patient pour attribuer le rôle Patient.");
    }
    const organizationId = isPlatformAdmin ? null : input.organizationId;
    if (!isPlatformAdmin) {
      if (!organizationId) throw new NotFoundException("Sélectionnez un établissement.");
      const organization = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
      if (!organization) throw new NotFoundException("Établissement introuvable.");
    }
    const email = input.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException("Cette adresse e-mail est déjà utilisée.");
    const passwordHash = await hashPassword(input.password);
    const user = await this.prisma.$transaction(async (tx) => {
      if (input.patientId) await lockSchedule(tx);
      const defaultRoles = organizationId
        ? await tx.organizationRole.findMany({
            where: { organizationId, code: { in: roles }, isDefault: true, isActive: true },
            select: { id: true, code: true },
          })
        : [];
      const defaultRoleIds = new Map(defaultRoles.map((role) => [role.code, role.id]));
      const created = await tx.user.create({ data: {
        email, displayName: input.displayName.trim(), passwordHash, isPlatformAdmin,
        organizationLinks: organizationId ? { create: roles.flatMap((role) => role === "PLATFORM_ADMIN" ? [] : [{ organizationId, role, roleId: defaultRoleIds.get(role) ?? null }]) } : undefined,
        doctorProfile: roles.includes("DOCTOR") ? { create: { specialty: input.specialty?.trim() || null } } : undefined,
        nurseProfile: roles.includes("NURSE") ? { create: { department: input.department?.trim() || null } } : undefined,
      } });
      if (organizationId && input.patientId) await this.linkPatient(tx, organizationId, created.id, input.patientId);
      return created;
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Cette adresse e-mail est déjà utilisée.");
      }
      throw error;
    });
    return { id: user.id, email: user.email, displayName: user.displayName, role: roles.length === 1 ? roles[0] : undefined, roles, organizationId };
  }

  async addOrganization(input: { name: string; type: "CABINET" | "HOSPITAL"; rooms?: unknown; countryIds: string[] }) {
    return this.prisma.$transaction(async (tx) => {
      const countryIds = await requireOrganizationCountryIds(tx, input.countryIds);
      const organization = await tx.organization.create({ data: {
        name: input.name.trim(), type: input.type,
        countries: { createMany: { data: countryIds.map((countryId) => ({ countryId })) } },
      } });
      const parsedRooms = typeof input.rooms === "string" ? JSON.parse(input.rooms || "[]") : input.rooms;
      const rooms = (Array.isArray(parsedRooms) ? parsedRooms : []).map((room: { code: string; name: string; type: string; isOperatingRoom?: boolean }) => ({ organizationId: organization.id, code: room.code.trim(), name: room.name.trim(), type: room.type.trim() || "CONSULTATION", isOperatingRoom: room.isOperatingRoom ?? ["OPERATING", "OPERATION"].includes(room.type.trim()) }));
      if (rooms.length) await tx.room.createMany({ data: rooms, skipDuplicates: false });
      return { ...organization, roomsCreated: rooms.length };
    });
  }

  async updateOrganization(id: string, input: { name?: string; type?: "CABINET" | "HOSPITAL"; rooms?: unknown; countryIds?: string[] }) {
    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.update({ where: { id }, data: { ...(input.name ? { name: input.name.trim() } : {}), ...(input.type ? { type: input.type } : {}) } });
      if (input.countryIds !== undefined) await replaceOrganizationCountries(tx, id, input.countryIds);
      if (Array.isArray(input.rooms)) for (const room of input.rooms as { id?: string; code?: string; name: string; type: string; isActive?: boolean }[]) {
        if (!room.name?.trim()) continue;
        if (room.id) await tx.room.update({ where: { id: room.id, organizationId: id }, data: { name: room.name.trim(), type: room.type, isOperatingRoom: room.type === "OPERATING", isActive: room.isActive } });
        else await tx.room.create({ data: { organizationId: id, code: room.code?.trim() || `ROOM-${randomUUID().slice(0, 8).toUpperCase()}`, name: room.name.trim(), type: room.type || "CONSULTATION", isOperatingRoom: room.type === "OPERATING", isActive: room.isActive !== false } });
      }
      return organization;
    });
  }

  async updateUser(id: string, input: { email?: string; displayName?: string; specialty?: string; patientId?: string | null } & RoleAssignment, scope: UserScope) {
    const roles = this.requestedRoles(input);
    return this.prisma.$transaction(async (tx) => {
      const changesPatientAccess = input.patientId !== undefined || input.role !== undefined || input.roles !== undefined;
      if (changesPatientAccess) await lockSchedule(tx);
      const user = await this.lockUser(tx, id);
      if (!user) throw new NotFoundException("Utilisateur introuvable.");
      const platformAccount = scope.isPlatformAdmin && user.isPlatformAdmin && !scope.organizationId && (!scope.role || scope.role === "PLATFORM_ADMIN");
      let organizationId = scope.organizationId;
      if (platformAccount) {
        if (roles.some((role) => role !== "PLATFORM_ADMIN")) throw new BadRequestException("Ce compte a un rôle de plateforme.");
      } else if (input.roles) {
        if (!organizationId) throw new BadRequestException("Précisez l’établissement des rôles à modifier.");
        const membership = await tx.organizationMember.findFirst({ where: { userId: id, organizationId }, select: { id: true } });
        if (!membership || user.isPlatformAdmin) throw new NotFoundException("Rattachement à un établissement introuvable.");
        const organizationRoles = roles.filter((role) => role !== "PLATFORM_ADMIN");
        if (organizationRoles.length !== roles.length) throw new BadRequestException("Ce rôle ne peut pas être affecté à un établissement.");
        const where = { userId: id, organizationId };
        await tx.organizationMember.createMany({ data: organizationRoles.map((role) => ({ ...where, role })), skipDuplicates: true });
        await tx.organizationMember.updateMany({ where: { ...where, role: { in: organizationRoles }, active: false }, data: { active: true } });
        await tx.organizationMember.updateMany({ where: { ...where, role: { notIn: organizationRoles }, active: true }, data: { active: false } });
        await this.ensureProfessionalProfiles(tx, id, organizationRoles);
      } else {
        const membership = await this.getUserMembership(tx, id, scope);
        organizationId = membership.organizationId;
        if (input.role === "PLATFORM_ADMIN") throw new BadRequestException("Ce rôle ne peut pas être affecté à un établissement.");
        if (input.role && input.role !== membership.role) {
          await tx.organizationMember.update({ where: { id: membership.id }, data: { role: input.role } });
          await this.ensureProfessionalProfiles(tx, id, [input.role]);
        }
      }
      const membershipKey = { organizationId, userId: id };
      if (input.specialty !== undefined) {
        const doctorMembership = organizationId && await tx.organizationMember.findFirst({ where: { ...membershipKey, role: "DOCTOR", active: true } });
        if (!doctorMembership) throw new BadRequestException("La spécialité est réservée aux comptes médecins.");
        await tx.doctor.upsert({ where: { userId: id }, update: { specialty: input.specialty.trim() || null }, create: { userId: id, specialty: input.specialty.trim() || null } });
      }
      if (changesPatientAccess && organizationId) {
        const patientMembership = await tx.organizationMember.findFirst({ where: { ...membershipKey, role: "PATIENT", active: true } });
        if (input.patientId) {
          if (!patientMembership) throw new BadRequestException("Attribuez le rôle Patient pour rattacher une fiche patient.");
          await this.linkPatient(tx, organizationId, id, input.patientId);
        } else if (!patientMembership || input.patientId === null) {
          await tx.patientOrganization.updateMany({ where: { organizationId, portalUserId: id }, data: { portalUserId: null } });
        } else if (roles.includes("PATIENT")) {
          const linked = await tx.patientOrganization.findFirst({ where: { organizationId, portalUserId: id, isArchived: false } as any });
          if (!linked) throw new BadRequestException("Sélectionnez une fiche patient active pour attribuer le rôle Patient.");
        }
      } else if (input.patientId) {
        throw new BadRequestException("Le rattachement nécessite un établissement.");
      }
      const email = input.email?.trim().toLowerCase() ?? user.email;
      const displayName = input.displayName?.trim() ?? user.displayName;
      if (email !== user.email || displayName !== user.displayName) {
        if (!scope.isPlatformAdmin && scope.organizationId) {
          const sharedAccount = await tx.organizationMember.findFirst({ where: { userId: id, organizationId: { not: scope.organizationId } }, select: { id: true } });
          if (sharedAccount) throw new ForbiddenException("L’identité d’un compte rattaché à plusieurs établissements est gérée par l’administration de la plateforme.");
        }
        await tx.user.update({ where: { id }, data: { email, displayName } });
        if (email !== user.email) await tx.passwordResetChallenge.deleteMany({ where: { userId: id } });
      }
      return { id, email, displayName, role: input.role, roles: input.roles };
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Cette adresse e-mail ou ce rôle est déjà utilisé.");
      }
      throw error;
    });
  }

  async archiveUser(id: string, scope: UserScope) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockUser(tx, id);
      const membership = await this.getUserMembership(tx, id, scope);
      await tx.organizationMember.update({ where: { id: membership.id }, data: { active: false } });
      return { id, archived: true };
    });
  }

  async getPermissions() {
    return (this.prisma as any).permission.findMany({ where: { isActive: true }, orderBy: { code: "asc" } });
  }

  async getParameterCategories() {
    return this.prisma.parameterCategory.findMany({ orderBy: [{ label: "asc" }, { code: "asc" }] });
  }

  async createParameterCategory(input: ParameterCategoryInput) {
    const code = input.code.trim().toUpperCase();
    const label = input.label.trim();
    if (!/^[A-Z0-9_]{1,64}$/.test(code)) {
      throw new BadRequestException("Le code de catégorie doit contenir de 1 à 64 lettres, chiffres ou tirets bas.");
    }
    if (label.length < 2 || label.length > 160) {
      throw new BadRequestException("Le libellé de catégorie doit contenir de 2 à 160 caractères.");
    }
    try {
      return await this.prisma.parameterCategory.create({ data: { code, label, labelEn: input.labelEn?.trim() || null, description: input.description?.trim() || null } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Ce code de catégorie est déjà utilisé.");
      }
      throw error;
    }
  }

  async getParameters() { return this.prisma.parameter.findMany({ orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { label: "asc" }] }); }

  async createParameter(input: ParameterInput) {
    return this.prisma.parameter.create({ data: await this.parameterData(input) });
  }

  async updateParameter(id: string, input: ParameterInput) {
    return this.prisma.parameter.update({ where: { id }, data: await this.parameterData(input) });
  }

  async archiveParameter(id: string) {
    return (this.prisma as any).parameter.update({ where: { id }, data: { isActive: false } });
  }

  async restoreParameter(id: string) {
    return (this.prisma as any).parameter.update({ where: { id }, data: { isActive: true } });
  }

  async getUsers(organizationId?: string) {
    const rows = await this.prisma.organizationMember.findMany({ where: organizationId ? { organizationId } : undefined, include: { organization: true, user: { include: { doctorProfile: true, nurseProfile: true } } } });
    const members = rows.map((row) => ({ id: row.user.id, name: row.user.displayName, email: row.user.email, role: row.role, organizationId: row.organizationId, organizationName: row.organization.name, professionalId: (row.role === "NURSE" ? row.user.nurseProfile?.id : row.user.doctorProfile?.id) ?? null, specialty: row.user.doctorProfile?.specialty ?? null, department: row.user.nurseProfile?.department ?? null, active: row.active }));
    if (organizationId) return members;
    // Keep accounts with no remaining membership visible to the platform admin.
    const standalone = await this.prisma.user.findMany({
      where: { OR: [{ isPlatformAdmin: true }, { organizationLinks: { none: {} } }] },
      select: { id: true, displayName: true, email: true, isPlatformAdmin: true }, orderBy: { displayName: "asc" },
    });
    return [...standalone.map(user => ({
      id: user.id, name: user.displayName, email: user.email,
      role: user.isPlatformAdmin ? "PLATFORM_ADMIN" : "", organizationId: null,
      organizationName: user.isPlatformAdmin ? "Administration plateforme" : "",
      professionalId: null, specialty: null, department: null, active: user.isPlatformAdmin,
    })), ...members];
  }

  async getPatientLinks(organizationId: string, userId?: string) {
    const links = await this.prisma.patientOrganization.findMany({
      where: {
        organizationId,
        OR: [{ portalUserId: null, isArchived: false }, ...(userId ? [{ portalUserId: userId }] : [])],
      },
      select: { portalUserId: true, patient: { select: { id: true, firstName: true, lastName: true, cin: true, passportCode: true, isArchived: true } } },
      orderBy: [{ patient: { lastName: "asc" } }, { patient: { firstName: "asc" } }],
    });
    return links.map(({ patient, portalUserId }) => ({ ...patient, cin: decryptField(patient.cin) ?? null, passportCode: decryptField(patient.passportCode) ?? null, linked: Boolean(portalUserId) }));
  }

  private async linkPatient(tx: Prisma.TransactionClient, organizationId: string, userId: string, patientId: string) {
    await tx.patientOrganization.updateMany({ where: { organizationId, portalUserId: userId, patientId: { not: patientId } }, data: { portalUserId: null } });
    const result = await tx.patientOrganization.updateMany({
      where: { organizationId, patientId, isArchived: false, OR: [{ portalUserId: null }, { portalUserId: userId }] } as any,
      data: { portalUserId: userId },
    });
    if (result.count !== 1) throw new ConflictException("Cette fiche est archivée, introuvable ou déjà liée à un autre compte.");
  }

  async getOrganizations(organizationId?: string) {
    return this.prisma.organization.findMany({ where: organizationId ? { id: organizationId } : undefined, orderBy: { name: "asc" }, include: { rooms: { orderBy: { code: "asc" } }, countries: { include: { country: true }, orderBy: { country: { name: "asc" } } }, _count: { select: { members: true, rooms: true, patientLinks: true } } } });
  }

  getPlatformOverview(days: number, start?: string, end?: string) {
    return readPlatformOverview(this.prisma, days, start, end);
  }

  async getDepartments(organizationId?: string) {
    const rows = await (this.prisma as any).department.findMany({ where: organizationId ? { OR: [{ organizationId }, { organizationLinks: { some: { organizationId } } }] } : undefined, include: { organization: { select: { id: true, name: true } }, organizationLinks: { include: { organization: { select: { id: true, name: true } } } } }, orderBy: { name: "asc" } });
    return rows.map((row: any) => ({ ...row, organizationLinks: row.organizationLinks?.length ? row.organizationLinks : [{ organization: row.organization }] }));
  }

  async createDepartment(name: string, organizationIds: string[], scopeOrganizationId?: string, labelEn?: string) {
    const ids = [...new Set(organizationIds)].filter(Boolean);
    if (!name.trim() || !ids.length) throw new BadRequestException("Le nom et au moins une organisation sont obligatoires.");
    if (scopeOrganizationId && ids.some((id) => id !== scopeOrganizationId)) throw new ForbiddenException("Un administrateur d’organisation ne peut rattacher ce département qu’à son organisation.");
    const existing = await (this.prisma as any).department.findFirst({ where: { name: { equals: name.trim(), mode: "insensitive" }, organizationLinks: { some: { organizationId: ids[0] } } } });
    const department = existing ?? await (this.prisma as any).department.create({ data: { name: name.trim(), labelEn: labelEn?.trim() || name.trim(), organizationId: ids[0] } });
    await (this.prisma as any).departmentOrganization.createMany({ data: ids.map((organizationId) => ({ departmentId: department.id, organizationId })), skipDuplicates: true });
    return this.getDepartments(scopeOrganizationId);
  }

  async updateDepartment(id: string, name: string, organizationIds: string[], scopeOrganizationId?: string, labelEn?: string) {
    const ids = [...new Set(organizationIds)].filter(Boolean);
    if (!name.trim() || !ids.length) throw new BadRequestException("Le nom et au moins une organisation sont obligatoires.");
    if (scopeOrganizationId && ids.some((value) => value !== scopeOrganizationId)) throw new ForbiddenException("Un administrateur d’organisation ne peut modifier que son organisation.");
    const department = await (this.prisma as any).department.findUnique({ where: { id }, include: { organizationLinks: true } });
    if (!department || (scopeOrganizationId && !department.organizationLinks.some((link: any) => link.organizationId === scopeOrganizationId))) throw new NotFoundException("Département introuvable.");
    await (this.prisma as any).department.update({ where: { id }, data: { name: name.trim(), labelEn: labelEn?.trim() || name.trim() } });
    await (this.prisma as any).departmentOrganization.deleteMany({ where: { departmentId: id, ...(scopeOrganizationId ? { organizationId: scopeOrganizationId } : {}) } });
    await (this.prisma as any).departmentOrganization.createMany({ data: ids.map((organizationId) => ({ departmentId: id, organizationId })), skipDuplicates: true });
    return this.getDepartments(scopeOrganizationId);
  }

  async deleteDepartment(id: string, scopeOrganizationId?: string) {
    const department = await (this.prisma as any).department.findUnique({ where: { id }, include: { organizationLinks: true } });
    if (!department || (scopeOrganizationId && !department.organizationLinks.some((link: any) => link.organizationId === scopeOrganizationId))) throw new NotFoundException("Département introuvable.");
    if (scopeOrganizationId) await (this.prisma as any).departmentOrganization.deleteMany({ where: { departmentId: id, organizationId: scopeOrganizationId } });
    else await (this.prisma as any).department.delete({ where: { id } });
    const remaining = await (this.prisma as any).departmentOrganization.count({ where: { departmentId: id } });
    if (!remaining) await (this.prisma as any).department.delete({ where: { id } }).catch(() => undefined);
    return this.getDepartments(scopeOrganizationId);
  }

  async getCountries() {
    return this.prisma.country.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true, isActive: true, _count: { select: { organizations: true } } } });
  }

  async saveCountry(input: { code: string; name: string }, id?: string) {
    const data = { code: input.code.toUpperCase(), name: input.name.trim() };
    if (!data.name) throw new BadRequestException("Renseignez le nom du pays.");
    try {
      return id ? await this.prisma.country.update({ where: { id }, data }) : await this.prisma.country.create({ data });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("Ce code pays est déjà utilisé.");
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") throw new NotFoundException("Pays introuvable.");
      throw error;
    }
  }

  async setCountryState(id: string, isActive: boolean) {
    const { count } = await this.prisma.country.updateMany({ where: { id }, data: { isActive } });
    if (!count) throw new NotFoundException("Pays introuvable.");
    return { id, isActive };
  }

  async setOrganizationState(id: string, isActive: boolean, restoreMode: "ALL" | "RECENT" = "ALL") {
    const organization = await this.prisma.organization.findUnique({ where: { id }, include: { members: { select: { userId: true, role: true, active: true } } } });
    if (!organization) throw new NotFoundException("Établissement introuvable.");
    if (!isActive) {
      const memberships = organization.members.filter(member => member.active);
      await (this.prisma as any).organizationArchive.create({ data: { organizationId: id, memberships } });
      const patients = await this.prisma.patientOrganization.findMany({ where: { organizationId: id, isArchived: false }, select: { patientId: true } });
      for (const patient of patients) await this.patientArchive.archivePatient(patient.patientId, id, "MANUAL");
      await this.prisma.$transaction(async tx => {
        await tx.organizationMember.updateMany({ where: { organizationId: id, active: true }, data: { active: false } });
        await tx.organization.update({ where: { id }, data: { isActive: false } });
      });
      return { id, isActive: false, archivedPatients: patients.length };
    }
    const snapshot = await (this.prisma as any).organizationArchive.findFirst({ where: { organizationId: id, restoredAt: null }, orderBy: { archivedAt: "desc" } });
    await this.prisma.$transaction(async tx => {
      await tx.organization.update({ where: { id }, data: { isActive: true } });
      if (snapshot) {
        const memberships = snapshot.memberships as Array<{ userId: string; role: string; active: boolean }>;
        for (const membership of memberships) {
          await tx.organizationMember.updateMany({ where: { organizationId: id, userId: membership.userId, role: membership.role as any }, data: { active: membership.active } });
        }
        await (tx as any).organizationArchive.update({ where: { id: snapshot.id }, data: { restoredAt: new Date() } });
      }
    });
    const restored = await this.patientArchive.restoreOrganizationPatients(id, restoreMode);
    return { id, isActive: true, restoreMode, restoredPatients: restored.restored };
  }

  async getRolePermissions() {
    const rows = await (this.prisma as any).rolePermission.findMany({ include: { permission: true }, orderBy: [{ role: "asc" }, { permission: { code: "asc" } }] });
    const result: Record<string, string[]> = {};
    for (const row of rows) (result[row.role] ??= []).push(row.permission.code);
    return result;
  }

  async createPermission(input: { code: string; label: string; description?: string }) {
    return (this.prisma as any).permission.create({ data: { code: input.code.trim().toLowerCase(), label: input.label.trim(), description: input.description?.trim() || null } });
  }

  async setRolePermissions(role: string, codes: string[]) {
    const db = this.prisma as any;
    const validRoles = ["ORGANIZATION_ADMIN", "CABINET_ADMIN", "DOCTOR", "NURSE", "SECRETARY"];
    if (!validRoles.includes(role)) throw new NotFoundException("Rôle introuvable.");
    const permissions = await db.permission.findMany({ where: { code: { in: codes }, isActive: true } });
    await db.$transaction([
      db.rolePermission.deleteMany({ where: { role } }),
      ...permissions.map((permission: { id: string }) => db.rolePermission.create({ data: { role, permissionId: permission.id } })),
    ]);
    return this.getRolePermissions();
  }

  async setOrganizationRolePermissions(organizationId: string, role: string, codes: string[]) {
    const db = this.prisma as any;
    const base = await db.organizationRole.findFirst({ where: { organizationId, code: role, isDefault: true } });
    if (!base) throw new NotFoundException("Rôle par défaut introuvable.");
    const custom = await db.organizationRole.create({ data: { organizationId, code: `${role}_CUSTOM_${randomUUID().slice(0, 8)}`, label: `${base.label} (personnalisé)`, isDefault: false, sortOrder: base.sortOrder } });
    const basePermissions = await db.rolePermission.findMany({ where: { organizationRoleId: base.id }, include: { permission: true } });
    const requestedCodes = new Set(codes);
    const permissions = await db.permission.findMany({ where: { code: { in: [...new Set([...basePermissions.map((row: any) => row.permission.code), ...codes])] }, isActive: true } });
    const selectedPermissions = permissions.filter((permission: { code: string }) => requestedCodes.has(permission.code));
    await db.$transaction(selectedPermissions.map((permission: { id: string }) => db.rolePermission.create({ data: { organizationRoleId: custom.id, permissionId: permission.id } })));
    await db.organizationMember.updateMany({ where: { organizationId, role, active: true }, data: { roleId: custom.id } });
    return { role: custom, permissions: codes };
  }

  async createOrganizationRole(organizationId: string, input: { code: string; label: string; permissions?: string[] }) {
    const db = this.prisma as any;
    const code = input.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!code || !input.label?.trim()) throw new BadRequestException("Le code et le nom du rôle sont obligatoires.");
    const permissions = await db.permission.findMany({ where: { code: { in: input.permissions ?? [] }, isActive: true } });
    const role = await db.organizationRole.create({ data: { organizationId, code, label: input.label.trim(), isDefault: false, permissionLinks: { create: permissions.map((permission: { id: string }) => ({ permissionId: permission.id })) } }, include: { permissionLinks: { include: { permission: true } } } });
    return role;
  }

  private async parameterData({ category, code, label, labelEn, description }: ParameterInput) {
    const categoryCode = category.trim().toUpperCase();
    const definition = await this.prisma.parameterCategory.findUnique({ where: { code: categoryCode }, select: { code: true } });
    if (!definition) throw new BadRequestException("Sélectionnez une catégorie de référentiel existante.");
    return { category: definition.code, code: code.trim().toUpperCase(), label: label.trim(), labelEn: labelEn?.trim() || null, description: description?.trim() || null };
  }

  private async getUserMembership(tx: Prisma.TransactionClient, userId: string, scope: UserScope) {
    if (scope.role === "PLATFORM_ADMIN") throw new NotFoundException("Rattachement à un établissement introuvable.");
    const memberships = await tx.organizationMember.findMany({
      where: { userId, organizationId: scope.organizationId, role: scope.role, user: scope.isPlatformAdmin ? undefined : { isPlatformAdmin: false } },
      select: { id: true, role: true, organizationId: true },
      take: 2,
    });
    if (!memberships.length) throw new NotFoundException("Rattachement à un établissement introuvable.");
    if (memberships.length > 1) throw new BadRequestException("Précisez l’établissement et le rôle du rattachement à modifier.");
    return memberships[0];
  }

  private requestedRoles(input: RoleAssignment): UserRole[] {
    if (input.role !== undefined && input.roles !== undefined) throw new BadRequestException("Indiquez les rôles dans un seul champ.");
    if (input.roles && !input.roles.length) throw new BadRequestException("Sélectionnez au moins un rôle.");
    const roles = input.roles ?? (input.role ? [input.role] : []);
    if (roles.includes("PLATFORM_ADMIN") && roles.length !== 1) {
      throw new BadRequestException("Le rôle d’administration de la plateforme est attribué seul.");
    }
    return roles;
  }

  private async lockUser(tx: Prisma.TransactionClient, id: string) {
    const [user] = await tx.$queryRaw<{ email: string; displayName: string; isPlatformAdmin: boolean }[]>`
      SELECT "email", "displayName", "isPlatformAdmin" FROM "User" WHERE "id" = ${id}::uuid FOR UPDATE
    `;
    return user;
  }

  private async ensureProfessionalProfiles(tx: Prisma.TransactionClient, userId: string, roles: OrganizationMemberRole[]) {
    if (roles.includes("DOCTOR")) await tx.doctor.createMany({ data: [{ userId }], skipDuplicates: true });
    if (roles.includes("NURSE")) await tx.nurse.createMany({ data: [{ userId }], skipDuplicates: true });
  }
}
