import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { isUUID } from "class-validator";
import { permissions } from "../auth/permissions";
import { PrismaService } from "../prisma/prisma.service";
import { decryptBytes, decryptField, encryptBytes, encryptField, hashField } from "../security/field-encryption";
import { replaceOrganizationCountries } from "../prisma/organization-countries";
import type { AuthUser } from "../auth/auth.types";
import { activeAppointments, activeOperations, assertPortalAppointmentAvailable, clinicDateTime, lockSchedule, slotFields } from "./schedule";
import type { Prisma } from "@prisma/client";
import { clinicalAdministrator, doctorScope, documentScope, requirePermission } from "./access-scope";
import { pagination } from "./pagination";
import { transactionClient } from "../prisma/transaction-client";

function canAccessDocuments(user: AuthUser | undefined, organizationId: string, write = false) {
  // Un administrateur plateforme peut intervenir dans l'établissement actif
  // sélectionné par la session. Les autres comptes restent strictement
  // limités à leur établissement et à leurs permissions persistées.
  if (!user || (!user.isPlatformAdmin && user.organizationId !== organizationId)) return false;
  if (user.isPlatformAdmin) return true;
  if (write) return user.permissions.includes(permissions.DOCUMENTS_WRITE);
  return user.permissions.includes(permissions.DOCUMENTS_READ) || user.permissions.includes(permissions.DOCUMENTS_WRITE);
}

function parseDocument(value: unknown) {
  const { id, consultationId, patientId, doctorId, title, type, storageKey, mimeType, sizeBytes, checksum, isPrivate } = (value ?? {}) as Record<string, unknown>;
  if (typeof id !== "string" || !isUUID(id) || (consultationId !== undefined && consultationId !== "" && (typeof consultationId !== "string" || !isUUID(consultationId))) || (patientId !== undefined && (typeof patientId !== "string" || !isUUID(patientId))) || (doctorId !== undefined && (typeof doctorId !== "string" || !isUUID(doctorId)))
    || typeof title !== "string" || !title.trim() || title.trim().startsWith("enc:v1:")
    || typeof type !== "string" || !/^[A-Z][A-Z0-9_]{1,60}$/.test(type)) {
    throw new BadRequestException("Référence de document invalide.");
  }
  if (storageKey !== undefined && (typeof storageKey !== "string" || storageKey.length > 500)) throw new BadRequestException("Emplacement du document invalide.");
  if (mimeType !== undefined && (typeof mimeType !== "string" || mimeType.length > 120)) throw new BadRequestException("Type MIME invalide.");
  if (sizeBytes !== undefined && (!Number.isInteger(sizeBytes) || Number(sizeBytes) < 0 || Number(sizeBytes) > 100 * 1024 * 1024)) throw new BadRequestException("Taille de document invalide.");
  if (isPrivate !== undefined && typeof isPrivate !== "boolean") throw new BadRequestException("Confidentialité du document invalide.");
  return { id, consultationId: consultationId ? consultationId as string : undefined, patientId: patientId as string | undefined, doctorId: doctorId as string | undefined, title: title.trim(), type, storageKey: storageKey as string | undefined, mimeType: mimeType as string | undefined, sizeBytes: sizeBytes as number | undefined, checksum: checksum as string | undefined, isPrivate: isPrivate as boolean | undefined };
}

@Injectable()
export class ClinicService {
  constructor(private readonly prisma: PrismaService) {}

  getCareTeam(user: AuthUser) {
    return this.prisma.doctorNurse.findMany({ where: { organizationId: user.organizationId }, select: { doctorId: true, nurseId: true } });
  }

