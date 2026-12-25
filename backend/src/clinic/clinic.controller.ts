import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UseGuards } from "@nestjs/common";
import { isUUID } from "class-validator";
import { IdempotencyService } from "../security/idempotency.service";
import { requirePermission } from "./access-scope";
import type { Request } from "express";
import type { Response } from "express";
import { AuthGuard } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.types";
import { permissions } from "../auth/permissions";
import { ClinicService } from "./clinic.service";
import { PatientArchiveService } from "./patient-archive.service";

@Controller("clinic")
@UseGuards(AuthGuard)
export class ClinicController {
  constructor(private readonly clinicService: ClinicService, private readonly patientArchive: PatientArchiveService, private readonly idempotency: IdempotencyService) {}

  @Post("documents")
  saveDocument(@Body() payload: { document?: unknown; contentBase64?: string; mimeType?: string }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user) return this.clinicService.forbidden();
    requirePermission(request.user, permissions.DOCUMENTS_WRITE);
    return this.idempotency.execute(request.user, "document-save", request.get("Idempotency-Key"), payload, db => new ClinicService(db).saveDocument(request.user!, payload));
  }

  @Get("care-team")
  getCareTeam(@Req() request: Request & { user?: AuthUser }) {
    if (!request.user) return this.clinicService.forbidden();
    requirePermission(request.user, permissions.STAFF_READ, permissions.STAFF_WRITE);
    return this.clinicService.getCareTeam(request.user);
  }

  @Put("care-team/:doctorId")
  setCareTeam(@Param("doctorId", new ParseUUIDPipe()) doctorId: string, @Body() payload: { nurseIds?: string[] }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user) return this.clinicService.forbidden();
    requirePermission(request.user, permissions.STAFF_WRITE);
    return this.clinicService.setCareTeam(request.user, doctorId, payload.nurseIds);
  }

  @Post("documents/:documentId/file")
  attachDocumentFile(@Param("documentId", new ParseUUIDPipe()) documentId: string, @Body() payload: { contentBase64?: string; mimeType?: string }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user) return this.clinicService.forbidden();
    requirePermission(request.user, permissions.DOCUMENTS_WRITE);
    return this.idempotency.execute(request.user, `document-file:${documentId}`, request.get("Idempotency-Key"), payload, db => new ClinicService(db).attachDocumentFile(request.user!, documentId, payload));
  }

  @Get("documents/:documentId/file")
  async readDocumentFile(@Param("documentId", new ParseUUIDPipe()) documentId: string, @Req() request: Request & { user?: AuthUser }, @Res() response: Response) {
    if (!request.user) return this.clinicService.forbidden();
    const file = await this.clinicService.readDocumentFile(request.user, documentId);
    response.setHeader("Content-Type", file.mimeType);
    response.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.title)}`);
    response.setHeader("Cache-Control", "private, no-store");
    return response.send(file.content);
  }

  /** Read-only context used by the web client after authentication is added. */
  @Get("context/:organizationId")
  getContext(@Param("organizationId", new ParseUUIDPipe()) organizationId: string, @Req() request: Request & { user?: AuthUser }) {
    this.requireReadAccess(request.user);
    if (request.user?.organizationId !== organizationId && !request.user?.isPlatformAdmin) return this.clinicService.forbidden();
    return this.clinicService.getContext(organizationId, request.user);
  }

  @Get("contexts")
  getContexts(@Req() request: Request & { user?: AuthUser }) {
    this.requireReadAccess(request.user);
    if (!request.user?.organizationId) return this.clinicService.forbidden();
    return this.clinicService.getContextsForUser(request.user);
  }

  @Get("appointments")
  getAppointments(@Query() query: { from?: string; to?: string; page?: string; limit?: string; doctorId?: string; status?: string; type?: string }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.organizationId || (!request.user.isPlatformAdmin && !request.user.permissions.includes(permissions.APPOINTMENTS_READ) && !request.user.permissions.includes(permissions.APPOINTMENTS_WRITE))) return this.clinicService.forbidden();
    return this.clinicService.getAppointments(request.user, query);
  }

  @Get("consultations")
  getConsultations(@Query() query: { page?: string; limit?: string; patientId?: string; doctorId?: string; from?: string; to?: string }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.organizationId || (!request.user.isPlatformAdmin && !request.user.permissions.includes(permissions.CONSULTATIONS_READ) && !request.user.permissions.includes(permissions.CONSULTATIONS_WRITE))) return this.clinicService.forbidden();
    return this.clinicService.getConsultations(request.user, query);
  }

  @Get("documents")
  getDocuments(@Query() query: { page?: string; limit?: string; patientId?: string; doctorId?: string; type?: string }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.organizationId || (!request.user.isPlatformAdmin && !request.user.permissions.includes(permissions.DOCUMENTS_READ) && !request.user.permissions.includes(permissions.DOCUMENTS_WRITE))) return this.clinicService.forbidden();
    return this.clinicService.getDocuments(request.user, query);
  }

  @Get("patients")
  getPatients(@Query() query: { page?: string; limit?: string; status?: string; search?: string; identifierType?: string; identifierValue?: string }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.organizationId || (!request.user.isPlatformAdmin && !request.user.permissions.includes(permissions.PATIENTS_READ) && !request.user.permissions.includes(permissions.PATIENTS_WRITE))) return this.clinicService.forbidden();
    return this.clinicService.getPatients(request.user, query);
  }

  @Put("context/:organizationId")
  async saveContext(@Param("organizationId", new ParseUUIDPipe()) organizationId: string, @Body() payload: unknown, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user) return this.clinicService.forbidden();
    if (!request.user?.isPlatformAdmin && request.user?.organizationId !== organizationId) return this.clinicService.forbidden();
    const canEditOrganization = request.user.isPlatformAdmin || request.user.permissions.includes(permissions.ORGANIZATION_SETTINGS);
    this.clinicService.authorizeChanges(request.user, organizationId, payload);
    return this.idempotency.execute(request.user, `context:${organizationId}`, request.get("Idempotency-Key"), payload, db => new ClinicService(db).saveContext(organizationId, payload, canEditOrganization, request.user!));
  }

  @Patch("patients/:patientId/archive")
  archivePatient(@Param("patientId", new ParseUUIDPipe()) patientId: string, @Body() payload: { archived?: boolean; reason?: "BLACKLIST" | "DECEASED" | "MANUAL" }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.isPlatformAdmin && !request.user?.permissions.includes(permissions.PATIENTS_WRITE)) return this.clinicService.forbidden();
    if (!request.user?.organizationId) return this.clinicService.forbidden();
    if (payload?.reason && !["BLACKLIST", "DECEASED", "MANUAL"].includes(payload.reason)) throw new BadRequestException("Motif d’archivage invalide.");
    return this.idempotency.execute(request.user, `patient-archive:${patientId}`, request.get("Idempotency-Key"), payload, async db => {
      await new ClinicService(db).assertPatientAccess(request.user!, patientId);
      const archive = new PatientArchiveService(db);
      return payload?.archived === false ? archive.restorePatients([patientId], request.user!.organizationId) : archive.archivePatient(patientId, request.user!.organizationId, payload?.reason ?? "MANUAL");
    });
  }

  @Get("patients/:patientId/archive-summary")
  archiveSummary(@Param("patientId", new ParseUUIDPipe()) patientId: string, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user) return this.clinicService.forbidden();
    requirePermission(request.user, permissions.PATIENTS_READ, permissions.PATIENTS_WRITE);
    if (!request.user?.organizationId) return this.clinicService.forbidden();
    return this.clinicService.assertPatientAccess(request.user, patientId).then(() => this.clinicService.archiveSummary(request.user!.organizationId, patientId));
  }

  @Get("patients/:patientId/medical-record")
  getMedicalRecord(@Param("patientId", new ParseUUIDPipe()) patientId: string, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user) return this.clinicService.forbidden();
    requirePermission(request.user, "medical-records:read", "medical-records:write", permissions.CONSULTATIONS_READ, permissions.CONSULTATIONS_WRITE);
    return this.clinicService.getMedicalRecord(request.user, patientId);
  }

  @Patch("patients/archives/restore")
  restorePatients(@Body() payload: { patientIds?: string[] }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.organizationId || (!request.user.isPlatformAdmin && !request.user.permissions.includes(permissions.PATIENTS_WRITE))) return this.clinicService.forbidden();
    if (!Array.isArray(payload?.patientIds) || !payload.patientIds.length || payload.patientIds.length > 100 || payload.patientIds.some(id => typeof id !== "string" || !isUUID(id))) throw new BadRequestException("Liste de patients invalide (1 à 100 identifiants).");
    return this.idempotency.execute(request.user, "patient-restore", request.get("Idempotency-Key"), payload, async db => {
      const clinic = new ClinicService(db);
      for (const id of payload.patientIds!) await clinic.assertPatientAccess(request.user!, id);
      return new PatientArchiveService(db).restorePatients(payload.patientIds!, request.user!.organizationId);
    });
  }

  private requireReadAccess(user?: AuthUser) {
    if (!user?.isPlatformAdmin && !user?.permissions.some((permission) => permission.endsWith(":read") || permission.endsWith(":write"))) return this.clinicService.forbidden();
  }
}
