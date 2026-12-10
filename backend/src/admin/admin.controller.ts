import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { IsEmail, IsOptional, IsString, IsUUID, MinLength } from "class-validator";
import type { Request } from "express";
import { AuthGuard } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.types";
import { AdminService } from "./admin.service";
import { permissions } from "../auth/permissions";

class StaffDto {
  @IsUUID() organizationId!: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(2) displayName!: string;
  @IsString() @MinLength(8) password!: string;
  @IsOptional() @IsString() specialty?: string;
  @IsOptional() @IsString() department?: string;
}

class UserDto {
  @IsOptional() @IsUUID() organizationId?: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(2) displayName!: string;
  @IsString() @MinLength(8) password!: string;
  @IsString() role!: "PLATFORM_ADMIN" | "ADMIN" | "DOCTOR" | "NURSE" | "SECRETARY" | "PATIENT";
  @IsOptional() @IsString() specialty?: string;
  @IsOptional() @IsString() department?: string;
}
class UserUpdateDto { @IsOptional() @IsEmail() email?: string; @IsOptional() @IsString() @MinLength(2) displayName?: string; @IsOptional() @IsString() role?: string; }
class OrganizationDto { @IsString() @MinLength(2) name!: string; @IsString() type!: "CABINET" | "HOSPITAL"; @IsOptional() rooms?: unknown; }
class OrganizationUpdateDto { @IsOptional() @IsString() @MinLength(2) name?: string; @IsOptional() @IsString() type?: "CABINET" | "HOSPITAL"; @IsOptional() rooms?: unknown; }

class PermissionDto { @IsString() code!: string; @IsString() @MinLength(2) label!: string; @IsOptional() @IsString() description?: string; }
class ParameterDto { @IsString() category!: string; @IsString() code!: string; @IsString() @MinLength(2) label!: string; @IsOptional() @IsString() description?: string; }
class RolePermissionsDto { @IsString({ each: true }) codes!: string[]; }

@Controller("admin")
@UseGuards(AuthGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Post("doctors")
  addDoctor(@Req() request: Request & { user?: AuthUser }, @Body() body: StaffDto) {
    this.assertStaffAdmin(request.user);
    return this.admin.addDoctor(body);
  }

  @Post("nurses")
  addNurse(@Req() request: Request & { user?: AuthUser }, @Body() body: StaffDto) {
    this.assertStaffAdmin(request.user);
    return this.admin.addNurse(body);
  }

  @Post("users")
  addUser(@Req() request: Request & { user?: AuthUser }, @Body() body: UserDto) {
    this.assertStaffAdmin(request.user);
    if (!request.user?.isPlatformAdmin && (body.role === "PLATFORM_ADMIN" || body.organizationId !== request.user?.organizationId)) throw new ForbiddenException("Un administrateur d’établissement ne peut gérer que son établissement et ne peut pas créer un administrateur plateforme.");
    return this.admin.addUser(body);
  }

  @Put("users/:id")
  updateUser(@Req() request: Request & { user?: AuthUser }, @Param("id") id: string, @Body() body: UserUpdateDto) { this.assertStaffAdmin(request.user); return this.admin.updateUser(id, body); }

  @Patch("users/:id/archive")
  archiveUser(@Req() request: Request & { user?: AuthUser }, @Param("id") id: string) { this.assertStaffAdmin(request.user); return this.admin.archiveUser(id); }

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
  getPermissions(@Req() request: Request & { user?: AuthUser }) { this.assertPlatformAdmin(request.user); return this.admin.getPermissions(); }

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

  @Post("permissions")
  createPermission(@Req() request: Request & { user?: AuthUser }, @Body() body: PermissionDto) { this.assertPlatformAdmin(request.user); return this.admin.createPermission(body); }

  @Put("roles/:role/permissions")
  setRolePermissions(@Req() request: Request & { user?: AuthUser }, @Param("role") role: string, @Body() body: RolePermissionsDto) { this.assertPlatformAdmin(request.user); return this.admin.setRolePermissions(role.toUpperCase(), body.codes); }

  private assertStaffAdmin(user?: AuthUser) {
    if (!user?.isPlatformAdmin && !(user?.roles.includes("ADMIN") && user.permissions.includes(permissions.STAFF_WRITE))) throw new ForbiddenException("Privilège insuffisant pour gérer les professionnels.");
  }

  private assertPlatformAdmin(user?: AuthUser) { if (!user?.isPlatformAdmin) throw new ForbiddenException("Action réservée à l’administration de la plateforme."); }
}
