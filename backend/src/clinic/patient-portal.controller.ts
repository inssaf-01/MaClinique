import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from "class-validator";
import type { Request } from "express";
import { AuthGuard } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.types";
import { PatientPortalService } from "./patient-portal.service";

type AuthenticatedRequest = Request & { user: AuthUser };
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^\d{2}:\d{2}$/;
const versionPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

class CreateRequestDto {
  @IsUUID() doctorId!: string;
  @Matches(datePattern) date!: string;
  @Matches(timePattern) startTime!: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

class PatientDecisionDto {
  @IsIn(["ACCEPT", "DECLINE"]) action!: "ACCEPT" | "DECLINE";
  @Matches(versionPattern) version!: string;
}

class DoctorDecisionDto {
  @IsIn(["ACCEPT", "DECLINE", "PROPOSE"]) action!: "ACCEPT" | "DECLINE" | "PROPOSE";
  @Matches(versionPattern) version!: string;
  @ValidateIf((input: DoctorDecisionDto) => input.action === "PROPOSE") @Matches(datePattern) date!: string;
  @ValidateIf((input: DoctorDecisionDto) => input.action === "PROPOSE") @Matches(timePattern) startTime!: string;
}

@Controller("patient-portal")
@UseGuards(AuthGuard)
export class PatientPortalController {
  constructor(private readonly portal: PatientPortalService) {}

  @Get("appointments")
  appointments(@Req() request: AuthenticatedRequest) { return this.portal.appointments(request.user); }

  @Get("prescriptions")
  prescriptions(@Req() request: AuthenticatedRequest) { return this.portal.prescriptions(request.user); }

  @Get("doctors")
  doctors(@Req() request: AuthenticatedRequest) { return this.portal.doctors(request.user); }

  @Get("doctors/:doctorId/slots")
  patientSlots(@Req() request: AuthenticatedRequest, @Param("doctorId", ParseUUIDPipe) doctorId: string) {
    return this.portal.patientSlots(request.user, doctorId);
  }

  @Post("requests")
  createRequest(@Req() request: AuthenticatedRequest, @Body() body: CreateRequestDto) {
    return this.portal.createRequest(request.user, body);
  }

  @Patch("requests/:id")
  patientDecision(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: PatientDecisionDto) {
    return this.portal.patientDecision(request.user, id, body.action, body.version);
  }

  @Get("doctor/requests")
  doctorInbox(@Req() request: AuthenticatedRequest) { return this.portal.doctorInbox(request.user); }

  @Get("doctor/requests/:id/slots")
  doctorSlots(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.portal.doctorSlots(request.user, id);
  }

  @Patch("doctor/requests/:id")
  doctorDecision(@Req() request: AuthenticatedRequest, @Param("id", ParseUUIDPipe) id: string, @Body() body: DoctorDecisionDto) {
    return this.portal.doctorDecision(request.user, id, body.action, body.version, body.action === "PROPOSE" ? body : undefined);
  }
}
