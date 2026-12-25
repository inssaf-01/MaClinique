import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import type { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '@prisma/client';

export const documentAdministrator = (u: AuthUser) => u.isPlatformAdmin || u.roles.some(r => ['ORGANIZATION_ADMIN', 'CABINET_ADMIN'].includes(r));
export const clinicalAdministrator = (u: AuthUser) => u.isPlatformAdmin || u.roles.includes('CABINET_ADMIN');
export function requirePermission(u: AuthUser, ...codes: string[]) {
  if (!u.organizationId || (!u.isPlatformAdmin && !codes.some(p => u.permissions.includes(p)))) throw new ForbiddenException('Accès refusé pour cet établissement.');
}
export async function doctorScope(db: PrismaService, u: AuthUser): Promise<string[] | null> {
  if (clinicalAdministrator(u)) return null;
  if (u.roles.includes('DOCTOR')) return u.doctorId ? [u.doctorId] : [];
  if (u.roles.includes('NURSE')) {
    if (!u.nurseId) return [];
    const links = await db.doctorNurse.findMany({ where: { organizationId: u.organizationId, nurseId: u.nurseId, doctor: { user: { isActive: true, organizationLinks: { some: { organizationId: u.organizationId, active: true } } } } }, select: { doctorId: true } });
    return links.map(link => link.doctorId);
  }
  // Administrative patient/appointment access is still gated by the route's permission.
  return null;
}
export function documentScope(u: AuthUser): Prisma.DocumentReferenceWhereInput {
  if (documentAdministrator(u)) return {};
  return { OR: [ ...(u.doctorId ? [{ doctorId: u.doctorId }] : []), ...(u.roles.includes('DOCTOR') ? [{ isPrivate: false }] : []) ] };
}