  async setCareTeam(user: AuthUser, doctorId: string, nurseIds: unknown) {
    requirePermission(user, permissions.STAFF_WRITE);
    if (!user.isPlatformAdmin && !user.roles.some(role => ["ORGANIZATION_ADMIN", "CABINET_ADMIN"].includes(role))) this.forbidden();
    if (!Array.isArray(nurseIds) || nurseIds.length > 100 || nurseIds.some(id => typeof id !== "string" || !isUUID(id))) throw new BadRequestException("Équipe invalide.");
    const ids = [...new Set(nurseIds as string[])];
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`team:${user.organizationId}:${doctorId}`}, 0))`;
      const membership = { isActive: true, organizationLinks: { some: { organizationId: user.organizationId, active: true } } };
      if (!await tx.doctor.count({ where: { id: doctorId, user: membership } }) || await tx.nurse.count({ where: { id: { in: ids }, user: membership } }) !== ids.length) this.forbidden();
      await tx.doctorNurse.deleteMany({ where: { organizationId: user.organizationId, doctorId, nurseId: { notIn: ids } } });
      await tx.doctorNurse.createMany({ data: ids.map(nurseId => ({ organizationId: user.organizationId, doctorId, nurseId })), skipDuplicates: true });
      return { saved: true };
    });
  }

  async saveDocument(user: AuthUser, payload: { document?: unknown; contentBase64?: string; mimeType?: string }) {
    return this.prisma.$transaction(async tx => {
      const document = parseDocument(payload.document);
      const previous = await tx.documentReference.findUnique({ where: { id: document.id }, select: { sizeBytes: true, patientId: true, doctorId: true } });
      if (!previous?.sizeBytes && !payload.contentBase64) throw new BadRequestException("Fichier manquant.");
      const clinic = new ClinicService(transactionClient(tx));
      await clinic.saveContext(user.organizationId, { documents: [{ ...document, patientId: document.patientId ?? previous?.patientId, doctorId: document.doctorId ?? previous?.doctorId }] }, false, user);
      if (payload.contentBase64) await clinic.attachDocumentFile(user, document.id, payload);
      return { id: document.id };
    }, { timeout: 60_000 });
  }

  authorizeChanges(user: AuthUser, organizationId: string, payload: unknown) {
    if (!user || user.organizationId !== organizationId) this.forbidden();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new BadRequestException("Données invalides.");
    const data = payload as Record<string, unknown>;
    const required: Record<string, string> = { patients: "patients:write", appointments: "appointments:write", consultations: "consultations:write", operations: "operations:write", documents: "documents:write", rooms: "organization:settings", medications: "prescriptions:write", inventory: "stock:write", stockMovements: "stock:write" };
    for (const [name, permission] of Object.entries(required)) {
      if (data[name] === undefined) continue;
      if (!Array.isArray(data[name]) || data[name].length > 500) throw new BadRequestException(`Collection ${name} invalide (500 éléments maximum).`);
      if (data[name].length) {
        requirePermission(user, permission);
        for (const row of data[name]) if (!row || typeof row !== "object" || typeof row.id !== "string" || !isUUID(row.id)) throw new BadRequestException(`Identifiant ${name} invalide.`);
      }
    }
    if (data.organization) requirePermission(user, "organization:settings");
  }

  async assertPatientAccess(user: AuthUser, patientId: string) {
    const scope = await doctorScope(this.prisma, user);
    const link = await this.prisma.patientOrganization.findFirst({ where: { patientId, organizationId: user.organizationId, ...(scope ? { patient: { doctorAssignments: { some: { organizationId: user.organizationId, doctorId: { in: scope } } } } } : {}) }, select: { id: true } });
    if (!link) this.forbidden();
  }

  async getAppointments(user: AuthUser, query: { from?: string; to?: string; page?: string; limit?: string; doctorId?: string; status?: string; type?: string }) {
    const organizationId = user.organizationId;
    if (!organizationId) return this.forbidden();
    requirePermission(user, permissions.APPOINTMENTS_READ, permissions.APPOINTMENTS_WRITE);
    const { page, limit } = pagination(query);
    const scope = await doctorScope(this.prisma, user);
    const parseDate = (value: string | undefined, label: string) => {
      if (!value) return undefined;
      const parsed = new Date(value);
      if (!Number.isFinite(parsed.getTime())) throw new BadRequestException(`Date ${label} invalide.`);
      return parsed;
    };
    const from = parseDate(query.from, "de début");
    const to = parseDate(query.to, "de fin");
    if (from && to && from >= to) throw new BadRequestException("La période demandée est invalide.");
    if (query.doctorId && !isUUID(query.doctorId)) throw new BadRequestException("Médecin invalide.");
    const where: Prisma.AppointmentWhereInput = {
      organizationId,
      AND: scope ? [{ OR: [{ doctorId: { in: scope } }, { operation: { team: { some: user.nurseId ? { nurseId: user.nurseId } : { doctorId: user.doctorId ?? "00000000-0000-4000-8000-000000000000" } } } }] }] : undefined,
      ...(query.doctorId ? { doctorId: query.doctorId } : {}),
      ...(query.status ? { status: query.status as any } : {}),
      ...(query.type ? { type: query.type as any } : {}),
      ...(from || to ? { startsAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.appointment.count({ where }),
      this.prisma.appointment.findMany({
        where,
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, patientId: true, doctorId: true, medicalRecordId: true, startsAt: true, endsAt: true, reason: true, status: true, type: true, typeParameterId: true, roomId: true, typeParameter: { select: { code: true } } },
      }),
    ]);
    return { items: rows.map((appointment) => ({ ...slotFields(appointment.startsAt, appointment.endsAt), id: appointment.id, patientId: appointment.patientId, doctorId: appointment.doctorId, medicalRecordId: appointment.medicalRecordId ?? "", reason: appointment.reason ?? "", status: appointment.status, type: appointment.typeParameter?.code ?? appointment.type, typeParameterId: appointment.typeParameterId ?? "", roomId: appointment.roomId ?? "" })), page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  async getConsultations(user: AuthUser, query: { page?: string; limit?: string; patientId?: string; doctorId?: string; from?: string; to?: string }) {
    const organizationId = user.organizationId;
    if (!organizationId) return this.forbidden();
    requirePermission(user, permissions.CONSULTATIONS_READ, permissions.CONSULTATIONS_WRITE);
    if (!clinicalAdministrator(user) && (!user.roles.includes("DOCTOR") || !user.doctorId)) this.forbidden();
    const { page, limit } = pagination(query);
    for (const [label, value] of [["patient", query.patientId], ["doctor", query.doctorId]] as const) if (value && !isUUID(value)) throw new BadRequestException(`${label} invalide.`);
    const parseDate = (value: string | undefined) => value ? new Date(value) : undefined;
    const from = parseDate(query.from); const to = parseDate(query.to);
    if ((from && !Number.isFinite(from.getTime())) || (to && !Number.isFinite(to.getTime())) || (from && to && from >= to)) throw new BadRequestException("Période de consultation invalide.");
    const admin = clinicalAdministrator(user);
    const where: Prisma.ConsultationWhereInput = { organizationId, status: { not: "ARCHIVED" }, AND: admin ? [] : [{ doctorId: user.doctorId! }], ...(query.patientId ? { patientId: query.patientId } : {}), ...(query.doctorId ? { doctorId: query.doctorId } : {}), ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}) };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.consultation.count({ where }),
      this.prisma.consultation.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit, select: { id: true, patientId: true, doctorId: true, appointmentId: true, medicalRecordId: true, notes: true, diagnosis: true, createdAt: true, validatedAt: true, status: true } }),
    ]);
    return { items: rows.map((row) => ({ ...row, notes: decryptField(row.notes) ?? "", diagnosis: decryptField(row.diagnosis) ?? "", createdAt: row.createdAt.toISOString(), validatedAt: row.validatedAt?.toISOString() ?? null })), page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  async getDocuments(user: AuthUser, query: { page?: string; limit?: string; patientId?: string; doctorId?: string; type?: string }) {
    const organizationId = user.organizationId;
    if (!organizationId || !(await this.canReadDocumentsFromDatabase(user, organizationId))) return this.forbidden();
    const { page, limit } = pagination(query);
    for (const [label, value] of [["patient", query.patientId], ["doctor", query.doctorId]] as const) if (value && !isUUID(value)) throw new BadRequestException(`${label} invalide.`);
    const where: Prisma.DocumentReferenceWhereInput = {
      organizationId,
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(query.doctorId ? { doctorId: query.doctorId } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...documentScope(user),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.documentReference.count({ where }),
      this.prisma.documentReference.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * limit, take: limit, select: { id: true, consultationId: true, patientId: true, doctorId: true, title: true, type: true, createdAt: true, mimeType: true, sizeBytes: true, isPrivate: true } }),
    ]);
    return { items: rows.map((row) => ({ ...row, title: decryptField(row.title) ?? "Document médical" })), page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  async getPatients(user: AuthUser, query: { page?: string; limit?: string; status?: string; search?: string; identifierType?: string; identifierValue?: string }) {
    const organizationId = user.organizationId;
    if (!organizationId) return this.forbidden();
    const status = query.status ?? "active";
    if (!["active", "archived", "all"].includes(status)) throw new BadRequestException("Statut patient invalide.");
    requirePermission(user, permissions.PATIENTS_READ, permissions.PATIENTS_WRITE);
    const { page, limit } = pagination(query);
    const admin = user.isPlatformAdmin || user.roles.includes("ORGANIZATION_ADMIN") || user.roles.includes("CABINET_ADMIN");
    const restrictedNurse = user.roles.includes("NURSE") && !admin;
    if ((query.identifierType && !["CIN", "PASSPORT"].includes(query.identifierType)) || (query.identifierValue && !query.identifierType)) throw new BadRequestException("Type d’identifiant invalide.");
    const normalizedIdentifier = query.identifierValue?.trim().replace(/\s/g, "").toUpperCase();
    const identifierFilter = normalizedIdentifier && normalizedIdentifier.length >= 3 ? (query.identifierType === "CIN" ? { cinHash: hashField(normalizedIdentifier) } : { passportCodeHash: hashField(normalizedIdentifier) }) : {};
    if (query.identifierValue !== undefined && (!normalizedIdentifier || normalizedIdentifier.length < 3 || normalizedIdentifier.length > 100)) throw new BadRequestException("Identifiant patient invalide.");
    const scope = await doctorScope(this.prisma, user);
    const search = query.search?.trim();
    const where: Prisma.PatientOrganizationWhereInput = {
      organizationId,
      ...identifierFilter,
      ...(status === "active" ? { isArchived: false } : status === "archived" ? { isArchived: true } : {}),
      patient: { ...(scope ? { doctorAssignments: { some: { organizationId, doctorId: { in: scope } } } } : {}), ...(search ? { OR: [{ firstName: { contains: search, mode: "insensitive" as const } }, { lastName: { contains: search, mode: "insensitive" as const } }] } : {}) },
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.patientOrganization.count({ where }),
      this.prisma.patientOrganization.findMany({ where, orderBy: [{ patient: { lastName: "asc" } }, { patient: { firstName: "asc" } }, { patientId: "asc" }], skip: (page - 1) * limit, take: limit, select: { patient: { select: { id: true, firstName: true, lastName: true, dateOfBirth: true, phone: true, bloodGroup: true, allergies: true, cin: true, passportCode: true } }, isArchived: true, reference: true } }),
    ]);
    return { items: rows.map(({ patient, isArchived, reference }) => ({ id: patient.id, firstName: patient.firstName, lastName: patient.lastName, dateOfBirth: patient.dateOfBirth?.toISOString().slice(0, 10) ?? "", phone: restrictedNurse ? "" : patient.phone ?? "", bloodGroup: decryptField(patient.bloodGroup) ?? "", allergies: decryptField(patient.allergies) ?? "", cin: restrictedNurse ? "" : decryptField(patient.cin) ?? "", passportCode: restrictedNurse ? "" : decryptField(patient.passportCode) ?? "", reference: reference ?? "", isArchived })), page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  async getMedicalRecord(user: AuthUser, patientId: string) {
    const organizationId = user.organizationId;
    if (!organizationId || !isUUID(patientId)) return this.forbidden();
    requirePermission(user, "medical-records:read", "medical-records:write", permissions.CONSULTATIONS_READ, permissions.CONSULTATIONS_WRITE);
    const admin = clinicalAdministrator(user);
    if (!admin && (!user.roles.includes("DOCTOR") || !user.doctorId)) this.forbidden();
    await this.assertPatientAccess(user, patientId);
    const link = await this.prisma.patientOrganization.findUnique({ where: { patientId_organizationId: { patientId, organizationId } }, select: { isArchived: true, patient: { select: { id: true, firstName: true, lastName: true, dateOfBirth: true } } } });
    if (!link) throw new NotFoundException("Patient introuvable dans cet établissement.");
    if (!admin && user.doctorId) {
      const assigned = await this.prisma.patientDoctor.count({ where: { patientId, organizationId, doctorId: user.doctorId, statusParameter: { code: "ACTIVE", category: "PATIENT_DOCTOR_STATUS", isActive: true } } });
      if (!assigned) return this.forbidden();
    }
    const doctorFilter = admin ? {} : { doctorId: user.doctorId ?? "" };
    const [appointments, consultations, operations, documents] = await Promise.all([
      this.prisma.appointment.findMany({ where: { organizationId, patientId, ...(admin ? {} : { doctorId: user.doctorId ?? "" }), ...(link.isArchived ? {} : { status: { not: "ARCHIVED" as any } }) }, orderBy: { startsAt: "desc" }, take: 200, select: { id: true, doctorId: true, medicalRecordId: true, startsAt: true, endsAt: true, reason: true, status: true, type: true, typeParameterId: true, roomId: true, typeParameter: { select: { code: true } } } }),
      this.prisma.consultation.findMany({ where: { organizationId, patientId, ...doctorFilter, ...(link.isArchived ? {} : { status: { not: "ARCHIVED" as any } }) }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, patientId: true, doctorId: true, appointmentId: true, medicalRecordId: true, notes: true, diagnosis: true, createdAt: true, validatedAt: true, status: true, prescriptions: { include: { items: { include: { medication: true } } } } } }),
      this.prisma.operation.findMany({ where: { organizationId, patientId, ...(admin ? {} : { OR: [{ responsibleDoctorId: user.doctorId! }, { team: { some: { doctorId: user.doctorId! } } }] }), ...(link.isArchived ? {} : { status: { not: "ARCHIVED" as any } }) }, orderBy: { scheduledStart: "desc" }, take: 200, select: { id: true, departmentId: true, team: { select: { doctorId: true, nurseId: true } }, appointmentId: true, patientId: true, responsibleDoctorId: true, scheduledStart: true, scheduledEnd: true, title: true, indication: true, report: true, status: true, roomId: true } }),
      this.prisma.documentReference.findMany({ where: { organizationId, patientId, ...documentScope(user) }, orderBy: { createdAt: "desc" }, take: 200, select: { id: true, consultationId: true, patientId: true, doctorId: true, title: true, type: true, createdAt: true, mimeType: true, sizeBytes: true, isPrivate: true } }),
    ]);
    return { patient: { ...link.patient, dateOfBirth: link.patient.dateOfBirth?.toISOString().slice(0, 10) ?? "", isArchived: link.isArchived }, appointments: appointments.map((entry) => ({ ...slotFields(entry.startsAt, entry.endsAt), id: entry.id, patientId, doctorId: entry.doctorId, medicalRecordId: entry.medicalRecordId ?? "", reason: entry.reason ?? "", status: entry.status, type: entry.typeParameter?.code ?? entry.type, typeParameterId: entry.typeParameterId ?? "", roomId: entry.roomId ?? "" })), consultations: consultations.map((entry) => ({ id: entry.id, patientId: entry.patientId, doctorId: entry.doctorId, appointmentId: entry.appointmentId ?? "", medicalRecordId: entry.medicalRecordId ?? "", notes: decryptField(entry.notes) ?? "", diagnosis: decryptField(entry.diagnosis) ?? "", createdAt: entry.createdAt.toISOString(), validatedAt: entry.validatedAt?.toISOString() ?? null, status: entry.status, prescriptions: entry.prescriptions.map((prescription) => ({ id: prescription.id, consultationId: prescription.consultationId, appointmentId: prescription.appointmentId ?? "", validatedAt: prescription.validatedAt?.toISOString() ?? null, note: decryptField(prescription.note) ?? "", items: prescription.items.map((item) => ({ id: item.id, medicationId: item.medicationId ?? "", medicationName: item.medication?.name ?? decryptField(item.freeText) ?? "", countryId: item.medication?.countryId ?? "", dosage: decryptField(item.dosage) ?? "", frequency: decryptField(item.frequency) ?? "", duration: decryptField(item.duration) ?? "", instructions: decryptField(item.instructions) ?? "", quantity: item.quantity == null ? null : Number(item.quantity) })) })) })), operations: operations.map((entry) => ({ ...slotFields(entry.scheduledStart, entry.scheduledEnd), id: entry.id, appointmentId: entry.appointmentId ?? "", patientId: entry.patientId, responsibleDoctorId: entry.responsibleDoctorId, departmentId: entry.departmentId ?? "", teamIds: entry.team.map(member => member.doctorId ?? member.nurseId ?? ""), accessible: true, title: decryptField(entry.title) ?? "", indication: decryptField(entry.indication) ?? "", report: decryptField(entry.report) ?? "", status: entry.status, roomId: entry.roomId ?? "" })), documents: documents.map((entry) => ({ ...entry, title: decryptField(entry.title) ?? "Document médical", createdAt: entry.createdAt.toISOString(), mimeType: entry.mimeType ?? "", sizeBytes: entry.sizeBytes ?? 0 })) };
  }

  async canWriteDocumentsFromDatabase(user: AuthUser | undefined, organizationId: string) {
    if (!user) return false;
    if (user.isPlatformAdmin) return true;
    if (user.organizationId !== organizationId) return false;
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId: user.userId, organizationId, active: true },
      select: { role: true, roleId: true },
    });
    if (!memberships.length) return false;
    const links = memberships.map((membership) => membership.roleId
      ? { organizationRoleId: membership.roleId }
      : { role: membership.role });
    const permission = await (this.prisma as any).rolePermission.findFirst({
      where: {
        OR: links,
        permission: { code: permissions.DOCUMENTS_WRITE, isActive: true },
      },
      select: { id: true },
    });
    return Boolean(permission);
  }

  async canReadDocumentsFromDatabase(user: AuthUser | undefined, organizationId: string) {
    if (!user) return false;
    if (user.isPlatformAdmin) return true;
    if (user.organizationId !== organizationId) return false;
    const memberships = await this.prisma.organizationMember.findMany({ where: { userId: user.userId, organizationId, active: true }, select: { role: true, roleId: true } });
    if (!memberships.length) return false;
    const links = memberships.map((membership) => membership.roleId ? { organizationRoleId: membership.roleId } : { role: membership.role });
    const permission = await (this.prisma as any).rolePermission.findFirst({ where: { OR: links, permission: { code: { in: [permissions.DOCUMENTS_READ, permissions.DOCUMENTS_WRITE] }, isActive: true } }, select: { id: true } });
    return Boolean(permission);
  }

  // The web client uses the context for the dashboard and the current agenda.
  // Keeping the complete medical history in this response makes the browser
  // and API response grow linearly with the lifetime of an organization.
  private static readonly CONTEXT_APPOINTMENT_DAYS = 45;
  private static readonly CONTEXT_TODAY_CONSULTATION_LIMIT = 400;
  private static readonly CONTEXT_YESTERDAY_CONSULTATION_LIMIT = 100;

  async getContextsForUser(user: AuthUser) {
    const links = await this.prisma.organizationMember.findMany({
      where: { userId: user.userId, active: true, organization: { isActive: true } },
      select: { organizationId: true, role: true },
      orderBy: { organization: { name: "asc" } },
    });
    const multiOrganizationDoctor = user.roles.includes("DOCTOR") && !user.roles.includes("ORGANIZATION_ADMIN") && !user.roles.includes("CABINET_ADMIN") && links.length > 1;
    const allowed = multiOrganizationDoctor ? links : links.filter((link) => link.organizationId === user.organizationId);
    return Promise.all(allowed.map((link) => this.getContext(link.organizationId, {
      ...user,
      organizationId: link.organizationId,
      // The session's permissions apply only to the selected organization.
      permissions: link.organizationId === user.organizationId ? user.permissions : [],
      roles: links.filter((candidate) => candidate.organizationId === link.organizationId).map((candidate) => candidate.role),
    })));
  }

  async getContext(organizationId: string, user?: AuthUser) {
    if (!user || user.organizationId !== organizationId) this.forbidden();
    const now = new Date();
    const appointmentFrom = new Date(now);
    appointmentFrom.setDate(appointmentFrom.getDate() - ClinicService.CONTEXT_APPOINTMENT_DAYS);
    const appointmentTo = new Date(now);
    appointmentTo.setDate(appointmentTo.getDate() + ClinicService.CONTEXT_APPOINTMENT_DAYS);
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterdayStart = new Date(todayStart);
    yesterdayStart.setDate(yesterdayStart.getDate() - 1);
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true, name: true, type: true,
        departments: { orderBy: { name: "asc" } },
        rooms: { orderBy: { name: "asc" } },
        members: { where: { active: true }, include: { user: true, }, },
        patientLinks: { include: { patient: true } },
        medicalRecords: true,
        // Historical records are loaded on demand by the patient dossier.
        // The initial context only needs the current agenda window.
        appointments: {
          where: {
            OR: [
              { startsAt: { gte: todayStart, lte: appointmentTo } },
              { startsAt: { lt: todayStart }, status: { in: ["COMPLETED", "CANCELLED", "NO_SHOW", "ARCHIVED"] } },
            ],
          },
          include: { typeParameter: true }, orderBy: { startsAt: "desc" }, take: 500,
        },
        consultations: false,
        operations: { include: { team: true }, orderBy: { scheduledStart: "asc" } },
        inventoryItems: { orderBy: { name: "asc" } },
      },
    });

    if (!organization) throw new NotFoundException("Établissement introuvable.");

    // The initial screen prioritizes the working queue: 400 consultations from
    // today and 100 from yesterday. Older history is intentionally fetched by
    // the dossier search instead of being shipped with every page load.
    const consultationInclude = { prescriptions: { include: { items: { include: { medication: true } } } } } as const;
    const [todayConsultations, yesterdayConsultations] = await Promise.all([
      this.prisma.consultation.findMany({ where: { organizationId, createdAt: { gte: todayStart } }, include: consultationInclude, orderBy: { createdAt: "desc" }, take: ClinicService.CONTEXT_TODAY_CONSULTATION_LIMIT }),
      this.prisma.consultation.findMany({ where: { organizationId, createdAt: { gte: yesterdayStart, lt: todayStart } }, include: consultationInclude, orderBy: { createdAt: "desc" }, take: ClinicService.CONTEXT_YESTERDAY_CONSULTATION_LIMIT }),
    ]);
    const initialConsultations = [...todayConsultations, ...yesterdayConsultations];

    const doctorLinks = organization.members.filter((member) => member.role === "DOCTOR" || member.role === "CABINET_ADMIN");
    const nurseLinks = organization.members.filter((member) => member.role === "NURSE");
    const doctorUsers = await this.prisma.doctor.findMany({ where: { userId: { in: doctorLinks.map((link) => link.userId) } }, include: { user: true } });
    const nurseUsers = await this.prisma.nurse.findMany({ where: { userId: { in: nurseLinks.map((link) => link.userId) } }, include: { user: true } });
    const stockLots = await this.prisma.stockLot.findMany({ where: { inventoryItem: { organizationId } }, include: { movements: true } });
    const medications = await (this.prisma.medication as any).findMany({ orderBy: { name: "asc" }, include: { country: true } });
    const countries = await this.prisma.country.findMany({ where: { OR: [{ isActive: true }, { organizations: { some: { organizationId } } }] }, orderBy: { name: "asc" } });
    const organizationCountries = await (this.prisma as any).organizationCountry.findMany({ where: { organizationId }, include: { country: true }, orderBy: { country: { name: "asc" } } });
    const prescriptionParameters = await this.prisma.parameter.findMany({ where: { organizationId: null, isActive: true, category: { in: ["DOSAGE_UNIT", "PRESCRIPTION_FREQUENCY", "PRESCRIPTION_DURATION"] as any } }, orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { label: "asc" }] });
    const bloodGroupParameters = await this.prisma.parameter.findMany({ where: { organizationId: null, isActive: true, category: "BLOOD_GROUP" as any }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] });
    const documentTypeParameters = await this.prisma.parameter.findMany({ where: { organizationId: null, isActive: true, category: "DOCUMENT_TYPE" as any }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] });
    const patientIdentifierParameters = await this.prisma.parameter.findMany({ where: { organizationId: null, isActive: true, category: "PATIENT_IDENTIFIER_TYPE" as any }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] });

    // Un médecin simple ne voit que son périmètre. Un administrateur
    // d'établissement qui possède aussi le rôle médecin conserve la vue globale.
    const archivedPatientIds = new Set(organization.patientLinks.filter((link) => (link as any).isArchived).map(({ patient }) => patient.id));
    const activeRecords = organization.medicalRecords.filter((record) => !archivedPatientIds.has(record.patientId));
    const activeAppointments = organization.appointments.filter((entry) => !archivedPatientIds.has(entry.patientId));
    const activeConsultations = initialConsultations.filter((entry) => !archivedPatientIds.has(entry.patientId));
    const activeOperations = organization.operations.filter((entry) => !archivedPatientIds.has(entry.patientId));
    const nurseProfile = user?.roles.includes("NURSE") && !user.isPlatformAdmin && !user.roles.includes("ORGANIZATION_ADMIN") && !user.roles.includes("CABINET_ADMIN")
      ? await this.prisma.nurse.findUnique({ where: { userId: user.userId }, select: { id: true } })
      : null;
    const scopedDoctorId = user?.doctorId && !clinicalAdministrator(user) ? user.doctorId : null;
    const scopedNurseId = user?.roles.includes("NURSE") && !user.isPlatformAdmin && !user.roles.includes("ORGANIZATION_ADMIN") && !user.roles.includes("CABINET_ADMIN") ? user.nurseId ?? nurseProfile?.id ?? null : null;
    const assignedPatientIds = scopedDoctorId
      ? new Set((await this.prisma.patientDoctor.findMany({
          where: { organizationId, doctorId: scopedDoctorId, statusParameter: { category: "PATIENT_DOCTOR_STATUS", code: "ACTIVE", isActive: true } },
          select: { patientId: true },
        })).map((entry) => entry.patientId))
      : null;
    const teamOperationIds = scopedDoctorId
      ? new Set(organization.operations.filter((entry) => entry.team.some((member) => member.doctorId === scopedDoctorId)).map((entry) => entry.id))
      : scopedNurseId
        ? new Set(organization.operations.filter((entry) => entry.team.some((member) => member.nurseId === scopedNurseId)).map((entry) => entry.id))
        : new Set<string>();
    const teamAppointmentIds = (scopedDoctorId || scopedNurseId) ? new Set(organization.operations.filter((entry) => teamOperationIds.has(entry.id) && entry.appointmentId).map((entry) => entry.appointmentId as string)) : new Set<string>();
    const doctorPatientIds = scopedDoctorId ? new Set([
      ...(assignedPatientIds ? [...assignedPatientIds] : []),
      ...organization.medicalRecords.filter((record) => record.doctorId === scopedDoctorId).map((record) => record.patientId),
      ...organization.appointments.filter((entry) => entry.doctorId === scopedDoctorId).map((entry) => entry.patientId),
      ...initialConsultations.filter((entry) => entry.doctorId === scopedDoctorId).map((entry) => entry.patientId),
      ...organization.operations.filter((entry) => entry.responsibleDoctorId === scopedDoctorId || teamOperationIds.has(entry.id)).map((entry) => entry.patientId),
    ]) : scopedNurseId ? new Set(organization.operations.filter((entry) => teamOperationIds.has(entry.id)).map((entry) => entry.patientId)) : null;
    const visibleRecords = scopedDoctorId ? activeRecords.filter((record) => record.doctorId === scopedDoctorId) : scopedNurseId ? [] : activeRecords;
    const visibleAppointments = scopedDoctorId ? activeAppointments.filter((entry) => entry.doctorId === scopedDoctorId || teamAppointmentIds.has(entry.id)) : scopedNurseId ? activeAppointments.filter((entry) => teamAppointmentIds.has(entry.id)) : activeAppointments;
    const visibleConsultations = scopedDoctorId ? activeConsultations.filter((entry) => entry.doctorId === scopedDoctorId) : scopedNurseId ? [] : activeConsultations;
    const documents = canAccessDocuments(user, organizationId)
      ? await this.prisma.documentReference.findMany({
          where: { organizationId, ...documentScope(user) },
          orderBy: { createdAt: "asc" },
          // Ne jamais charger le PDF/image dans le contexte de la page :
          // le binaire est récupéré uniquement lors de la consultation.
          select: { id: true, consultationId: true, patientId: true, doctorId: true, title: true, type: true, mimeType: true, sizeBytes: true, checksum: true, isPrivate: true, createdAt: true },
        })
      : [];
    const visibleOperations = scopedDoctorId ? activeOperations.filter((entry) => entry.responsibleDoctorId === scopedDoctorId || teamOperationIds.has(entry.id)) : scopedNurseId ? activeOperations.filter((entry) => teamOperationIds.has(entry.id)) : activeOperations;
    const visiblePatientIds = new Set([...visibleRecords.map((entry) => entry.patientId), ...visibleAppointments.map((entry) => entry.patientId), ...visibleConsultations.map((entry) => entry.patientId), ...visibleOperations.map((entry) => entry.patientId)]);
    const activePatientLinks = organization.patientLinks.filter((link) => !(link as any).isArchived);
    const careDoctors = await doctorScope(this.prisma, user);
    const carePatients = careDoctors ? new Set((await this.prisma.patientDoctor.findMany({ where: { organizationId, doctorId: { in: careDoctors } }, select: { patientId: true } })).map(row => row.patientId)) : null;
    const visiblePatientLinks = carePatients ? activePatientLinks.filter(({ patient }) => carePatients.has(patient.id)) : activePatientLinks;
    const archivedPatientLinks = organization.patientLinks.filter((link) => (link as any).isArchived && (!scopedDoctorId || doctorPatientIds?.has(link.patient.id)));
    const restrictedNurse = Boolean(user?.roles.includes("NURSE") && !user.roles.includes("ORGANIZATION_ADMIN") && !user.roles.includes("CABINET_ADMIN") && !user.isPlatformAdmin);
    const mapPatient = ({ patient, isArchived }: { patient: any; isArchived: boolean }) => ({ id: patient.id, firstName: patient.firstName, lastName: patient.lastName, dateOfBirth: patient.dateOfBirth?.toISOString().slice(0, 10) ?? "", phone: restrictedNurse ? "" : patient.phone ?? "", bloodGroup: decryptField(patient.bloodGroup) ?? "", allergies: decryptField(patient.allergies) ?? "", cin: restrictedNurse ? "" : decryptField(patient.cin) ?? "", passportCode: restrictedNurse ? "" : decryptField(patient.passportCode) ?? "", isArchived });
    // Un médecin reste limité à ses propres dossiers et opérations, mais doit
    // pouvoir identifier ses collègues pour composer l'équipe opératoire.
    const visibleDoctorUsers = doctorUsers;

    const result = {
      organization: { id: organization.id, name: organization.name, city: "", type: organization.type, countryIds: organizationCountries.map((entry: any) => entry.countryId) },
      countries: countries.map(({ id, code, name, isActive }) => ({ id, code, name, isActive })),
      doctors: visibleDoctorUsers.map((doctor) => ({ id: doctor.id, name: doctor.user.displayName, specialty: doctor.specialty })),
      nurses: nurseUsers.map((nurse) => ({ id: nurse.id, name: nurse.user.displayName })),
      medications: medications.map((medication: any) => ({ id: medication.id, name: medication.name, form: medication.form ?? "", strength: medication.strength ?? "", countryId: medication.countryId ?? "", countryName: medication.country?.name ?? "" })),
      prescriptionParameters: prescriptionParameters.map((parameter) => ({ category: parameter.category, code: parameter.code, label: parameter.label, labelEn: (parameter as any).labelEn ?? null })),
      bloodGroups: bloodGroupParameters.map((parameter) => ({ category: parameter.category, code: parameter.code, label: parameter.label, labelEn: (parameter as any).labelEn ?? null })),
      documentTypes: documentTypeParameters.map((parameter) => ({ code: parameter.code, label: parameter.label, labelEn: (parameter as any).labelEn ?? null })),
      patientIdentifierTypes: patientIdentifierParameters.map((parameter) => ({ code: parameter.code, label: parameter.label, labelEn: (parameter as any).labelEn ?? null })),
      departments: organization.departments.map((department) => ({ id: department.id, name: department.name })),
      rooms: organization.rooms.map((room) => ({ id: room.id, code: room.code || `ROOM-${room.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`, name: room.name, type: room.type, isOperatingRoom: room.isOperatingRoom, isActive: room.isActive })),
      patients: visiblePatientLinks.map((link) => mapPatient({ ...link, isArchived: (link as any).isArchived })),
      archivedPatients: archivedPatientLinks.map((link) => mapPatient({ ...link, isArchived: (link as any).isArchived })),
      medicalRecords: visibleRecords.map((record) => ({ id: record.id, patientId: record.patientId, doctorId: record.doctorId })),
      appointments: visibleAppointments.map((appointment) => ({ ...slotFields(appointment.startsAt, appointment.endsAt), id: appointment.id, patientId: appointment.patientId, doctorId: appointment.doctorId, medicalRecordId: appointment.medicalRecordId ?? "", reason: appointment.reason ?? "", status: appointment.status, type: appointment.typeParameter?.code ?? appointment.type, typeParameterId: appointment.typeParameterId ?? "", roomId: appointment.roomId ?? "" })),
      consultations: visibleConsultations.map((consultation: any) => ({ id: consultation.id, patientId: consultation.patientId, doctorId: consultation.doctorId, appointmentId: consultation.appointmentId ?? "", medicalRecordId: consultation.medicalRecordId ?? "", notes: decryptField(consultation.notes) ?? "", diagnosis: decryptField(consultation.diagnosis) ?? "", createdAt: consultation.createdAt.toISOString(), validatedAt: consultation.validatedAt?.toISOString() ?? null, status: consultation.status, prescriptions: (consultation.prescriptions ?? []).map((prescription: any) => ({ id: prescription.id, consultationId: prescription.consultationId, appointmentId: prescription.appointmentId ?? "", validatedAt: prescription.validatedAt?.toISOString() ?? null, note: decryptField(prescription.note) ?? "", items: (prescription.items ?? []).map((item: any) => ({ id: item.id, medicationId: item.medicationId ?? "", medicationName: item.medication?.name ?? decryptField(item.freeText) ?? "", countryId: item.medication?.countryId ?? "", dosage: decryptField(item.dosage) ?? "", frequency: decryptField(item.frequency) ?? "", duration: decryptField(item.duration) ?? "", instructions: decryptField(item.instructions) ?? "", quantity: item.quantity == null ? null : Number(item.quantity) })) })) })),
      operations: visibleOperations.map((operation) => ({ ...slotFields(operation.scheduledStart, operation.scheduledEnd), id: operation.id, appointmentId: operation.appointmentId ?? "", patientId: operation.patientId, responsibleDoctorId: operation.responsibleDoctorId, departmentId: operation.departmentId ?? "", teamIds: operation.team.map((entry) => entry.nurseId ?? entry.doctorId ?? ""), title: decryptField(operation.title) ?? "", indication: decryptField(operation.indication) ?? "", report: decryptField(operation.report) ?? "", status: operation.status, roomId: operation.roomId ?? "", accessible: true })),
      inventory: organization.inventoryItems.map((item) => ({ id: item.id, name: item.name, type: item.type, unit: item.unit })),
      stockMovements: stockLots.flatMap((lot) => lot.movements.length ? lot.movements.map((movement) => ({ id: movement.id, itemId: lot.inventoryItemId ?? "", deltaInThousandths: Number(movement.quantity) * (movement.type === "OUTBOUND" || movement.type === "RESERVATION" ? -1000 : 1000), reason: movement.reason ?? "", createdAt: movement.createdAt.toISOString() })) : [{ id: `lot-${lot.id}`, itemId: lot.inventoryItemId ?? "", deltaInThousandths: Number(lot.quantity) * 1000, reason: "Stock initial", createdAt: new Date().toISOString() }]),
      documents: documents.map(({ id, consultationId, patientId, doctorId, title, type, mimeType, sizeBytes, checksum, isPrivate, createdAt }) => ({
        id, consultationId, patientId, doctorId, title: decryptField(title), type, mimeType: mimeType ?? "", sizeBytes: sizeBytes ?? 0, checksum: checksum ?? "", isPrivate, createdAt: createdAt.toISOString(),
      })),
    };
    const access = (...codes: string[]) => user.isPlatformAdmin || codes.some(code => user.permissions.includes(code));
    const clinical = clinicalAdministrator(user) || user.roles.includes("DOCTOR");
    if (!access("patients:read", "patients:write", "appointments:read", "appointments:write", "documents:write", "consultations:read", "medical-records:read")) result.patients = [];
    result.archivedPatients = result.archivedPatients.filter(patient => !carePatients || carePatients.has(patient.id));
    if (!access("patients:read", "patients:write")) result.archivedPatients = [];
    if (!access("appointments:read", "appointments:write")) result.appointments = [];
    if (!clinical || !access("consultations:read", "consultations:write")) result.consultations = [];
    if (!clinical || !access("medical-records:read", "medical-records:write", "consultations:read", "consultations:write")) result.medicalRecords = [];
    if (!access("operations:read", "operations:write", "operative-records:read", "operative-records:write")) result.operations = [];
    if (!access("stock:read", "stock:write")) { result.inventory = []; result.stockMovements = []; }
    return result;
  }

  forbidden(): never { throw new ForbiddenException("Accès refusé pour cet établissement."); }

  async attachDocumentFile(user: AuthUser, documentId: string, input: { contentBase64?: string; mimeType?: string }) {
    if (!input?.contentBase64 || typeof input.contentBase64 !== "string") throw new BadRequestException("Fichier manquant.");
    const content = Buffer.from(input.contentBase64.replace(/^data:[^;]+;base64,/, ""), "base64");
    if (!content.length || content.length > 50 * 1024 * 1024) throw new BadRequestException("Le fichier doit faire moins de 50 Mo.");
    const mimeType = input.mimeType?.trim().toLowerCase() || "application/octet-stream";
    const allowedMimeTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/tiff", "text/plain"]);
    if (!allowedMimeTypes.has(mimeType)) throw new BadRequestException("Type de fichier non autorisé. Utilisez un PDF, une image ou un fichier texte.");
    if (mimeType === "application/pdf" && !(content.subarray(0, 5).toString() === "%PDF-")) throw new BadRequestException("Le contenu du fichier PDF est invalide.");
    if (mimeType === "image/png" && !(content[0] === 0x89 && content[1] === 0x50 && content[2] === 0x4e && content[3] === 0x47)) throw new BadRequestException("Le contenu de l’image PNG est invalide.");
    if (mimeType === "image/jpeg" && !(content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff)) throw new BadRequestException("Le contenu de l’image JPEG est invalide.");
    // L'établissement de référence est celui du document créé, pas forcément
    // celui présent dans le JWT (notamment pour un administrateur plateforme
    // ou après un changement d'établissement).
    const document = await this.prisma.documentReference.findUnique({ where: { id: documentId }, select: { id: true, organizationId: true, doctorId: true, isPrivate: true } });
    if (!document || !await this.canWriteDocumentsFromDatabase(user, document.organizationId)) this.forbidden();
    if (!document || (!user.isPlatformAdmin && !user.roles.includes("ORGANIZATION_ADMIN") && !user.roles.includes("CABINET_ADMIN") && document.doctorId !== user.doctorId)) this.forbidden();
    const saved = await this.prisma.documentReference.update({ where: { id: document.id }, data: { content: Buffer.from(encryptBytes(content)), mimeType, sizeBytes: content.length }, select: { id: true, mimeType: true, sizeBytes: true } });
    await this.prisma.auditEvent.create({ data: { organizationId: document.organizationId, userId: user.userId, action: "DOCUMENT_FILE_ATTACHED", entityType: "DOCUMENT_REFERENCE", entityId: document.id } });
    return saved;
  }

  async readDocumentFile(user: AuthUser, documentId: string) {
    const document = await this.prisma.documentReference.findUnique({ where: { id: documentId }, select: { organizationId: true, content: true, mimeType: true, title: true, doctorId: true, isPrivate: true } });
    if (!document || !document.content) throw new NotFoundException("Fichier introuvable.");
    if (!await this.canReadDocumentsFromDatabase(user, document.organizationId)) this.forbidden();
    const canSee = user.isPlatformAdmin || user.roles.includes("ORGANIZATION_ADMIN") || user.roles.includes("CABINET_ADMIN") || document.doctorId === user.doctorId || (!document.isPrivate && user.roles.includes("DOCTOR"));
    if (!canSee) this.forbidden();
    await this.prisma.auditEvent.create({ data: { organizationId: document.organizationId, userId: user.userId, action: "DOCUMENT_FILE_READ", entityType: "DOCUMENT_REFERENCE", entityId: documentId } });
    return { content: decryptBytes(Buffer.from(document.content)), mimeType: document.mimeType ?? "application/octet-stream", title: decryptField(document.title) ?? "document" };
  }

  async archivePatient(organizationId: string, patientId: string, archived: boolean) {
    const link = await this.prisma.patientOrganization.findUnique({ where: { patientId_organizationId: { patientId, organizationId } }, select: { patientId: true } });
    if (!link) throw new NotFoundException("Patient introuvable dans cet établissement.");
    await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      await tx.patientOrganization.update({ where: { patientId_organizationId: { patientId, organizationId } }, data: { isArchived: archived } });
      await tx.appointment.updateMany({ where: { organizationId, patientId }, data: { status: archived ? "ARCHIVED" : "PLANNED" } });
      await tx.consultation.updateMany({ where: { organizationId, patientId }, data: { status: archived ? "ARCHIVED" : "DRAFT" } });
      await tx.operation.updateMany({ where: { organizationId, patientId }, data: { status: archived ? "ARCHIVED" : "PLANNED" } });
    });
    return { id: patientId, isArchived: archived };
  }

  async archiveSummary(organizationId: string, patientId: string) {
    const link = await this.prisma.patientOrganization.findUnique({ where: { patientId_organizationId: { patientId, organizationId } }, select: { patient: { select: { firstName: true, lastName: true, isArchived: true } } } });
    if (!link) throw new NotFoundException("Patient introuvable dans cet établissement.");
    const [appointments, consultations, operations] = await Promise.all([
      this.prisma.appointment.count({ where: { organizationId, patientId, status: { not: "ARCHIVED" as any } } }),
      this.prisma.consultation.count({ where: { organizationId, patientId, status: { not: "ARCHIVED" as any } } }),
      this.prisma.operation.count({ where: { organizationId, patientId, status: { not: "ARCHIVED" as any } } }),
    ]);
    return { patient: `${link.patient.firstName} ${link.patient.lastName}`, isArchived: (link as any).isArchived, appointments, consultations, operations };
  }

  async saveContext(organizationId: string, payload: unknown, canEditOrganization: boolean, user: AuthUser) {
    this.authorizeChanges(user, organizationId, payload);
    const data = payload as { organization?: { countryIds?: unknown }; medications?: any[]; rooms?: any[]; patients?: any[]; appointments?: any[]; consultations?: any[]; operations?: any[]; inventory?: any[]; stockMovements?: any[]; documents?: unknown };
    if (data.documents !== undefined && !Array.isArray(data.documents)) throw new BadRequestException("Références de documents invalides.");
    const documents = (data.documents ?? []).map(parseDocument);
    const scopedDoctorId = user.doctorId && !clinicalAdministrator(user) ? user.doctorId : undefined;
    await this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      const medicalScope = await doctorScope(this.prisma, user);
      const validateOwner = async (patientId: string, doctorId: string) => {
        if (!isUUID(patientId ?? "") || !isUUID(doctorId ?? "")) throw new BadRequestException("Patient ou médecin invalide.");
        if (medicalScope && !medicalScope.includes(doctorId)) this.forbidden();
        const [patient, doctor] = await Promise.all([
          tx.patientOrganization.findUnique({ where: { patientId_organizationId: { patientId, organizationId } }, select: { isArchived: true } }),
          tx.doctor.count({ where: { id: doctorId, user: { isActive: true, organizationLinks: { some: { organizationId, active: true } } } } }),
        ]);
        if (!patient || !doctor) this.forbidden();
      };
      const collections = [["rooms", tx.room], ["appointments", tx.appointment], ["consultations", tx.consultation], ["operations", tx.operation], ["inventory", tx.inventoryItem], ["documents", tx.documentReference]] as const;
      for (const [name, model] of collections) {
        const rows = (data as any)[name] as { id: string }[] | undefined;
        if (!rows?.length) continue;
        const outside = await (model as any).count({ where: { id: { in: rows.map(r => r.id) }, organizationId: { not: organizationId } } });
        if (outside) this.forbidden();
      }
      for (const patient of data.patients ?? []) {
        const existing = await tx.patient.findUnique({ where: { id: patient.id }, select: { organizations: { select: { organizationId: true } } } });
        if (existing && !existing.organizations.some(link => link.organizationId === organizationId)) this.forbidden();
        if (existing) await this.assertPatientAccess(user, patient.id);
        if (typeof patient.firstName !== "string" || !patient.firstName.trim() || patient.firstName.length > 80 || typeof patient.lastName !== "string" || !patient.lastName.trim() || patient.lastName.length > 80) throw new BadRequestException("Nom du patient invalide.");
      }
      for (const row of data.appointments ?? []) await validateOwner(row.patientId, row.doctorId);
      for (const row of data.consultations ?? []) {
        await validateOwner(row.patientId, row.doctorId);
        if (row.appointmentId && !await tx.appointment.count({ where: { id: row.appointmentId, organizationId, patientId: row.patientId, doctorId: row.doctorId } })) this.forbidden();
        for (const prescription of row.prescriptions ?? []) {
          requirePermission(user, permissions.PRESCRIPTIONS_WRITE);
          const existing = await tx.prescription.findUnique({ where: { id: prescription.id }, select: { consultationId: true } });
          if (existing && existing.consultationId !== row.id) this.forbidden();
        }
      }
      for (const row of data.operations ?? []) {
        await validateOwner(row.patientId, row.responsibleDoctorId);
        for (const personId of row.teamIds ?? []) {
          const linked = await tx.user.count({ where: { isActive: true, organizationLinks: { some: { organizationId, active: true } }, OR: [{ doctorProfile: { id: personId } }, { nurseProfile: { id: personId } }] } });
          if (!linked) this.forbidden();
        }
      }
      for (const row of [...(data.appointments ?? []), ...(data.operations ?? [])]) {
        if (row.roomId && !await tx.room.count({ where: { id: row.roomId, organizationId, isActive: true } })) this.forbidden();
        if (row.departmentId && !await tx.department.count({ where: { id: row.departmentId, organizationId } })) this.forbidden();
      }
      // Verify the persisted owner before applying any changes from the context.
      if (documents.length) {
        if (!await this.canWriteDocumentsFromDatabase(user, organizationId)) this.forbidden();
        const ids = [...new Set(documents.map(({ consultationId }) => consultationId).filter((id): id is string => Boolean(id)))];
        const allowed = ids.length ? await tx.consultation.count({ where: { id: { in: ids }, organizationId, doctorId: scopedDoctorId } }) : 0;
        if (ids.length && allowed !== ids.length) this.forbidden();
        const consultations = ids.length ? await tx.consultation.findMany({ where: { id: { in: ids }, organizationId }, select: { id: true, patientId: true, doctorId: true } }) : [];
        const consultationById = new Map(consultations.map((row) => [row.id, row]));
        for (const document of documents) {
          const owner = document.consultationId ? consultationById.get(document.consultationId) : undefined;
          const patientId = owner?.patientId ?? document.patientId;
          const doctorId = owner?.doctorId ?? document.doctorId;
          if (!patientId || !doctorId) this.forbidden();
          await validateOwner(patientId, doctorId);
          if (!await tx.parameter.count({ where: { category: "DOCUMENT_TYPE", code: document.type, isActive: true, OR: [{ organizationId }, { organizationId: null }] } })) throw new BadRequestException("Type de document invalide.");
          const previous = await tx.documentReference.findUnique({ where: { id: document.id }, select: { doctorId: true } });
          if (previous && medicalScope && !medicalScope.includes(previous.doctorId)) this.forbidden();
          const fields = { consultationId: document.consultationId ?? null, patientId, doctorId, title: encryptField(document.title)!, type: document.type, isPrivate: document.isPrivate ?? true };
          await tx.documentReference.upsert({ where: { id: document.id }, update: fields, create: { id: document.id, organizationId, ...fields } });
        }
      }
      if (data.appointments?.length || data.operations?.length) await lockSchedule(tx);
      if (data.organization?.countryIds !== undefined) {
        if (!canEditOrganization) this.forbidden();
        await replaceOrganizationCountries(tx, organizationId, data.organization.countryIds);
      }
      const defaultCountry = await (tx as any).organizationCountry.findFirst({ where: { organizationId }, orderBy: { createdAt: "asc" }, select: { countryId: true } });
      const defaultCountryId = defaultCountry?.countryId ?? "10000000-0000-4000-8000-000000000001";
      const patientDoctorActiveStatus = await tx.parameter.findFirst({ where: { category: "PATIENT_DOCTOR_STATUS", code: "ACTIVE", isActive: true, organizationId: null }, select: { id: true } });
      const linkPatientDoctor = async (patientId: string, doctorId: string) => {
        if (!patientDoctorActiveStatus || !doctorId) return;
        await tx.patientDoctor.upsert({ where: { patientId_organizationId_doctorId: { patientId, organizationId, doctorId } }, update: { statusParameterId: patientDoctorActiveStatus.id }, create: { patientId, organizationId, doctorId, statusParameterId: patientDoctorActiveStatus.id } });
      };
      for (const medication of data.medications ?? []) {
        const name = String(medication.name ?? "").trim();
        if (!name) continue;
        const existing = await tx.medication.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
        if (existing) {
          if (medication.countryId && (existing as any).countryId !== medication.countryId) await (tx.medication as any).update({ where: { id: existing.id }, data: { countryId: medication.countryId } });
          continue;
        }
        await (tx.medication as any).create({ data: { id: medication.id, name, form: medication.form || null, strength: medication.strength || null, countryId: medication.countryId || defaultCountryId } });
      }
      for (const room of data.rooms ?? []) {
        const code = room.code || `ROOM-${String(room.id).replace(/-/g, "").slice(0, 8).toUpperCase()}`;
        await tx.room.upsert({ where: { id: room.id }, update: { code, name: room.name, type: room.type || (room.isOperatingRoom ? "OPERATION" : "CONSULTATION"), isOperatingRoom: Boolean(room.isOperatingRoom), isActive: room.isActive !== false }, create: { id: room.id, organizationId, code, name: room.name, type: room.type || (room.isOperatingRoom ? "OPERATION" : "CONSULTATION"), isOperatingRoom: Boolean(room.isOperatingRoom), isActive: room.isActive !== false } });
      }
      for (const patient of data.patients ?? []) {
        const requestedBloodGroup = String(patient.bloodGroup ?? "").trim();
        const bloodGroupParameter = requestedBloodGroup ? await tx.parameter.findFirst({ where: { category: "BLOOD_GROUP", isActive: true, organizationId: null, OR: [{ code: requestedBloodGroup }, { label: requestedBloodGroup }] }, select: { label: true } }) : null;
        if (requestedBloodGroup && !bloodGroupParameter) throw new BadRequestException("Groupe sanguin invalide. Sélectionnez une valeur du référentiel.");
        const bloodGroup = bloodGroupParameter?.label ?? "";
        const saved = await tx.patient.upsert({ where: { id: patient.id }, update: { firstName: patient.firstName, lastName: patient.lastName, cin: encryptField(patient.cin || null), cinHash: hashField(patient.cin), passportCode: encryptField(patient.passportCode || null), passportCodeHash: hashField(patient.passportCode), phone: patient.phone || null, dateOfBirth: patient.dateOfBirth ? new Date(patient.dateOfBirth) : null, bloodGroup: encryptField(bloodGroup || null), allergies: encryptField(patient.allergies || null) }, create: { id: patient.id, firstName: patient.firstName, lastName: patient.lastName, cin: encryptField(patient.cin || null), cinHash: hashField(patient.cin), passportCode: encryptField(patient.passportCode || null), passportCodeHash: hashField(patient.passportCode), phone: patient.phone || null, dateOfBirth: patient.dateOfBirth ? new Date(patient.dateOfBirth) : null, bloodGroup: encryptField(bloodGroup || null), allergies: encryptField(patient.allergies || null) } });
        await tx.patientOrganization.upsert({ where: { patientId_organizationId: { patientId: saved.id, organizationId } }, update: { cinHash: hashField(patient.cin), passportCodeHash: hashField(patient.passportCode) }, create: { patientId: saved.id, organizationId, cinHash: hashField(patient.cin), passportCodeHash: hashField(patient.passportCode) } });
      }
      for (const appointment of data.appointments ?? []) {
        const startsAt = clinicDateTime(appointment.date, appointment.startTime);
        const endsAt = clinicDateTime(appointment.date, appointment.endTime);
        // A new appointment is an explicit return to care. Reactivate only this
        // organization link. Historical archive snapshots remain available.
        await tx.patientOrganization.updateMany({
          where: { patientId: appointment.patientId, organizationId, isArchived: true },
          data: { isArchived: false },
        });
        if (activeAppointments.includes(appointment.status)) {
          await assertPortalAppointmentAvailable(tx, { doctorIds: [appointment.doctorId], patientId: appointment.patientId, startsAt, endsAt, excludeAppointmentId: appointment.id });
        }
        const medicalRecord = await tx.medicalRecord.upsert({ where: { organizationId_patientId_doctorId: { organizationId, patientId: appointment.patientId, doctorId: appointment.doctorId } }, update: {}, create: { organizationId, patientId: appointment.patientId, doctorId: appointment.doctorId } });
        await linkPatientDoctor(appointment.patientId, appointment.doctorId);
        const appointmentCode = appointment.type || "CONSULTATION";
        const typeParameter = await tx.parameter.findFirst({ where: { category: "APPOINTMENT_TYPE", code: appointmentCode, isActive: true, OR: [{ organizationId }, { organizationId: null }] }, orderBy: { organizationId: "desc" } });
        if (!typeParameter) throw new NotFoundException(`Type de rendez-vous introuvable: ${appointmentCode}`);
        const fields = { patientId: appointment.patientId, doctorId: appointment.doctorId, medicalRecordId: medicalRecord.id, roomId: appointment.roomId || null, startsAt, endsAt, status: appointment.status, type: appointmentCode, typeParameterId: typeParameter.id, reason: appointment.reason || null };
        await tx.appointment.upsert({ where: { id: appointment.id, organizationId }, update: fields, create: { id: appointment.id, organizationId, ...fields } });
      }
      for (const consultation of data.consultations ?? []) {
        const medicalRecord = await tx.medicalRecord.upsert({ where: { organizationId_patientId_doctorId: { organizationId, patientId: consultation.patientId, doctorId: consultation.doctorId } }, update: {}, create: { organizationId, patientId: consultation.patientId, doctorId: consultation.doctorId } });
        await linkPatientDoctor(consultation.patientId, consultation.doctorId);
        await tx.consultation.upsert({ where: { id: consultation.id, organizationId, doctorId: scopedDoctorId }, update: { patientId: consultation.patientId, doctorId: consultation.doctorId, medicalRecordId: medicalRecord.id, appointmentId: consultation.appointmentId || null, notes: encryptField(consultation.notes || null), diagnosis: encryptField(consultation.diagnosis || null), validatedAt: consultation.validatedAt ? new Date(consultation.validatedAt) : null, status: consultation.validatedAt ? "VALIDATED" : "DRAFT" }, create: { id: consultation.id, organizationId, patientId: consultation.patientId, doctorId: consultation.doctorId, medicalRecordId: medicalRecord.id, appointmentId: consultation.appointmentId || null, notes: encryptField(consultation.notes || null), diagnosis: encryptField(consultation.diagnosis || null), validatedAt: consultation.validatedAt ? new Date(consultation.validatedAt) : null, status: consultation.validatedAt ? "VALIDATED" : "DRAFT" } });
        for (const prescription of consultation.prescriptions ?? []) {
          await (tx.prescription as any).upsert({ where: { id: prescription.id }, update: { consultationId: consultation.id, appointmentId: prescription.appointmentId || null, validatedAt: prescription.validatedAt ? new Date(prescription.validatedAt) : null, note: encryptField(prescription.note || null) }, create: { id: prescription.id, consultationId: consultation.id, appointmentId: prescription.appointmentId || null, validatedAt: prescription.validatedAt ? new Date(prescription.validatedAt) : null, note: encryptField(prescription.note || null) } });
          await tx.prescriptionItem.deleteMany({ where: { prescriptionId: prescription.id } });
          for (const item of prescription.items ?? []) {
            let medicationId = item.medicationId && item.medicationId !== "__new__" ? item.medicationId : null;
            if (!medicationId && item.medicationName) {
              const existingMedication = await tx.medication.findFirst({ where: { name: item.medicationName.trim() } });
              medicationId = existingMedication?.id ?? (await (tx.medication as any).create({ data: { name: item.medicationName.trim(), countryId: item.countryId || defaultCountryId } })).id;
            }
            await (tx.prescriptionItem as any).create({ data: { prescriptionId: prescription.id, medicationId, freeText: medicationId ? null : encryptField(item.medicationName || null), dosage: encryptField(item.dosage || null), frequency: encryptField(item.frequency || null), duration: encryptField(item.duration || null), instructions: encryptField(item.instructions || null), quantity: item.quantity ? Number(item.quantity) : null } });
          }
        }
      }
      for (const operation of data.operations ?? []) {
        const teamIds: string[] = Array.from(new Set<string>((operation.teamIds ?? []).filter((value: unknown): value is string => typeof value === "string" && Boolean(value))));
        const scheduledStart = clinicDateTime(operation.date, operation.startTime);
        const scheduledEnd = clinicDateTime(operation.date, operation.endTime);
        if (activeOperations.includes(operation.status)) {
          await assertPortalAppointmentAvailable(tx, { doctorIds: [operation.responsibleDoctorId, ...teamIds], patientId: operation.patientId, startsAt: scheduledStart, endsAt: scheduledEnd, excludeAppointmentId: operation.appointmentId || undefined });
        }
        const fields = { appointmentId: operation.appointmentId || null, patientId: operation.patientId, responsibleDoctorId: operation.responsibleDoctorId, departmentId: operation.departmentId || null, roomId: operation.roomId || null, title: encryptField(operation.title) ?? "", indication: encryptField(operation.indication || null), scheduledStart, scheduledEnd, status: operation.status, report: encryptField(operation.report || null) };
        await tx.operation.upsert({ where: { id: operation.id, organizationId }, update: fields, create: { id: operation.id, organizationId, ...fields } });
        await linkPatientDoctor(operation.patientId, operation.responsibleDoctorId);
        await tx.operationTeam.deleteMany({ where: { operationId: operation.id } });
        for (const personId of teamIds) {
          const doctor = await tx.doctor.findUnique({ where: { id: personId }, select: { id: true } });
          if (doctor) {
            await tx.operationTeam.create({ data: { operationId: operation.id, doctorId: doctor.id, role: "ASSISTANT" } });
            await linkPatientDoctor(operation.patientId, doctor.id);
            continue;
          }
          const nurse = await tx.nurse.findUnique({ where: { id: personId }, select: { id: true } });
          if (nurse) await tx.operationTeam.create({ data: { operationId: operation.id, nurseId: nurse.id, role: "ASSISTANT" } });
        }
      }
      for (const item of data.inventory ?? []) {
        const savedItem = await tx.inventoryItem.upsert({ where: { organizationId_name: { organizationId, name: item.name } }, update: { type: item.type, unit: item.unit }, create: { id: item.id, organizationId, name: item.name, type: item.type, unit: item.unit } });
        const itemMovements = (data.stockMovements ?? []).filter((movement: any) => movement.itemId === item.id);
        if (itemMovements.length) {
          const quantity = itemMovements.reduce((total: number, movement: any) => total + Number(movement.deltaInThousandths || 0), 0) / 1000;
          const existingLot = await tx.stockLot.findFirst({ where: { inventoryItemId: savedItem.id } });
          if (existingLot) await tx.stockLot.update({ where: { id: existingLot.id }, data: { quantity } });
          else await tx.stockLot.create({ data: { inventoryItemId: savedItem.id, quantity } });
        }
      }
    });
    return { saved: true };
  }
}
