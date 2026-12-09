import { Body, Controller, Post, Req, Res } from "@nestjs/common";
import { IsEmail, IsString, MinLength } from "class-validator";
import type { Request, Response } from "express";
import { AuthService } from "./auth.service";

class LoginDto { @IsEmail() email!: string; @IsString() @MinLength(8) password!: string; }

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("login")
  async login(@Body() body: LoginDto, @Res({ passthrough: true }) response: Response) { const result = await this.auth.login(body.email, body.password); this.setRefreshCookie(response, result.refreshToken); const { refreshToken: _refreshToken, ...session } = result; return session; }
  @Post("refresh")
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) { const result = await this.auth.refresh(this.readCookie(request, "maclinique_refresh")); this.setRefreshCookie(response, result.refreshToken); const { refreshToken: _refreshToken, ...session } = result; return session; }
  @Post("logout")
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) { await this.auth.revoke(this.readCookie(request, "maclinique_refresh")); response.clearCookie("maclinique_refresh", { path: "/api/auth" }); return { ok: true }; }

  private setRefreshCookie(response: Response, value: string) { response.cookie("maclinique_refresh", value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/auth", maxAge: 30 * 24 * 60 * 60 * 1000 }); }
  private readCookie(request: Request, name: string) { return request.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) ?? ""; }
}
