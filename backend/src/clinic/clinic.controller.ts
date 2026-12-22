import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Put, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { AuthGuard } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.types";
import { permissions } from "../auth/permissions";
import { ClinicService } from "./clinic.service";
import { PatientArchiveService } from "./patient-archive.service";

@Controller("clinic")
@UseGuards(AuthGuard)
export class ClinicController {
  constructor(private readonly clinicService: ClinicService, private readonly patientArchive: PatientArchiveService) {}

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

  @Put("context/:organizationId")
  saveContext(@Param("organizationId", new ParseUUIDPipe()) organizationId: string, @Body() payload: unknown, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.isPlatformAdmin && !request.user?.permissions.includes(permissions.PATIENTS_WRITE)) return this.clinicService.forbidden();
    if (request.user?.organizationId !== organizationId) return this.clinicService.forbidden();
    const canEditOrganization = request.user.isPlatformAdmin || request.user.permissions.includes(permissions.ORGANIZATION_SETTINGS);
    return this.clinicService.saveContext(organizationId, payload, canEditOrganization, request.user);
  }

  @Patch("patients/:patientId/archive")
  archivePatient(@Param("patientId", new ParseUUIDPipe()) patientId: string, @Body() payload: { archived?: boolean; reason?: "BLACKLIST" | "DECEASED" | "MANUAL" }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.isPlatformAdmin && !request.user?.permissions.includes(permissions.PATIENTS_WRITE)) return this.clinicService.forbidden();
    if (!request.user?.organizationId) return this.clinicService.forbidden();
    if (payload?.archived === false) return this.clinicService.archivePatient(request.user.organizationId, patientId, false);
    return this.patientArchive.archivePatient(patientId, request.user.organizationId, payload?.reason ?? "MANUAL");
  }

  @Get("patients/:patientId/archive-summary")
  archiveSummary(@Param("patientId", new ParseUUIDPipe()) patientId: string, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.isPlatformAdmin && !request.user?.permissions.some((permission) => permission.endsWith(":read") || permission.endsWith(":write"))) return this.clinicService.forbidden();
    if (!request.user?.organizationId) return this.clinicService.forbidden();
    return this.clinicService.archiveSummary(request.user.organizationId, patientId);
  }

  @Patch("patients/archives/restore")
  restorePatients(@Body() payload: { patientIds?: string[] }, @Req() request: Request & { user?: AuthUser }) {
    if (!request.user?.organizationId || (!request.user.isPlatformAdmin && !request.user.permissions.includes(permissions.PATIENTS_WRITE))) return this.clinicService.forbidden();
    return this.patientArchive.restorePatients(payload.patientIds ?? [], request.user.organizationId);
  }

  private requireReadAccess(user?: AuthUser) {
    if (!user?.isPlatformAdmin && !user?.permissions.some((permission) => permission.endsWith(":read") || permission.endsWith(":write"))) return this.clinicService.forbidden();
  }
}
