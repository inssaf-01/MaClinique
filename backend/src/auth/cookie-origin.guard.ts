import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';

/** Cookies are browser credentials: only the configured web origin may use them. */
@Injectable()
export class CookieOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const configured = (process.env.WEB_ORIGIN ?? 'http://localhost:3000,http://127.0.0.1:3000')
      .split(',')
      .map(value => value.trim())
      .filter(Boolean);
    const expectedOrigins = configured.map(value => new URL(value).origin);
    const origin = request.get('origin');
    if (!origin || !expectedOrigins.includes(origin) || request.get('sec-fetch-site') === 'cross-site') {
      throw new ForbiddenException('Origine de la requête non autorisée.');
    }
    return true;
  }
}
