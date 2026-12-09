import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { AuthUser } from "../auth/auth.types";

@Injectable()
export class ClinicService {
  constructor(private readonly prisma: PrismaService) {}

  async getContext(organizationId: string, user?: AuthUser) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        departments: { orderBy: { name: "asc" } },
        rooms: { orderBy: { name: "asc" } },
        members: { where: { active: true }, include: { user: true, }, },
        patientLinks: { include: { patient: true } },
        appointments: { orderBy: { startsAt: "asc" } },
        consultations: { orderBy: { createdAt: "desc" } },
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

    return {
      organization: { id: organization.id, name: organization.name, city: "", type: organization.type },
      doctors: doctorUsers.map((doctor) => ({ id: doctor.id, name: doctor.user.displayName })),
      nurses: nurseUsers.map((nurse) => ({ id: nurse.id, name: nurse.user.displayName })),
      departments: organization.departments.map((department) => ({ id: department.id, name: department.name })),
      rooms: organization.rooms.map((room) => ({ id: room.id, code: room.code || `ROOM-${room.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`, name: room.name, type: room.type, isOperatingRoom: room.isOperatingRoom, isActive: room.isActive })),
      patients: organization.patientLinks.map(({ patient }) => ({ id: patient.id, firstName: patient.firstName, lastName: patient.lastName, dateOfBirth: patient.dateOfBirth?.toISOString().slice(0, 10) ?? "", phone: patient.phone ?? "", cin: patient.cin ?? "", passportCode: patient.passportCode ?? "" })),
      appointments: organization.appointments.filter((entry) => !user?.doctorId || entry.doctorId === user.doctorId).map((appointment) => ({ ...this.slot(appointment.startsAt, appointment.endsAt), id: appointment.id, patientId: appointment.patientId, doctorId: appointment.doctorId, reason: appointment.reason ?? "", status: appointment.status, type: appointment.type, roomId: appointment.roomId ?? "" })),
      consultations: organization.consultations.filter((entry) => !user?.doctorId || entry.doctorId === user.doctorId).map((consultation) => ({ id: consultation.id, patientId: consultation.patientId, doctorId: consultation.doctorId, appointmentId: consultation.appointmentId ?? "", notes: consultation.notes ?? "", diagnosis: consultation.diagnosis ?? "", createdAt: consultation.createdAt.toISOString(), validatedAt: consultation.validatedAt?.toISOString() ?? null })),
      operations: organization.operations.filter((entry) => !user?.doctorId || entry.responsibleDoctorId === user.doctorId).map((operation) => ({ ...this.slot(operation.scheduledStart, operation.scheduledEnd), id: operation.id, patientId: operation.patientId, responsibleDoctorId: operation.responsibleDoctorId, departmentId: operation.departmentId ?? "", teamIds: operation.team.map((entry) => entry.nurseId ?? entry.doctorId ?? ""), title: operation.title, report: operation.report ?? "", status: operation.status, roomId: operation.roomId ?? "" })),
      inventory: organization.inventoryItems.map((item) => ({ id: item.id, name: item.name, type: item.type, unit: item.unit })),
      stockMovements: stockLots.flatMap((lot) => lot.movements.length ? lot.movements.map((movement) => ({ id: movement.id, itemId: lot.inventoryItemId ?? "", deltaInThousandths: Number(movement.quantity) * (movement.type === "OUTBOUND" || movement.type === "RESERVATION" ? -1000 : 1000), reason: movement.reason ?? "", createdAt: movement.createdAt.toISOString() })) : [{ id: `lot-${lot.id}`, itemId: lot.inventoryItemId ?? "", deltaInThousandths: Number(lot.quantity) * 1000, reason: "Stock initial", createdAt: new Date().toISOString() }]),
      documents: [],
    };
  }

  forbidden(): never { throw new ForbiddenException("Accès refusé pour cet établissement."); }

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
        await tx.appointment.upsert({ where: { id: appointment.id }, update: { patientId: appointment.patientId, doctorId: appointment.doctorId, roomId: appointment.roomId || null, startsAt: this.dateTime(appointment.date, appointment.startTime), endsAt: this.dateTime(appointment.date, appointment.endTime), status: appointment.status, type: appointment.type || "CONSULTATION", reason: appointment.reason || null }, create: { id: appointment.id, organizationId, patientId: appointment.patientId, doctorId: appointment.doctorId, roomId: appointment.roomId || null, startsAt: this.dateTime(appointment.date, appointment.startTime), endsAt: this.dateTime(appointment.date, appointment.endTime), status: appointment.status, type: appointment.type || "CONSULTATION", reason: appointment.reason || null } });
      }
      for (const consultation of data.consultations ?? []) {
        await tx.consultation.upsert({ where: { id: consultation.id }, update: { patientId: consultation.patientId, doctorId: consultation.doctorId, appointmentId: consultation.appointmentId || null, notes: consultation.notes || null, diagnosis: consultation.diagnosis || null, validatedAt: consultation.validatedAt ? new Date(consultation.validatedAt) : null, status: consultation.validatedAt ? "VALIDATED" : "DRAFT" }, create: { id: consultation.id, organizationId, patientId: consultation.patientId, doctorId: consultation.doctorId, appointmentId: consultation.appointmentId || null, notes: consultation.notes || null, diagnosis: consultation.diagnosis || null, validatedAt: consultation.validatedAt ? new Date(consultation.validatedAt) : null, status: consultation.validatedAt ? "VALIDATED" : "DRAFT" } });
      }
      for (const operation of data.operations ?? []) {
        await tx.operation.upsert({ where: { id: operation.id }, update: { patientId: operation.patientId, responsibleDoctorId: operation.responsibleDoctorId, departmentId: operation.departmentId || null, roomId: operation.roomId || null, title: operation.title, scheduledStart: this.dateTime(operation.date, operation.startTime), scheduledEnd: this.dateTime(operation.date, operation.endTime), status: operation.status, report: operation.report || null }, create: { id: operation.id, organizationId, patientId: operation.patientId, responsibleDoctorId: operation.responsibleDoctorId, departmentId: operation.departmentId || null, roomId: operation.roomId || null, title: operation.title, scheduledStart: this.dateTime(operation.date, operation.startTime), scheduledEnd: this.dateTime(operation.date, operation.endTime), status: operation.status, report: operation.report || null } });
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
