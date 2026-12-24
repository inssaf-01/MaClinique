import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { runtimeMonitor } from "../health/runtime-monitor";
import { PrismaService } from "../prisma/prisma.service";

const INACTIVITY_MONTHS = 6;

@Injectable()
export class PatientArchiveService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    const run = () => {
      void runtimeMonitor.trackArchive(() => this.archiveInactivePatients()).catch(() => {
        Logger.error("Automatic patient archive failed", PatientArchiveService.name);
      });
    };
    run();
    this.timer = setInterval(run, 24 * 60 * 60 * 1000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async archiveInactivePatients(now = new Date()) {
    const cutoff = new Date(now);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - INACTIVITY_MONTHS);
    const links = await this.prisma.patientOrganization.findMany({
      where: { isArchived: false, patient: { isArchived: false } },
      select: { patientId: true, organizationId: true },
    });
    let archived = 0;
    for (const link of links) {
      const [recentAppointments, recentConsultations, recentOperations, recentRecords, historicalAppointments, historicalConsultations, historicalOperations, historicalRecords] = await Promise.all([
        this.prisma.appointment.count({ where: { patientId: link.patientId, organizationId: link.organizationId, startsAt: { gt: cutoff } } }),
        this.prisma.consultation.count({ where: { patientId: link.patientId, organizationId: link.organizationId, createdAt: { gt: cutoff } } }),
        this.prisma.operation.count({ where: { patientId: link.patientId, organizationId: link.organizationId, scheduledStart: { gt: cutoff } } }),
        this.prisma.medicalRecord.count({ where: { patientId: link.patientId, organizationId: link.organizationId, createdAt: { gt: cutoff } } }),
        this.prisma.appointment.count({ where: { patientId: link.patientId, organizationId: link.organizationId } }),
        this.prisma.consultation.count({ where: { patientId: link.patientId, organizationId: link.organizationId } }),
        this.prisma.operation.count({ where: { patientId: link.patientId, organizationId: link.organizationId } }),
        this.prisma.medicalRecord.count({ where: { patientId: link.patientId, organizationId: link.organizationId } }),
      ]);
      if (recentAppointments || recentConsultations || recentOperations || recentRecords || !(historicalAppointments || historicalConsultations || historicalOperations || historicalRecords)) continue;
      const latest = await this.prisma.appointment.findFirst({ where: { patientId: link.patientId, organizationId: link.organizationId, startsAt: { lte: cutoff } }, orderBy: { startsAt: "desc" } });
      await this.archivePatient(link.patientId, link.organizationId, "AUTOMATIC", latest?.startsAt);
      archived++;
    }
    return { archived, cutoff };
  }

  async archivePatient(patientId: string, organizationId: string, reason: "AUTOMATIC" | "INACTIVITY" | "BLACKLIST" | "DECEASED" | "MANUAL", lastAppointmentAt?: Date) {
    return this.prisma.$transaction(async (tx) => {
      const patient = await tx.patient.findUniqueOrThrow({ where: { id: patientId } });
      const [appointments, consultations, operations, records, requests, documents] = await Promise.all([
        tx.appointment.findMany({ where: { patientId, organizationId } }),
        tx.consultation.findMany({ where: { patientId, organizationId }, include: { prescriptions: { include: { items: true } } } }),
        tx.operation.findMany({ where: { patientId, organizationId }, include: { team: true, materials: true, medications: true } }),
        tx.medicalRecord.findMany({ where: { patientId, organizationId } }),
        tx.appointmentRequest.findMany({ where: { patientId, organizationId } }),
        tx.documentReference.findMany({ where: { consultation: { patientId, organizationId } } }),
      ]);
      const archive = await tx.patientArchive.create({ data: { patientId, organizationId, reason: reason as any, lastAppointmentAt, patientSnapshot: patient as any } });
      await tx.appointmentArchive.createMany({ data: appointments.map((row) => ({ archiveId: archive.id, sourceId: row.id, snapshot: row as any })) });
      await tx.consultationArchive.createMany({ data: consultations.map((row) => ({ archiveId: archive.id, sourceId: row.id, snapshot: row as any })) });
      await tx.operationArchive.createMany({ data: operations.map((row) => ({ archiveId: archive.id, sourceId: row.id, snapshot: row as any })) });
      await tx.patientArchiveData.createMany({ data: [
        ...records.map((row) => ({ archiveId: archive.id, entityType: "MEDICAL_RECORD", sourceId: row.id, snapshot: row as any })),
        ...requests.map((row) => ({ archiveId: archive.id, entityType: "APPOINTMENT_REQUEST", sourceId: row.id, snapshot: row as any })),
        ...documents.map((row) => ({ archiveId: archive.id, entityType: "DOCUMENT_REFERENCE", sourceId: row.id, snapshot: row as any })),
        ...consultations.flatMap((row) => row.prescriptions.map((item) => ({ archiveId: archive.id, entityType: "PRESCRIPTION", sourceId: item.id, snapshot: item as any }))),
        ...operations.flatMap((row) => row.team.map((item) => ({ archiveId: archive.id, entityType: "OPERATION_TEAM", sourceId: item.id, snapshot: item as any }))),
        ...operations.flatMap((row) => row.materials.map((item) => ({ archiveId: archive.id, entityType: "OPERATION_MATERIAL", sourceId: item.id, snapshot: item as any }))),
        ...operations.flatMap((row) => row.medications.map((item) => ({ archiveId: archive.id, entityType: "OPERATION_MEDICATION", sourceId: item.id, snapshot: item as any }))),
      ] });
      await tx.appointmentRequest.deleteMany({ where: { patientId, organizationId } });
      await tx.consultation.deleteMany({ where: { patientId, organizationId } });
      await tx.operation.deleteMany({ where: { patientId, organizationId } });
      await tx.appointment.deleteMany({ where: { patientId, organizationId } });
      await tx.medicalRecord.deleteMany({ where: { patientId, organizationId } });
      await tx.patientOrganization.update({ where: { patientId_organizationId: { patientId, organizationId } }, data: { isArchived: true } });
      const archivedStatus = await tx.parameter.findFirst({ where: { category: "PATIENT_DOCTOR_STATUS", code: "ARCHIVED", organizationId: null }, select: { id: true } });
      if (archivedStatus) await tx.patientDoctor.updateMany({ where: { patientId, organizationId }, data: { statusParameterId: archivedStatus.id } });
      return archive;
    });
  }

  async restorePatients(patientIds: string[], organizationId: string, mode: "ALL" | "RECENT" = "ALL") {
    if (mode === "RECENT") return this.restoreRecentPatients(patientIds, organizationId);
    let restored = 0;
    for (const patientId of patientIds) {
      const archives = await this.prisma.patientArchive.findMany({ where: { patientId, organizationId }, include: { appointments: true, consultations: true, operations: true, relatedData: true }, orderBy: { archivedAt: "asc" } });
      if (!archives.length) continue;
      await this.prisma.$transaction(async (tx) => {
        for (const archive of archives) {
          const clean = (value: any, keys: string[] = []) => { const copy = { ...value }; for (const key of keys) delete copy[key]; return copy; };
          // Keep the original foreign keys, including documents' consultation IDs.
          // Older snapshots have no creation timestamp. A restore is not a new insertion.
          for (const row of archive.relatedData.filter((item) => item.entityType === "MEDICAL_RECORD")) await tx.medicalRecord.create({ data: clean(row.snapshot) });
          for (const row of archive.appointments) await tx.appointment.create({ data: { createdAt: null, ...clean(row.snapshot) } });
          for (const row of archive.consultations) await tx.consultation.create({ data: clean(row.snapshot, ["prescriptions"]) });
          for (const row of archive.relatedData.filter((item) => item.entityType === "DOCUMENT_REFERENCE")) await tx.documentReference.create({ data: clean(row.snapshot) });
          for (const row of archive.relatedData.filter((item) => item.entityType === "PRESCRIPTION")) {
            const snapshot: any = row.snapshot;
            await tx.prescription.create({ data: { createdAt: null, ...clean(snapshot, ["items"]) } });
            for (const item of snapshot.items ?? []) await tx.prescriptionItem.create({ data: clean(item, ["id", "medication"]) });
          }
          for (const row of archive.operations) await tx.operation.create({ data: { createdAt: null, ...clean(row.snapshot, ["team", "materials", "medications"]) } });
          for (const row of archive.relatedData) {
            const model = row.entityType === "OPERATION_TEAM" ? tx.operationTeam : row.entityType === "OPERATION_MATERIAL" ? tx.operationMaterial : row.entityType === "OPERATION_MEDICATION" ? tx.operationMedication : null;
            if (model) await (model as any).create({ data: clean(row.snapshot, ["id"]) });
          }
          await tx.patientArchive.delete({ where: { id: archive.id } });
        }
        await tx.patientOrganization.update({ where: { patientId_organizationId: { patientId, organizationId } }, data: { isArchived: false } });
        const activeStatus = await tx.parameter.findFirst({ where: { category: "PATIENT_DOCTOR_STATUS", code: "ACTIVE", organizationId: null }, select: { id: true } });
        if (activeStatus) await tx.patientDoctor.updateMany({ where: { patientId, organizationId }, data: { statusParameterId: activeStatus.id } });
      });
      restored++;
    }
    return { restored };
  }

  async restoreOrganizationPatients(organizationId: string, mode: "ALL" | "RECENT" = "ALL") {
    const archives = await this.prisma.patientArchive.findMany({ where: { organizationId }, select: { patientId: true }, distinct: ["patientId"] });
    return this.restorePatients(archives.map(({ patientId }) => patientId), organizationId, mode);
  }

  private async restoreRecentPatients(patientIds: string[], organizationId: string) {
    const cutoff = new Date();
    cutoff.setUTCMonth(cutoff.getUTCMonth() - INACTIVITY_MONTHS);
    let restored = 0;
    for (const patientId of patientIds) {
      const archives = await this.prisma.patientArchive.findMany({ where: { patientId, organizationId }, include: { appointments: true, consultations: true, operations: true, relatedData: true }, orderBy: { archivedAt: "asc" } });
      for (const archive of archives) {
        const snapshot = (value: unknown) => value as Record<string, any>;
        const clean = (value: any, keys: string[] = []) => { const copy = { ...value }; for (const key of keys) delete copy[key]; return copy; };
        const appointments = archive.appointments.filter(row => new Date(snapshot(row.snapshot).startsAt) >= cutoff);
        const appointmentIds = new Set(appointments.map(row => row.sourceId));
        const consultations = archive.consultations.filter(row => {
          const value = snapshot(row.snapshot);
          return new Date(value.createdAt) >= cutoff || (value.appointmentId && appointmentIds.has(value.appointmentId));
        });
        const consultationIds = new Set(consultations.map(row => row.sourceId));
        const operations = archive.operations.filter(row => {
          const value = snapshot(row.snapshot);
          return new Date(value.scheduledStart) >= cutoff || (value.appointmentId && appointmentIds.has(value.appointmentId));
        });
        const operationIds = new Set(operations.map(row => row.sourceId));
        const related = archive.relatedData.filter(row => {
          const value = snapshot(row.snapshot);
          if (row.entityType === "MEDICAL_RECORD") return appointments.some(item => snapshot(item.snapshot).medicalRecordId === row.sourceId) || consultations.some(item => snapshot(item.snapshot).medicalRecordId === row.sourceId);
          if (row.entityType === "PRESCRIPTION" || row.entityType === "DOCUMENT_REFERENCE") return consultationIds.has(value.consultationId);
          if (row.entityType === "APPOINTMENT_REQUEST") return new Date(value.createdAt) >= cutoff;
          return operationIds.has(value.operationId);
        });
        if (!appointments.length && !consultations.length && !operations.length && !related.length) continue;
        await this.prisma.$transaction(async (tx) => {
          const records = related.filter(row => row.entityType === "MEDICAL_RECORD");
          for (const row of records) await tx.medicalRecord.create({ data: clean(row.snapshot) });
          for (const row of appointments) await tx.appointment.create({ data: clean(row.snapshot) });
          for (const row of consultations) await tx.consultation.create({ data: clean(row.snapshot, ["prescriptions"]) });
          for (const row of operations) await tx.operation.create({ data: clean(row.snapshot, ["team", "materials", "medications"]) });
          for (const row of related.filter(item => ["PRESCRIPTION", "DOCUMENT_REFERENCE", "APPOINTMENT_REQUEST"].includes(item.entityType))) {
            if (row.entityType === "PRESCRIPTION") {
              const value = snapshot(row.snapshot);
              await tx.prescription.create({ data: clean(value, ["items"]) });
              for (const item of value.items ?? []) await tx.prescriptionItem.create({ data: clean(item, ["id", "medication"]) });
            } else {
              const model = row.entityType === "DOCUMENT_REFERENCE" ? tx.documentReference : tx.appointmentRequest;
              await (model as any).create({ data: clean(row.snapshot) });
            }
          }
          for (const row of related.filter(item => ["OPERATION_TEAM", "OPERATION_MATERIAL", "OPERATION_MEDICATION"].includes(item.entityType))) {
            const model = row.entityType === "OPERATION_TEAM" ? tx.operationTeam : row.entityType === "OPERATION_MATERIAL" ? tx.operationMaterial : tx.operationMedication;
            await (model as any).create({ data: clean(row.snapshot) });
          }
          await tx.appointmentArchive.deleteMany({ where: { id: { in: appointments.map(row => row.id) } } });
          await tx.consultationArchive.deleteMany({ where: { id: { in: consultations.map(row => row.id) } } });
          await tx.operationArchive.deleteMany({ where: { id: { in: operations.map(row => row.id) } } });
          await tx.patientArchiveData.deleteMany({ where: { id: { in: related.map(row => row.id) } } });
          await tx.patientOrganization.update({ where: { patientId_organizationId: { patientId, organizationId } }, data: { isArchived: false } });
          const activeStatus = await tx.parameter.findFirst({ where: { category: "PATIENT_DOCTOR_STATUS", code: "ACTIVE", organizationId: null }, select: { id: true } });
          if (activeStatus) await tx.patientDoctor.updateMany({ where: { patientId, organizationId }, data: { statusParameterId: activeStatus.id } });
        });
        restored++;
      }
    }
    return { restored, mode: "RECENT" as const, cutoff };
  }
}
