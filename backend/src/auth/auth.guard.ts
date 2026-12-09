import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { AuthService } from "./auth.service";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}
  canActivate(context: ExecutionContext) { const request = context.switchToHttp().getRequest<Request & { user?: unknown }>(); const header = request.headers.authorization; if (!header?.startsWith("Bearer ")) return false; request.user = this.auth.verify(header.slice(7)); return true; }
}
