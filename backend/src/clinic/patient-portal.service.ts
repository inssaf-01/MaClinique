import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AuthUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { decryptField } from "../security/field-encryption";
import { activeAppointments, activeOperations, appointmentSlot, clinicDateTime, clinicWindow, lockSchedule, slotFields, slotMinutes } from "./schedule";

type Slot = { startsAt: Date; endsAt: Date };
type SlotInput = { date: string; startTime: string };
type Decision = "ACCEPT" | "DECLINE" | "PROPOSE";

const doctorDetails = { user: { select: { displayName: true } } } satisfies Prisma.DoctorInclude;
const requestDetails = {
  doctor: { include: doctorDetails },
  patientLink: { select: { patient: { select: { firstName: true, lastName: true } } } },
} satisfies Prisma.AppointmentRequestInclude;

function displayDoctor(doctor: Prisma.DoctorGetPayload<{ include: typeof doctorDetails }>) {
  return { id: doctor.id, name: doctor.user.displayName, specialty: doctor.specialty };
}

function displayRequest(request: Prisma.AppointmentRequestGetPayload<{ include: typeof requestDetails }>) {
  return {
    id: request.id,
    appointmentId: request.appointmentId,
    status: request.status,
    updatedAt: request.updatedAt.toISOString(),
    reason: request.reason,
    doctor: displayDoctor(request.doctor),
    patientName: `${request.patientLink.patient.firstName} ${request.patientLink.patient.lastName}`,
    requested: slotFields(request.requestedStart, request.requestedEnd),
    proposed: request.proposedStart && request.proposedEnd ? slotFields(request.proposedStart, request.proposedEnd) : null,
  };
}

@Injectable()
export class PatientPortalService {
  constructor(private readonly prisma: PrismaService) {}

