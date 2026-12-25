import { Body, Controller, HttpCode, Ip, Patch, Post, Req, Res, UseGuards } from "@nestjs/common";
import { Transform } from "class-transformer";
import { IsEmail, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from "class-validator";
import type { Request, Response } from "express";
import { AuthGuard } from "./auth.guard";
import { AuthService } from "./auth.service";
import type { AuthUser } from "./auth.types";
import { PasswordResetService } from "./password-reset.service";
import { CookieOriginGuard } from "./cookie-origin.guard";

class LoginDto { @IsEmail() email!: string; @IsString() @MinLength(8) password!: string; }
class RefreshDto { @IsOptional() @IsUUID() organizationId?: string; }
class OrganizationSessionDto { @IsUUID() organizationId!: string; }

class AccountEmailDto {
  @Transform(({ value }) => typeof value === "string" ? value.trim().toLowerCase() : value)
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

class ProfileDto extends AccountEmailDto {
  @IsString() @MinLength(2) @MaxLength(160) displayName!: string;
  @IsOptional() @IsString() currentPassword?: string;
}

class ChangePasswordDto {
  @IsString() currentPassword!: string;
  @IsString() @MinLength(12) @MaxLength(128) @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/) newPassword!: string;
}

class ConfirmPasswordResetDto extends AccountEmailDto {
  @IsString() @Matches(/^\d{6}$/) code!: string;
  @IsString() @MinLength(12) @MaxLength(128) password!: string;
}

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly passwordReset: PasswordResetService) {}

  @Post("login")
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) response: Response) { const result = await this.auth.login(body.email, body.password); this.setRefreshCookie(response, result.refreshToken); const { refreshToken: _refreshToken, ...session } = result; return session; }
  @Post("refresh")
  @UseGuards(CookieOriginGuard)
  async refresh(@Body() body: RefreshDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.renewSession(request, response, body?.organizationId);
  }

  @Post("organization")
  @UseGuards(CookieOriginGuard)
  async switchOrganization(@Body() body: OrganizationSessionDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.renewSession(request, response, body.organizationId, true);
  }

  @Patch("profile")
  @UseGuards(AuthGuard)
  updateProfile(@Req() request: Request & { user: AuthUser }, @Body() body: ProfileDto) {
    return this.auth.updateProfile(request.user, body);
  }

  @Post("password")
  @UseGuards(AuthGuard)
  changePassword(@Req() request: Request & { user: AuthUser }, @Body() body: ChangePasswordDto) {
    return this.auth.changePassword(request.user, body.currentPassword, body.newPassword);
  }

  @Post("password-reset/request")
  @HttpCode(200)
  requestPasswordReset(@Body() body: AccountEmailDto, @Ip() ip?: string) {
    return this.passwordReset.request(body.email, ip ?? "unknown");
  }

  @Post("password-reset/confirm")
  @HttpCode(200)
  confirmPasswordReset(@Body() body: ConfirmPasswordResetDto, @Ip() ip?: string) {
    return this.passwordReset.confirm(body.email, body.code, body.password, ip ?? "unknown");
  }

  @Post("logout")
  @UseGuards(CookieOriginGuard)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) { await this.auth.revoke(this.readCookie(request, "maclinique_refresh")); response.clearCookie("maclinique_refresh", { path: "/api/auth" }); return { ok: true }; }

  private async renewSession(request: Request, response: Response, organizationId?: string, requireOrganization = false) {
    const { refreshToken, ...session } = await this.auth.refresh(this.readCookie(request, "maclinique_refresh"), organizationId, requireOrganization);
    this.setRefreshCookie(response, refreshToken);
    return session;
  }

  private setRefreshCookie(response: Response, value: string) { response.cookie("maclinique_refresh", value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/auth", maxAge: 30 * 24 * 60 * 60 * 1000 }); }
  private readCookie(request: Request, name: string) { return request.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? ""; }
}
