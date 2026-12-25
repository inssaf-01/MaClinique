import { Body, Controller, Delete, ForbiddenException, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { OrganizationMemberRole } from "@prisma/client";
import { ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateIf } from "class-validator";
import type { Request } from "express";
import { AuthGuard } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.types";
import { AdminService } from "./admin.service";
import { permissions } from "../auth/permissions";
import { PasswordResetService } from "../auth/password-reset.service";

const userRoles = [...Object.values(OrganizationMemberRole), "PLATFORM_ADMIN"];
type UserRole = OrganizationMemberRole | "PLATFORM_ADMIN";

class OverviewQuery {
  @IsIn(["7", "30", "90"]) days = "30";
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) start?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) end?: string;
}

class StaffDto {
  @IsUUID() organizationId!: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(2) displayName!: string;
  @IsString() @MinLength(8) password!: string;
  @ValidateIf((_, value) => value !== undefined) @IsString() @MaxLength(120) specialty?: string;
  @IsOptional() @IsString() department?: string;
}

class StaffAffiliationDto {
  @IsUUID() userId!: string;
  @IsUUID() organizationId!: string;
  @IsIn(["DOCTOR", "NURSE"]) role!: "DOCTOR" | "NURSE";
}

class RoleAssignmentDto {
  @ValidateIf((_, value) => value !== undefined) @IsIn(userRoles) role?: UserRole;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray() @ArrayNotEmpty() @ArrayUnique() @IsIn(userRoles, { each: true }) roles?: UserRole[];
}

class UserDto extends RoleAssignmentDto {
  @IsOptional() @IsUUID() organizationId?: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(2) displayName!: string;
  @IsString() @MinLength(8) password!: string;
  @ValidateIf((_, value) => value !== undefined) @IsString() @MaxLength(120) specialty?: string;
  @IsOptional() @IsString() department?: string;
  @ValidateIf((_, value) => value !== undefined) @IsUUID() patientId?: string;
}
class UserUpdateDto extends RoleAssignmentDto {
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MinLength(2) displayName?: string;
  @ValidateIf((_, value) => value !== undefined) @IsString() @MaxLength(120) specialty?: string;
  @IsOptional() @IsUUID() patientId?: string | null;
}
class PatientLinkQuery {
  @IsUUID() organizationId!: string;
  @ValidateIf((_, value) => value !== undefined) @IsUUID() userId?: string;
}
class UserMembershipQuery {
  @IsOptional() @IsUUID() organizationId?: string;
  @IsOptional() @IsIn(userRoles) role?: UserRole;
}
class OrganizationDto {
  @IsString() @MinLength(2) name!: string;
  @IsIn(["CABINET", "HOSPITAL"]) type!: "CABINET" | "HOSPITAL";
  @IsOptional() rooms?: unknown;
  @IsArray() @ArrayNotEmpty({ message: "Sélectionnez au moins un pays pour l’établissement." }) @IsUUID("4", { each: true }) countryIds!: string[];
}
class OrganizationUpdateDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsIn(["CABINET", "HOSPITAL"]) type?: "CABINET" | "HOSPITAL";
  @IsOptional() rooms?: unknown;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray() @ArrayNotEmpty({ message: "Sélectionnez au moins un pays pour l’établissement." }) @IsUUID("4", { each: true }) countryIds?: string[];
}

class CountryDto {
  @IsString() @Matches(/^[a-z]{2}$/i, { message: "Le code pays doit contenir deux lettres." }) code!: string;
  @IsString() @MaxLength(120) name!: string;
}
class ActiveStateDto {
  @IsBoolean() isActive!: boolean;
  @IsOptional() @IsIn(["ALL", "RECENT"]) restoreMode?: "ALL" | "RECENT";
}

class PermissionDto { @IsString() code!: string; @IsString() @MinLength(2) label!: string; @IsOptional() @IsString() description?: string; }
class ParameterCategoryDto {
  @IsString() code!: string;
  @IsString() label!: string;
  @IsOptional() @IsString() labelEn?: string;
  @IsOptional() @IsString() description?: string;
}
class ParameterDto { @IsString() category!: string; @IsString() code!: string; @IsString() @MinLength(2) label!: string; @IsOptional() @IsString() labelEn?: string; @IsOptional() @IsString() description?: string; }
class RolePermissionsDto { @IsString({ each: true }) codes!: string[]; }

@Controller("admin")
@UseGuards(AuthGuard)
export class AdminController {
  constructor(private readonly admin: AdminService, private readonly passwordReset: PasswordResetService) {}

  @Post("users/:id/password-reset-code")
  issuePasswordResetCode(@Req() request: Request & { user?: AuthUser }, @Param("id", new ParseUUIDPipe()) id: string) {
    this.assertStaffAdmin(request.user);
    return this.passwordReset.issueAdminCode(id, request.user?.isPlatformAdmin ? undefined : request.user?.organizationId);
  }

  @Post("doctors")
  addDoctor(@Req() request: Request & { user?: AuthUser }, @Body() body: StaffDto) {
    this.assertStaffAdmin(request.user);
    this.assertOrganizationScope(request.user, body.organizationId);
    return this.admin.addDoctor(body);
  }