  async appointments(user: AuthUser) {
    const { organizationId, patientId } = await this.patientLink(this.prisma, user);
    const [appointments, requests] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { organizationId, patientId, status: { not: "ARCHIVED" } },
        include: { doctor: { include: doctorDetails } },
        orderBy: { startsAt: "desc" },
      }),
      this.prisma.appointmentRequest.findMany({ where: { organizationId, patientId }, include: requestDetails, orderBy: { createdAt: "desc" } }),
    ]);
    return {
      appointments: appointments.map((entry) => ({
        id: entry.id, ...slotFields(entry.startsAt, entry.endsAt), status: entry.status, type: entry.type, reason: entry.reason,
        doctor: displayDoctor(entry.doctor),
      })),
      requests: requests.map(displayRequest),
    };
  }

  async prescriptions(user: AuthUser) {
    const { organizationId, patientId } = await this.patientLink(this.prisma, user);
    const prescriptions = await this.prisma.prescription.findMany({
      where: { validatedAt: { not: null }, consultation: { organizationId, patientId, status: { not: "ARCHIVED" } } },
      include: {
        items: { include: { medication: { select: { name: true, strength: true } } }, orderBy: { id: "asc" } },
        consultation: { select: { doctor: { include: doctorDetails } } },
        appointment: { select: { startsAt: true, organizationId: true, patientId: true } },
      },
      orderBy: { validatedAt: "desc" },
    });
    return prescriptions.map(({ id, validatedAt, note, items, consultation, appointment }) => ({
      id, validatedAt, note: decryptField(note) ?? "", doctor: displayDoctor(consultation.doctor),
      appointmentDate: appointment?.organizationId === organizationId && appointment.patientId === patientId
        ? appointment.startsAt.toISOString().slice(0, 10) : null,
      items: items.map(({ id, medication, freeText, dosage, frequency, duration, instructions, quantity }) => ({
        id, medicationName: medication?.name ?? decryptField(freeText), strength: medication?.strength, dosage: decryptField(dosage), frequency: decryptField(frequency), duration: decryptField(duration), instructions: decryptField(instructions),
        quantity: quantity?.toNumber() ?? null,
      })),
    }));
  }

  async doctors(user: AuthUser) {
    await this.patientLink(this.prisma, user);
    const doctors = await this.prisma.doctor.findMany({
      where: { ...this.activeDoctor(user.organizationId), specialty: { not: null } },
      include: doctorDetails, orderBy: [{ specialty: "asc" }, { user: { displayName: "asc" } }],
    });
    return doctors.filter((doctor) => doctor.specialty?.trim()).map(displayDoctor);
  }

  async patientSlots(user: AuthUser, doctorId: string) {
    const { patientId } = await this.patientLink(this.prisma, user);
    await this.requireDoctor(this.prisma, user.organizationId, doctorId, true);
    return this.availableSlots(doctorId, patientId);
  }

  async doctorInbox(user: AuthUser) {
    if (!user.organizationId || !user.doctorId || !user.roles.includes("DOCTOR")) {
      throw new ForbiddenException("Accès réservé au médecin actif de cet établissement.");
    }
    const activeDoctor = await this.prisma.doctor.findFirst({
      where: { id: user.doctorId, ...this.activeDoctor(user.organizationId) },
      select: { id: true },
    });
    if (!activeDoctor) throw new ForbiddenException("Accès réservé au médecin actif de cet établissement.");
    const doctorId = this.doctorId(user);
    const requests = await this.prisma.appointmentRequest.findMany({
      where: { organizationId: user.organizationId, doctorId, patientLink: { isArchived: false } },
      include: requestDetails, orderBy: { createdAt: "desc" },
    });
    return requests.map(displayRequest);
  }

  async doctorSlots(user: AuthUser, requestId: string) {
    const request = await this.doctorRequest(this.prisma, user, requestId);
    return this.availableSlots(request.doctorId, request.patientId);
  }

  async createRequest(user: AuthUser, input: SlotInput & { doctorId: string; reason?: string }) {
    return this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      const { patientId, organizationId } = await this.patientLink(tx, user, true);
      await this.requireDoctor(tx, organizationId, input.doctorId, true);
      const slot = appointmentSlot(input.date, input.startTime);
      const doctorId = input.doctorId;
      await this.assertAvailable(tx, doctorId, patientId, slot);
      const existing = await tx.appointmentRequest.findFirst({
        where: { organizationId, doctorId, patientId, requestedStart: slot.startsAt, status: { in: ["PENDING", "PROPOSED"] } },
        select: { id: true },
      });
      if (existing) throw new ConflictException("Vous avez déjà une demande en cours pour ce créneau.");
      const saved = await tx.appointmentRequest.create({
        data: { organizationId, patientId, doctorId, requestedStart: slot.startsAt, requestedEnd: slot.endsAt, reason: input.reason?.trim() || null },
        include: requestDetails,
      });
      return displayRequest(saved);
    });
  }

  async doctorDecision(user: AuthUser, id: string, action: Decision, version: string, proposal?: SlotInput) {
    return this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      const request = await this.doctorRequest(tx, user, id);
      this.assertVersion(request, version);
      if (action === "DECLINE") return this.updateRequest(tx, id, { status: "DECLINED_BY_DOCTOR" });
      if (action === "ACCEPT") {
        if (request.status !== "PENDING") throw new ConflictException("Le patient doit répondre au créneau proposé.");
        return this.confirm(tx, request, request.requestedStart);
      }
      if (!proposal) throw new BadRequestException("Sélectionnez le créneau à proposer.");
      const slot = appointmentSlot(proposal.date, proposal.startTime);
      if (slot.startsAt.getTime() === request.requestedStart.getTime() || slot.startsAt.getTime() === request.proposedStart?.getTime()) {
        throw new ConflictException("Sélectionnez un autre créneau pour la proposition.");
      }
      await this.assertAvailable(tx, request.doctorId, request.patientId, slot);
      return this.updateRequest(tx, id, { status: "PROPOSED", proposedStart: slot.startsAt, proposedEnd: slot.endsAt });
    });
  }

  async patientDecision(user: AuthUser, id: string, action: "ACCEPT" | "DECLINE", version: string) {
    return this.prisma.$transaction(async (tx) => {
      await lockSchedule(tx);
      const { organizationId, patientId } = await this.patientLink(tx, user);
      const request = await tx.appointmentRequest.findFirst({ where: { id, organizationId, patientId } });
      if (!request) throw new NotFoundException("Demande introuvable.");
      this.assertVersion(request, version);
      if (request.status !== "PROPOSED" || !request.proposedStart) throw new ConflictException("Aucune proposition en attente pour cette demande.");
      if (action === "DECLINE") return this.updateRequest(tx, id, { status: "DECLINED_BY_PATIENT" });
      await this.requireDoctor(tx, organizationId, request.doctorId);
      return this.confirm(tx, request, request.proposedStart);
    });
  }

  private async patientLink(db: Prisma.TransactionClient, user: AuthUser, reactivate = false) {
    if (!user.organizationId || !user.roles.includes("PATIENT")) throw new ForbiddenException("Accès réservé aux patients.");
    const link = await db.patientOrganization.findFirst({
      where: { organizationId: user.organizationId, portalUserId: user.userId, ...(reactivate ? {} : { isArchived: false }) } as any,
      select: { patientId: true, organizationId: true },
    });
    if (!link) throw new ForbiddenException("Votre compte doit être rattaché à une fiche patient active. Contactez votre établissement.");
    if (reactivate) await db.patientOrganization.update({ where: { patientId_organizationId: link }, data: { isArchived: false } });
    return link;
  }

  private activeDoctor(organizationId: string): Prisma.DoctorWhereInput {
    return { user: { organizationLinks: { some: { organizationId, role: "DOCTOR", active: true } } } };
  }

  private async requireDoctor(db: Prisma.TransactionClient, organizationId: string, id: string, specialtyRequired = false) {
    const doctor = await db.doctor.findFirst({ where: { id, ...this.activeDoctor(organizationId) }, select: { specialty: true } });
    if (!doctor || (specialtyRequired && !doctor.specialty?.trim())) throw new NotFoundException("Médecin indisponible dans cet établissement.");
  }

  private doctorId(user: AuthUser) {
    if (!user.organizationId || !user.doctorId || !user.roles.includes("DOCTOR")) throw new ForbiddenException("Accès réservé au médecin destinataire.");
    return user.doctorId;
  }

  private async doctorRequest(db: Prisma.TransactionClient, user: AuthUser, id: string) {
    const request = await db.appointmentRequest.findFirst({
      where: { id, organizationId: user.organizationId, doctorId: this.doctorId(user), patientLink: { isArchived: false } },
    });
    if (!request) throw new NotFoundException("Demande introuvable.");
    if (request.status !== "PENDING" && request.status !== "PROPOSED") throw new ConflictException("Cette demande a déjà été traitée.");
    return request;
  }

  private assertVersion(request: { updatedAt: Date }, version: string) {
    if (request.updatedAt.toISOString() !== version) throw new ConflictException("Cette demande a changé. Consultez son état actuel.");
  }

  private async updateRequest(tx: Prisma.TransactionClient, id: string, data: Prisma.AppointmentRequestUncheckedUpdateInput) {
    return displayRequest(await tx.appointmentRequest.update({ where: { id }, data, include: requestDetails }));
  }

  private async confirm(tx: Prisma.TransactionClient, request: { id: string; patientId: string; doctorId: string; organizationId: string; reason: string | null }, start: Date) {
    const { id, patientId, doctorId, organizationId, reason } = request;
    const timestamp = start.toISOString();
    const slot = appointmentSlot(timestamp.slice(0, 10), timestamp.slice(11, 16));
    await this.assertAvailable(tx, doctorId, patientId, slot);
    const identity = { organizationId, patientId, doctorId };
    const record = await tx.medicalRecord.upsert({
      where: { organizationId_patientId_doctorId: identity }, update: {}, create: identity,
    });
    await tx.patientOrganization.updateMany({ where: { patientId, organizationId, isArchived: true }, data: { isArchived: false } });
    const appointment = await tx.appointment.create({
      data: { ...identity, ...slot, reason, medicalRecordId: record.id, status: "CONFIRMED" },
      select: { id: true },
    });
    return this.updateRequest(tx, id, { status: "ACCEPTED", appointmentId: appointment.id });
  }

  private async busySlots(db: Prisma.TransactionClient, doctorId: string, patientId: string, { startsAt, endsAt }: Slot) {
    const [appointments, operations] = await Promise.all([
      db.appointment.findMany({
        where: { OR: [{ doctorId }, { patientId }], status: { in: activeAppointments }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
        select: { startsAt: true, endsAt: true },
      }),
      db.operation.findMany({
        where: {
          OR: [{ responsibleDoctorId: doctorId }, { patientId }, { team: { some: { doctorId } } }],
          status: { in: activeOperations }, scheduledStart: { lt: endsAt }, scheduledEnd: { gt: startsAt },
        },
        select: { scheduledStart: true, scheduledEnd: true },
      }),
    ]);
    return [...appointments, ...operations.map(({ scheduledStart: startsAt, scheduledEnd: endsAt }) => ({ startsAt, endsAt }))];
  }

  private async assertAvailable(tx: Prisma.TransactionClient, doctorId: string, patientId: string, slot: Slot) {
    if ((await this.busySlots(tx, doctorId, patientId, slot)).length) throw new ConflictException("Ce créneau n’est plus disponible. Choisissez un autre horaire.");
  }

  private async availableSlots(doctorId: string, patientId: string) {
    const { today, now, limit } = clinicWindow();
    const busy = await this.busySlots(this.prisma, doctorId, patientId, { startsAt: now, endsAt: limit });
    const slots: ReturnType<typeof slotFields>[] = [];
    for (const day = clinicDateTime(today, "00:00"); day < limit; day.setUTCDate(day.getUTCDate() + 1)) {
      if ([0, 6].includes(day.getUTCDay())) continue;
      for (let minute = 8 * 60; minute < 18 * 60; minute += slotMinutes) {
        const startsAt = new Date(day.getTime() + minute * 60_000);
        const endsAt = new Date(startsAt.getTime() + slotMinutes * 60_000);
        if (startsAt <= now || busy.some((slot) => startsAt < slot.endsAt && slot.startsAt < endsAt)) continue;
        slots.push(slotFields(startsAt, endsAt));
      }
    }
    return slots;
  }
}
