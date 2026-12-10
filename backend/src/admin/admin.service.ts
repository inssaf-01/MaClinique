import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { AuthService } from "../auth/auth.service";
import { PrismaService } from "../prisma/prisma.service";

type StaffInput = { organizationId: string; email: string; displayName: string; password: string; specialty?: string; department?: string };
type UserInput = { organizationId?: string; email: string; displayName: string; password: string; specialty?: string; department?: string; role: "PLATFORM_ADMIN" | "ADMIN" | "DOCTOR" | "NURSE" | "SECRETARY" | "PATIENT" };

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async addDoctor(input: StaffInput) {
    return this.addStaff(input, "DOCTOR");
  }

  async addNurse(input: StaffInput) {
    return this.addStaff(input, "NURSE");
  }

  async addUser(input: UserInput) {
    if (input.role === "PLATFORM_ADMIN") {
      const email = input.email.trim().toLowerCase();
      if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException("Cette adresse e-mail est déjà utilisée.");
      const user = await this.prisma.user.create({ data: { email, displayName: input.displayName.trim(), passwordHash: AuthService.hashPassword(input.password), isPlatformAdmin: true } });
      return { id: user.id, email: user.email, displayName: user.displayName, role: input.role, organizationId: null };
    }
    const organizationId = input.organizationId;
    if (!organizationId) throw new NotFoundException("Sélectionnez un établissement.");
    if (input.role === "DOCTOR" || input.role === "NURSE") return this.addStaff({ ...input, organizationId }, input.role);
    const organization = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!organization) throw new NotFoundException("Établissement introuvable.");
    const email = input.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException("Cette adresse e-mail est déjà utilisée.");
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email, displayName: input.displayName.trim(), passwordHash: AuthService.hashPassword(input.password) } });
      await tx.organizationMember.create({ data: { organizationId, userId: created.id, role: input.role as "ADMIN" | "SECRETARY" | "PATIENT" } });
      return created;
    });
    return { id: user.id, email: user.email, displayName: user.displayName, role: input.role, organizationId };
  }

  async addOrganization(input: { name: string; type: "CABINET" | "HOSPITAL"; rooms?: unknown }) {
    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.create({ data: { name: input.name.trim(), type: input.type } });
      const parsedRooms = typeof input.rooms === "string" ? JSON.parse(input.rooms || "[]") : input.rooms;
      const rooms = (Array.isArray(parsedRooms) ? parsedRooms : []).map((room: { code: string; name: string; type: string; isOperatingRoom?: boolean }) => ({ organizationId: organization.id, code: room.code.trim(), name: room.name.trim(), type: room.type.trim() || "CONSULTATION", isOperatingRoom: Boolean(room.isOperatingRoom) }));
      if (rooms.length) await tx.room.createMany({ data: rooms, skipDuplicates: false });
      return { ...organization, roomsCreated: rooms.length };
    });
  }

  async updateOrganization(id: string, input: { name?: string; type?: "CABINET" | "HOSPITAL"; rooms?: unknown }) {
    return this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.update({ where: { id }, data: { ...(input.name ? { name: input.name.trim() } : {}), ...(input.type ? { type: input.type } : {}) } });
      if (Array.isArray(input.rooms)) for (const room of input.rooms as { id?: string; code?: string; name: string; type: string; isActive?: boolean }[]) {
        if (!room.name?.trim()) continue;
        if (room.id) await tx.room.update({ where: { id: room.id }, data: { name: room.name.trim(), type: room.type, isActive: room.isActive !== false } });
        else await tx.room.create({ data: { organizationId: id, code: room.code?.trim() || `ROOM-${randomUUID().slice(0, 8).toUpperCase()}`, name: room.name.trim(), type: room.type || "CONSULTATION", isOperatingRoom: room.type === "OPERATING", isActive: room.isActive !== false } });
      }
      return organization;
    });
  }

  async updateUser(id: string, input: { email?: string; displayName?: string; role?: string }) {
    const user = await this.prisma.user.update({ where: { id }, data: { ...(input.email ? { email: input.email.trim().toLowerCase() } : {}), ...(input.displayName ? { displayName: input.displayName.trim() } : {}) } });
    if (input.role) await this.prisma.organizationMember.updateMany({ where: { userId: id }, data: { role: input.role as "ADMIN" | "DOCTOR" | "NURSE" | "SECRETARY" | "PATIENT" } });
    return { id: user.id, email: user.email, displayName: user.displayName, role: input.role };
  }

  async archiveUser(id: string) {
    await this.prisma.organizationMember.updateMany({ where: { userId: id }, data: { active: false } });
    return { id, archived: true };
  }

  async getPermissions() {
    return (this.prisma as any).permission.findMany({ where: { isActive: true }, orderBy: { code: "asc" } });
  }

  async getParameters() { return (this.prisma as any).parameter.findMany({ orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { label: "asc" }] }); }

  async createParameter(input: { category: string; code: string; label: string; description?: string }) {
    return (this.prisma as any).parameter.create({ data: { category: input.category, code: input.code.trim().toUpperCase(), label: input.label.trim(), description: input.description?.trim() || null } });
  }

  async updateParameter(id: string, input: { category: string; code: string; label: string; description?: string }) {
    return (this.prisma as any).parameter.update({ where: { id }, data: { category: input.category, code: input.code.trim().toUpperCase(), label: input.label.trim(), description: input.description?.trim() || null } });
  }

  async archiveParameter(id: string) {
    return (this.prisma as any).parameter.update({ where: { id }, data: { isActive: false } });
  }

  async restoreParameter(id: string) {
    return (this.prisma as any).parameter.update({ where: { id }, data: { isActive: true } });
  }

  async getUsers(organizationId?: string) {
    const rows = await this.prisma.organizationMember.findMany({ where: organizationId ? { organizationId } : undefined, include: { organization: true, user: { include: { doctorProfile: true, nurseProfile: true } } } });
    const members = rows.map((row) => ({ id: row.user.id, name: row.user.displayName, email: row.user.email, role: row.role, organizationId: row.organizationId, organizationName: row.organization.name, professionalId: row.user.doctorProfile?.id ?? row.user.nurseProfile?.id ?? null, specialty: row.user.doctorProfile?.specialty ?? null, department: row.user.nurseProfile?.department ?? null, active: row.active }));
    if (organizationId) return members;
    const platformAdmins = await this.prisma.user.findMany({ where: { isPlatformAdmin: true }, orderBy: { displayName: "asc" } });
    return [...platformAdmins.map((user) => ({ id: user.id, name: user.displayName, email: user.email, role: "PLATFORM_ADMIN", organizationId: null, organizationName: "Administration plateforme", professionalId: null, specialty: null, department: null, active: true })), ...members];
  }

  async getOrganizations(organizationId?: string) {
    return this.prisma.organization.findMany({ where: organizationId ? { id: organizationId } : undefined, orderBy: { name: "asc" }, include: { rooms: { orderBy: { code: "asc" } }, _count: { select: { members: true, rooms: true, patientLinks: true } } } });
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
    const validRoles = ["ADMIN", "DOCTOR", "NURSE", "SECRETARY", "PATIENT"];
    if (!validRoles.includes(role)) throw new NotFoundException("Rôle introuvable.");
    const permissions = await db.permission.findMany({ where: { code: { in: codes }, isActive: true } });
    await db.$transaction([
      db.rolePermission.deleteMany({ where: { role } }),
      ...permissions.map((permission: { id: string }) => db.rolePermission.create({ data: { role, permissionId: permission.id } })),
    ]);
    return this.getRolePermissions();
  }

  private async addStaff(input: StaffInput, role: "DOCTOR" | "NURSE") {
    const organization = await this.prisma.organization.findUnique({ where: { id: input.organizationId } });
    if (!organization) throw new NotFoundException("Établissement introuvable.");
    const email = input.email.trim().toLowerCase();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException("Cette adresse e-mail est déjà utilisée.");
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { email, displayName: input.displayName.trim(), passwordHash: AuthService.hashPassword(input.password) } });
      await tx.organizationMember.create({ data: { organizationId: input.organizationId, userId: created.id, role } });
      if (role === "DOCTOR") await tx.doctor.create({ data: { userId: created.id, specialty: input.specialty?.trim() || null } });
      else await tx.nurse.create({ data: { userId: created.id, department: input.department?.trim() || null } });
      return created;
    });
    return { id: user.id, email: user.email, displayName: user.displayName, role, organizationId: input.organizationId };
  }
}
