import { BadRequestException, ConflictException } from "@nestjs/common";
import type { AppointmentStatus, OperationStatus, Prisma } from "@prisma/client";

export const activeAppointments: AppointmentStatus[] = ["PLANNED", "CONFIRMED", "ARRIVED", "IN_CONSULTATION"];
export const activeOperations: OperationStatus[] = ["PLANNED", "CONFIRMED", "PREPARATION", "IN_PROGRESS"];
export const slotMinutes = 30;
const scheduleDays = 30;
const clinicClock = new Intl.DateTimeFormat("fr-MA", {
  timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

// L’agenda stocke les heures civiles de la clinique dans les colonnes TIMESTAMP.
export function clinicDateTime(day: string, time: string) {
  return new Date(`${day}T${time}:00Z`);
}

export function slotFields(startsAt: Date, endsAt: Date) {
  const start = startsAt.toISOString();
  return { date: start.slice(0, 10), startTime: start.slice(11, 16), endTime: endsAt.toISOString().slice(11, 16) };
}

export function clinicWindow(now = new Date()) {
  const { year, month, day, hour, minute, second } = Object.fromEntries(clinicClock.formatToParts(now).map(({ type, value }) => [type, value]));
  const today = `${year}-${month}-${day}`;
  const limit = clinicDateTime(today, "00:00");
  limit.setUTCDate(limit.getUTCDate() + scheduleDays);
  return { today, limit, now: new Date(`${today}T${hour}:${minute}:${second}Z`) };
}

export function appointmentSlot(date: string, startTime: string) {
  const startsAt = clinicDateTime(date, startTime);
  if (!Number.isFinite(startsAt.getTime()) || startsAt.toISOString().slice(0, 16) !== `${date}T${startTime}`) {
    throw new BadRequestException("Sélectionnez une date et une heure valides.");
  }
  const { limit, now } = clinicWindow();
  const hour = startsAt.getUTCHours();
  const minute = startsAt.getUTCMinutes();
  if (startsAt <= now || startsAt >= limit || [0, 6].includes(startsAt.getUTCDay()) || hour < 8 || hour >= 18 || minute % slotMinutes !== 0) {
    throw new ConflictException("Ce créneau est passé ou hors des horaires de réservation.");
  }
  return { startsAt, endsAt: new Date(startsAt.getTime() + slotMinutes * 60_000) };
}

export async function lockSchedule(tx: Prisma.TransactionClient) {
  // Les médecins peuvent travailler dans plusieurs établissements.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(681245, 1)`;
}

export async function assertPortalAppointmentAvailable(tx: Prisma.TransactionClient, slot: {
  doctorIds: string[]; patientId?: string; startsAt: Date; endsAt: Date; excludeAppointmentId?: string;
}) {
  const collision = await tx.appointment.findFirst({
    where: {
      id: { not: slot.excludeAppointmentId },
      status: { in: activeAppointments },
      startsAt: { lt: slot.endsAt },
      endsAt: { gt: slot.startsAt },
      request: { isNot: null },
      OR: [{ doctorId: { in: slot.doctorIds } }, ...(slot.patientId ? [{ patientId: slot.patientId }] : [])],
    },
    select: { id: true },
  });
  if (collision) throw new ConflictException("Ce créneau chevauche un rendez-vous confirmé depuis l’espace patient.");
}
