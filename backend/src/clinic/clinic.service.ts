import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";

@Injectable()
export class ClinicService {
  constructor(private readonly prisma: PrismaService) {}

  async getContext(organizationId: string, user?: AuthUser) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true, name: true, type: true,
        departments: { orderBy: { name: "asc" } },
        rooms: { orderBy: { name: "asc" } },
        members: { where: { active: true }, include: { user: true, }, },
        patientLinks: { include: { patient: true } },
        medicalRecords: true,
        appointments: { orderBy: { startsAt: "asc" } },
        consultations: { include: { prescriptions: { include: { items: { include: { medication: true } } } } }, orderBy: { createdAt: "desc" } },
        operations: { include: { team: true }, orderBy: { scheduledStart: "asc" } },
        inventoryItems: { orderBy: { name: "asc" } },
      },
    });

    if (!organization) throw new NotFoundException("Établissement introuvable.");

    const doctorLinks = organization.members.filter((member) => member.role === "DOCTOR");
    const nurseLinks = organization.members.filter((member) => member.role === "NURSE");
    const doctorUsers = await this.prisma.doctor.findMany({ where: { userId: { in: doctorLinks.map((link) => link.userId) } }, include: { user: true } });
    const nurseUsers = await this.prisma.nurse.findMany({ where: { userId: { in: nurseLinks.map((link) => link.userId) } }, include: { user: true } });
    const stockLots = await this.prisma.stockLot.findMany({ where: { inventoryItem: { organizationId } }, include: { movements: true } });

    // Un médecin simple ne voit que son périmètre. Un administrateur
    // d'établissement qui possède aussi le rôle médecin conserve la vue globale.
    const archivedPatientIds = new Set(organization.patientLinks.filter(({ patient }) => patient.isArchived).map(({ patient }) => patient.id));
    const activeRecords = organization.medicalRecords.filter((record) => !archivedPatientIds.has(record.patientId));
    const activeAppointments = organization.appointments.filter((entry) => !archivedPatientIds.has(entry.patientId));
    const activeConsultations = organization.consultations.filter((entry) => !archivedPatientIds.has(entry.patientId));
    const activeOperations = organization.operations.filter((entry) => !archivedPatientIds.has(entry.patientId));
    const scopedDoctorId = user?.doctorId && !user.isPlatformAdmin && !user.roles.includes("ADMIN") ? user.doctorId : null;
    const teamOperationIds = scopedDoctorId ? new Set(organization.operations.filter((entry) => entry.team.some((member) => member.doctorId === scopedDoctorId)).map((entry) => entry.id)) : new Set<string>();
    const teamAppointmentIds = scopedDoctorId ? new Set(organization.operations.filter((entry) => teamOperationIds.has(entry.id) && entry.appointmentId).map((entry) => entry.appointmentId as string)) : new Set<string>();
    const doctorPatientIds = scopedDoctorId ? new Set([
      ...organization.medicalRecords.filter((record) => record.doctorId === scopedDoctorId).map((record) => record.patientId),
      ...organization.appointments.filter((entry) => entry.doctorId === scopedDoctorId).map((entry) => entry.patientId),
      ...organization.consultations.filter((entry) => entry.doctorId === scopedDoctorId).map((entry) => entry.patientId),
      ...organization.operations.filter((entry) => entry.responsibleDoctorId === scopedDoctorId || teamOperationIds.has(entry.id)).map((entry) => entry.patientId),
    ]) : null;
    const visibleRecords = scopedDoctorId ? activeRecords.filter((record) => record.doctorId === scopedDoctorId) : activeRecords;
    const visibleAppointments = scopedDoctorId ? activeAppointments.filter((entry) => entry.doctorId === scopedDoctorId || teamAppointmentIds.has(entry.id)) : activeAppointments;
    const visibleConsultations = scopedDoctorId ? activeConsultations.filter((entry) => entry.doctorId === scopedDoctorId) : activeConsultations;
    const visibleOperations = scopedDoctorId ? activeOperations.filter((entry) => entry.responsibleDoctorId === scopedDoctorId || teamOperationIds.has(entry.id)) : activeOperations;
    const visiblePatientIds = new Set([...visibleRecords.map((entry) => entry.patientId), ...visibleAppointments.map((entry) => entry.patientId), ...visibleConsultations.map((entry) => entry.patientId), ...visibleOperations.map((entry) => entry.patientId)]);
    const activePatientLinks = organization.patientLinks.filter(({ patient }) => !patient.isArchived);
    const visiblePatientLinks = scopedDoctorId ? activePatientLinks.filter(({ patient }) => visiblePatientIds.has(patient.id)) : activePatientLinks;
    const archivedPatientLinks = organization.patientLinks.filter(({ patient }) => patient.isArchived && (!scopedDoctorId || doctorPatientIds?.has(patient.id)));
    const mapPatient = ({ patient }: { patient: any }) => ({ id: patient.id, firstName: patient.firstName, lastName: patient.lastName, dateOfBirth: patient.dateOfBirth?.toISOString().slice(0, 10) ?? "", phone: patient.phone ?? "", cin: patient.cin ?? "", passportCode: patient.passportCode ?? "", isArchived: Boolean(patient.isArchived) });
    // Un médecin reste limité à ses propres dossiers et opérations, mais doit
    // pouvoir identifier ses collègues pour composer l'équipe opératoire.
    const visibleDoctorUsers = doctorUsers;

    return {
      organization: { id: organization.id, name: organization.name, city: "", type: organization.type },
      doctors: visibleDoctorUsers.map((doctor) => ({ id: doctor.id, name: doctor.user.displayName })),
      nurses: nurseUsers.map((nurse) => ({ id: nurse.id, name: nurse.user.displayName })),
      departments: organization.departments.map((department) => ({ id: department.id, name: department.name })),
      rooms: organization.rooms.map((room) => ({ id: room.id, code: room.code || `ROOM-${room.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`, name: room.name, type: room.type, isOperatingRoom: room.isOperatingRoom, isActive: room.isActive })),
      patients: visiblePatientLinks.map(mapPatient),
      archivedPatients: archivedPatientLinks.map(mapPatient),
      medicalRecords: visibleRecords.map((record) => ({ id: record.id, patientId: record.patientId, doctorId: record.doctorId })),
      appointments: visibleAppointments.map((appointment) => ({ ...this.slot(appointment.startsAt, appointment.endsAt), id: appointment.id, patientId: appointment.patientId, doctorId: appointment.doctorId, medicalRecordId: appointment.medicalRecordId ?? "", reason: appointment.reason ?? "", status: appointment.status, type: appointment.type, roomId: appointment.roomId ?? "" })),
      consultations: visibleConsultations.map((consultation: any) => ({ id: consultation.id, patientId: consultation.patientId, doctorId: consultation.doctorId, appointmentId: consultation.appointmentId ?? "", medicalRecordId: consultation.medicalRecordId ?? "", notes: consultation.notes ?? "", diagnosis: consultation.diagnosis ?? "", createdAt: consultation.createdAt.toISOString(), validatedAt: consultation.validatedAt?.toISOString() ?? null, status: consultation.status, prescriptions: (consultation.prescriptions ?? []).map((prescription: any) => ({ id: prescription.id, consultationId: prescription.consultationId, appointmentId: prescription.appointmentId ?? "", validatedAt: prescription.validatedAt?.toISOString() ?? null, items: (prescription.items ?? []).map((item: any) => ({ id: item.id, medicationId: item.medicationId ?? "", medicationName: item.medication?.name ?? item.freeText ?? "", dosage: item.dosage ?? "", frequency: item.frequency ?? "", duration: item.duration ?? "", instructions: item.instructions ?? "" })) })) })),
      operations: visibleOperations.map((operation) => ({ ...this.slot(operation.scheduledStart, operation.scheduledEnd), id: operation.id, appointmentId: operation.appointmentId ?? "", patientId: operation.patientId, responsibleDoctorId: operation.responsibleDoctorId, departmentId: operation.departmentId ?? "", teamIds: operation.team.map((entry) => entry.nurseId ?? entry.doctorId ?? ""), title: operation.title, report: operation.report ?? "", status: operation.status, roomId: operation.roomId ?? "" })),
      inventory: organization.inventoryItems.map((item) => ({ id: item.id, name: item.name, type: item.type, unit: item.unit })),
      stockMovements: stockLots.flatMap((lot) => lot.movements.length ? lot.movements.map((movement) => ({ id: movement.id, itemId: lot.inventoryItemId ?? "", deltaInThousandths: Number(movement.quantity) * (movement.type === "OUTBOUND" || movement.type === "RESERVATION" ? -1000 : 1000), reason: movement.reason ?? "", createdAt: movement.createdAt.toISOString() })) : [{ id: `lot-${lot.id}`, itemId: lot.inventoryItemId ?? "", deltaInThousandths: Number(lot.quantity) * 1000, reason: "Stock initial", createdAt: new Date().toISOString() }]),
      documents: [],
    };
  }

  forbidden(): never { throw new ForbiddenException("Accès refusé pour cet établissement."); }

  async archivePatient(organizationId: string, patientId: string, archived: boolean) {
    const link = await this.prisma.patientOrganization.findUnique({ where: { patientId_organizationId: { patientId, organizationId } }, select: { patientId: true } });
    if (!link) throw new NotFoundException("Patient introuvable dans cet établissement.");
    await this.prisma.$transaction([
      this.prisma.patient.update({ where: { id: patientId }, data: { isArchived: archived } }),
      this.prisma.appointment.updateMany({ where: { organizationId, patientId }, data: { status: (archived ? "ARCHIVED" : "PLANNED") as any } }),
      this.prisma.consultation.updateMany({ where: { organizationId, patientId }, data: { status: (archived ? "ARCHIVED" : "DRAFT") as any } }),
      this.prisma.operation.updateMany({ where: { organizationId, patientId }, data: { status: (archived ? "ARCHIVED" : "PLANNED") as any } }),
    ]);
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
    return { patient: `${link.patient.firstName} ${link.patient.lastName}`, isArchived: link.patient.isArchived, appointments, consultations, operations };
  }

  async saveContext(organizationId: string, payload: unknown) {
    const data = payload as { rooms?: any[]; patients?: any[]; appointments?: any[]; consultations?: any[]; operations?: any[]; inventory?: any[]; stockMovements?: any[] };
    await this.prisma.$transaction(async (tx) => {
      for (const room of data.rooms ?? []) {
        const code = room.code || `ROOM-${String(room.id).replace(/-/g, "").slice(0, 8).toUpperCase()}`;
        await tx.room.upsert({ where: { id: room.id }, update: { code, name: room.name, type: room.type || (room.isOperatingRoom ? "OPERATION" : "CONSULTATION"), isOperatingRoom: Boolean(room.isOperatingRoom), isActive: room.isActive !== false }, create: { id: room.id, organizationId, code, name: room.name, type: room.type || (room.isOperatingRoom ? "OPERATION" : "CONSULTATION"), isOperatingRoom: Boolean(room.isOperatingRoom), isActive: room.isActive !== false } });
      }
      for (const patient of data.patients ?? []) {
        const saved = await tx.patient.upsert({ where: { id: patient.id }, update: { firstName: patient.firstName, lastName: patient.lastName, cin: patient.cin || null, passportCode: patient.passportCode || null, phone: patient.phone || null, dateOfBirth: patient.dateOfBirth ? new Date(patient.dateOfBirth) : null }, create: { id: patient.id, firstName: patient.firstName, lastName: patient.lastName, cin: patient.cin || null, passportCode: patient.passportCode || null, phone: patient.phone || null, dateOfBirth: patient.dateOfBirth ? new Date(patient.dateOfBirth) : null } });
        await tx.patientOrganization.upsert({ where: { patientId_organizationId: { patientId: saved.id, organizationId } }, update: {}, create: { patientId: saved.id, organizationId } });
      }
      for (const appointment of data.appointments ?? []) {
        const medicalRecord = await tx.medicalRecord.upsert({ where: { organizationId_patientId_doctorId: { organizationId, patientId: appointment.patientId, doctorId: appointment.doctorId } }, update: {}, create: { organizationId, patientId: appointment.patientId, doctorId: appointment.doctorId } });
        await tx.appointment.upsert({ where: { id: appointment.id }, update: { patientId: appointment.patientId, doctorId: appointment.doctorId, medicalRecordId: medicalRecord.id, roomId: appointment.roomId || null, startsAt: this.dateTime(appointment.date, appointment.startTime), endsAt: this.dateTime(appointment.date, appointment.endTime), status: appointment.status, type: appointment.type || "CONSULTATION", reason: appointment.reason || null }, create: { id: appointment.id, organizationId, patientId: appointment.patientId, doctorId: appointment.doctorId, medicalRecordId: medicalRecord.id, roomId: appointment.roomId || null, startsAt: this.dateTime(appointment.date, appointment.startTime), endsAt: this.dateTime(appointment.date, appointment.endTime), status: appointment.status, type: appointment.type || "CONSULTATION", reason: appointment.reason || null } });
      }
      for (const consultation of data.consultations ?? []) {
        const medicalRecord = await tx.medicalRecord.upsert({ where: { organizationId_patientId_doctorId: { organizationId, patientId: consultation.patientId, doctorId: consultation.doctorId } }, update: {}, create: { organizationId, patientId: consultation.patientId, doctorId: consultation.doctorId } });
        await tx.consultation.upsert({ where: { id: consultation.id }, update: { patientId: consultation.patientId, doctorId: consultation.doctorId, medicalRecordId: medicalRecord.id, appointmentId: consultation.appointmentId || null, notes: consultation.notes || null, diagnosis: consultation.diagnosis || null, validatedAt: consultation.validatedAt ? new Date(consultation.validatedAt) : null, status: consultation.validatedAt ? "VALIDATED" : "DRAFT" }, create: { id: consultation.id, organizationId, patientId: consultation.patientId, doctorId: consultation.doctorId, medicalRecordId: medicalRecord.id, appointmentId: consultation.appointmentId || null, notes: consultation.notes || null, diagnosis: consultation.diagnosis || null, validatedAt: consultation.validatedAt ? new Date(consultation.validatedAt) : null, status: consultation.validatedAt ? "VALIDATED" : "DRAFT" } });
        for (const prescription of consultation.prescriptions ?? []) {
          await tx.prescription.upsert({ where: { id: prescription.id }, update: { consultationId: consultation.id, appointmentId: prescription.appointmentId || null, validatedAt: prescription.validatedAt ? new Date(prescription.validatedAt) : null }, create: { id: prescription.id, consultationId: consultation.id, appointmentId: prescription.appointmentId || null, validatedAt: prescription.validatedAt ? new Date(prescription.validatedAt) : null } });
          await tx.prescriptionItem.deleteMany({ where: { prescriptionId: prescription.id } });
          for (const item of prescription.items ?? []) await tx.prescriptionItem.create({ data: { prescriptionId: prescription.id, medicationId: item.medicationId || null, freeText: item.medicationName || null, dosage: item.dosage || null, frequency: item.frequency || null, duration: item.duration || null, instructions: item.instructions || null } });
        }
      }
      for (const operation of data.operations ?? []) {
        await tx.operation.upsert({ where: { id: operation.id }, update: { appointmentId: operation.appointmentId || null, patientId: operation.patientId, responsibleDoctorId: operation.responsibleDoctorId, departmentId: operation.departmentId || null, roomId: operation.roomId || null, title: operation.title, scheduledStart: this.dateTime(operation.date, operation.startTime), scheduledEnd: this.dateTime(operation.date, operation.endTime), status: operation.status, report: operation.report || null }, create: { id: operation.id, organizationId, appointmentId: operation.appointmentId || null, patientId: operation.patientId, responsibleDoctorId: operation.responsibleDoctorId, departmentId: operation.departmentId || null, roomId: operation.roomId || null, title: operation.title, scheduledStart: this.dateTime(operation.date, operation.startTime), scheduledEnd: this.dateTime(operation.date, operation.endTime), status: operation.status, report: operation.report || null } });
        await tx.operationTeam.deleteMany({ where: { operationId: operation.id } });
        const teamIds: string[] = Array.from(new Set<string>((operation.teamIds ?? []).filter((value: unknown): value is string => typeof value === "string" && Boolean(value))));
        for (const personId of teamIds) {
          const doctor = await tx.doctor.findUnique({ where: { id: personId }, select: { id: true } });
          if (doctor) {
            await tx.operationTeam.create({ data: { operationId: operation.id, doctorId: doctor.id, role: "ASSISTANT" } });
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
    return this.getContext(organizationId);
  }

  private slot(startsAt: Date, endsAt: Date) {
    const day = startsAt.toISOString().slice(0, 10);
    return { date: day, startTime: startsAt.toISOString().slice(11, 16), endTime: endsAt.toISOString().slice(11, 16) };
  }

  private dateTime(day: string, time: string) {
    return new Date(`${day}T${time}:00`);
  }
}