  @Post("nurses")
  addNurse(@Req() request: Request & { user?: AuthUser }, @Body() body: StaffDto) {
    this.assertStaffAdmin(request.user);
    this.assertOrganizationScope(request.user, body.organizationId);
    return this.admin.addNurse(body);
  }

  @Post("staff/affiliations")
  addStaffAffiliation(@Req() request: Request & { user?: AuthUser }, @Body() body: StaffAffiliationDto) {
    this.assertPlatformAdmin(request.user);
    return this.admin.addStaffAffiliation(body);
  }

  @Post("users")
  addUser(@Req() request: Request & { user?: AuthUser }, @Body() body: UserDto) {
    this.assertStaffAdmin(request.user);
    if (!request.user.isPlatformAdmin && (body.role === "PLATFORM_ADMIN" || body.roles?.includes("PLATFORM_ADMIN") || body.organizationId !== request.user.organizationId)) {
      throw new ForbiddenException("Un administrateur d’établissement ne peut gérer que son établissement et ne peut pas créer un administrateur plateforme.");
    }
    return this.admin.addUser(body);
  }

  @Get("patient-links")
  patientLinks(@Req() request: Request & { user?: AuthUser }, @Query() query: PatientLinkQuery) {
    this.assertStaffAdmin(request.user);
    this.assertOrganizationScope(request.user, query.organizationId);
    return this.admin.getPatientLinks(query.organizationId, query.userId);
  }

  @Put("users/:id")
  updateUser(@Req() request: Request & { user?: AuthUser }, @Param("id", new ParseUUIDPipe()) id: string, @Query() query: UserMembershipQuery, @Body() body: UserUpdateDto) {
    return this.admin.updateUser(id, body, this.userScope(request.user, query));
  }

  @Patch("users/:id/archive")
  archiveUser(@Req() request: Request & { user?: AuthUser }, @Param("id", new ParseUUIDPipe()) id: string, @Query() query: UserMembershipQuery) {
    return this.admin.archiveUser(id, this.userScope(request.user, query));
  }

  @Post("organizations")
  addOrganization(@Req() request: Request & { user?: AuthUser }, @Body() body: OrganizationDto) { this.assertPlatformAdmin(request.user); return this.admin.addOrganization(body); }

  @Put("organizations/:id")
  updateOrganization(@Req() request: Request & { user?: AuthUser }, @Param("id") id: string, @Body() body: OrganizationUpdateDto) { this.assertPlatformAdmin(request.user); return this.admin.updateOrganization(id, body); }

  @Get("roles/permissions")
  getRolePermissions(@Req() request: Request & { user?: AuthUser }) {
    this.assertPlatformAdmin(request.user);
    return this.admin.getRolePermissions();
  }

  @Get("permissions")
  getPermissions(@Req() request: Request & { user?: AuthUser }) { this.assertStaffAdmin(request.user); return this.admin.getPermissions(); }

  @Get("parameter-categories")
  getParameterCategories(@Req() request: Request & { user?: AuthUser }) {
    this.assertPlatformAdmin(request.user);
    return this.admin.getParameterCategories();
  }

  @Post("parameter-categories")
  createParameterCategory(@Req() request: Request & { user?: AuthUser }, @Body() body: ParameterCategoryDto) {
    this.assertPlatformAdmin(request.user);
    return this.admin.createParameterCategory(body);
  }

  @Get("parameters")
  getParameters(@Req() request: Request & { user?: AuthUser }) { this.assertPlatformAdmin(request.user); return this.admin.getParameters(); }

  @Post("parameters")
  createParameter(@Req() request: Request & { user?: AuthUser }, @Body() body: ParameterDto) { this.assertPlatformAdmin(request.user); return this.admin.createParameter(body); }

  @Put("parameters/:id")
  updateParameter(@Req() request: Request & { user?: AuthUser }, @Param("id") id: string, @Body() body: ParameterDto) { this.assertPlatformAdmin(request.user); return this.admin.updateParameter(id, body); }

  @Patch("parameters/:id/archive")
  archiveParameter(@Req() request: Request & { user?: AuthUser }, @Param("id") id: string) { this.assertPlatformAdmin(request.user); return this.admin.archiveParameter(id); }

  @Patch("parameters/:id/restore")
  restoreParameter(@Req() request: Request & { user?: AuthUser }, @Param("id") id: string) { this.assertPlatformAdmin(request.user); return this.admin.restoreParameter(id); }

  @Get("users")
  getUsers(@Req() request: Request & { user?: AuthUser }, @Query("organizationId") organizationId?: string) {
    this.assertStaffAdmin(request.user);
    const scopedOrganizationId = request.user?.isPlatformAdmin ? organizationId : request.user?.organizationId;
    return this.admin.getUsers(scopedOrganizationId);
  }

  @Get("organizations")
  getOrganizations(@Req() request: Request & { user?: AuthUser }) { this.assertStaffAdmin(request.user); return this.admin.getOrganizations(request.user?.isPlatformAdmin ? undefined : request.user?.organizationId); }

  @Get("platform-overview")
  @Header("Cache-Control", "private, no-store")
  getPlatformOverview(@Req() request: Request & { user?: AuthUser }, @Query() query: OverviewQuery) {
    this.assertPlatformAdmin(request.user);
    return this.admin.getPlatformOverview(Number(query.days), query.start, query.end);
  }

  @Get("departments")
  getDepartments(@Req() request: Request & { user?: AuthUser }) { this.assertStaffAdmin(request.user); return this.admin.getDepartments(request.user?.isPlatformAdmin ? undefined : request.user?.organizationId); }

  @Post("departments")
  createDepartment(@Req() request: Request & { user?: AuthUser }, @Body() body: { name: string; labelEn?: string; organizationIds: string[] }) { this.assertStaffAdmin(request.user); return this.admin.createDepartment(body.name, body.organizationIds, request.user?.isPlatformAdmin ? undefined : request.user?.organizationId, body.labelEn); }

  @Put("departments/:id")
  updateDepartment(@Req() request: Request & { user?: AuthUser }, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: { name: string; labelEn?: string; organizationIds: string[] }) { this.assertStaffAdmin(request.user); return this.admin.updateDepartment(id, body.name, body.organizationIds, request.user?.isPlatformAdmin ? undefined : request.user?.organizationId, body.labelEn); }

  @Delete("departments/:id")
  deleteDepartment(@Req() request: Request & { user?: AuthUser }, @Param("id", new ParseUUIDPipe()) id: string) { this.assertStaffAdmin(request.user); return this.admin.deleteDepartment(id, request.user?.isPlatformAdmin ? undefined : request.user?.organizationId); }

  @Get("countries")
  getCountries(@Req() request: Request & { user?: AuthUser }) { this.assertPlatformAdmin(request.user); return this.admin.getCountries(); }

  @Post("countries")
  createCountry(@Req() request: Request & { user?: AuthUser }, @Body() body: CountryDto) { this.assertPlatformAdmin(request.user); return this.admin.saveCountry(body); }

  @Put("countries/:id")
  updateCountry(@Req() request: Request & { user?: AuthUser }, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: CountryDto) { this.assertPlatformAdmin(request.user); return this.admin.saveCountry(body, id); }

  @Patch("countries/:id/state")
  setCountryState(@Req() request: Request & { user?: AuthUser }, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ActiveStateDto) { this.assertPlatformAdmin(request.user); return this.admin.setCountryState(id, body.isActive); }

  @Patch("organizations/:id/state")
  setOrganizationState(@Req() request: Request & { user?: AuthUser }, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ActiveStateDto) { this.assertPlatformAdmin(request.user); return this.admin.setOrganizationState(id, body.isActive, body.restoreMode ?? "ALL"); }

  @Post("permissions")
  createPermission(@Req() request: Request & { user?: AuthUser }, @Body() body: PermissionDto) { this.assertPlatformAdmin(request.user); return this.admin.createPermission(body); }

  @Put("roles/:role/permissions")
  setRolePermissions(@Req() request: Request & { user?: AuthUser }, @Param("role") role: string, @Body() body: RolePermissionsDto & { organizationId?: string }) { if (body.organizationId) { this.assertStaffAdmin(request.user); this.assertOrganizationScope(request.user!, body.organizationId); return this.admin.setOrganizationRolePermissions(body.organizationId, role.toUpperCase(), body.codes); } this.assertPlatformAdmin(request.user); return this.admin.setRolePermissions(role.toUpperCase(), body.codes); }

  private assertStaffAdmin(user?: AuthUser): asserts user is AuthUser {
    if (!user?.isPlatformAdmin && !(user?.roles.includes("ORGANIZATION_ADMIN") && user.permissions.includes(permissions.STAFF_WRITE))) throw new ForbiddenException("Privilège insuffisant pour gérer les professionnels.");
  }

  @Post("organizations/:organizationId/roles")
  createOrganizationRole(@Req() request: Request & { user?: AuthUser }, @Param("organizationId") organizationId: string, @Body() body: { code: string; label: string; permissions?: string[] }) {
    this.assertStaffAdmin(request.user);
    this.assertOrganizationScope(request.user!, organizationId);
    return this.admin.createOrganizationRole(organizationId, body);
  }

  private assertOrganizationScope(user: AuthUser, organizationId: string) {
    if (!user.isPlatformAdmin && user.organizationId !== organizationId) throw new ForbiddenException("Un administrateur d’établissement ne peut gérer que son établissement.");
  }

  private userScope(user: AuthUser | undefined, query: UserMembershipQuery) {
    this.assertStaffAdmin(user);
    if (query.organizationId) this.assertOrganizationScope(user, query.organizationId);
    return { organizationId: user.isPlatformAdmin ? query.organizationId : user.organizationId, isPlatformAdmin: user.isPlatformAdmin, role: query.role };
  }

  private assertPlatformAdmin(user?: AuthUser) { if (!user?.isPlatformAdmin) throw new ForbiddenException("Action réservée à l’administration de la plateforme."); }
}
