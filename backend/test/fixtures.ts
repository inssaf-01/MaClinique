import { randomUUID } from 'node:crypto';
import type { OrganizationMemberRole } from '@prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import type { AuthUser } from '../src/auth/auth.types';
import { hashPassword } from '../src/auth/passwords';

export const datasourceUrl = process.env.OVERVIEW_TEST_DATABASE_URL;
export const pgOptions = { skip: !datasourceUrl && 'Run npm run test:postgres with an isolated PostgreSQL database' };
export function testDatabase() {
  if (!datasourceUrl || !new URL(datasourceUrl).pathname.includes('_test_')) throw new Error('An isolated _test_ database is required.');
  return new PrismaService({ datasourceUrl });
}
export async function fixture(db: PrismaService) {
  const country = await db.country.findFirstOrThrow();
  const org = await db.organization.create({ data: { name: `Test ${randomUUID()}`, type: 'CABINET', countries: { create: { countryId: country.id } } } });
  for (const code of ['REPORT', 'IMAGE']) await db.parameter.create({ data: { organizationId: org.id, category: 'DOCUMENT_TYPE', code, label: code, labelEn: code } });
  const actor = async (role: OrganizationMemberRole, codes: string[]): Promise<AuthUser> => {
    const definition = await db.organizationRole.create({ data: { organizationId: org.id, code: `${role}_${randomUUID()}`, label: role } });
    for (const code of codes) {
      const p = await db.permission.upsert({ where: { code }, create: { code, label: code }, update: {} });
      await db.rolePermission.create({ data: { organizationRoleId: definition.id, permissionId: p.id } });
    }
    const user = await db.user.create({ data: { displayName: role, email: `${randomUUID()}@example.invalid`, passwordHash: await hashPassword('Test-password-123!'), organizationLinks: { create: { organizationId: org.id, role, roleId: definition.id } }, ...(role === 'DOCTOR' || role === 'CABINET_ADMIN' ? { doctorProfile: { create: {} } } : {}), ...(role === 'NURSE' ? { nurseProfile: { create: {} } } : {}) }, include: { doctorProfile: true, nurseProfile: true } });
    return { userId: user.id, organizationId: org.id, doctorId: user.doctorProfile?.id ?? null, nurseId: user.nurseProfile?.id, roles: [role], permissions: codes, isPlatformAdmin: false, authVersion: 0 };
  };
  const doctor = await actor('DOCTOR', ['patients:read', 'patients:write', 'appointments:read', 'appointments:write', 'consultations:read', 'consultations:write', 'documents:read', 'documents:write', 'prescriptions:write', 'operations:read', 'operations:write', 'medical-records:read']);
  const status = await db.parameter.findFirstOrThrow({ where: { category: 'PATIENT_DOCTOR_STATUS', code: 'ACTIVE', organizationId: null } });
  const patient = await db.patient.create({ data: { firstName: 'Test', lastName: 'Patient', organizations: { create: { organizationId: org.id } }, doctorAssignments: { create: { organizationId: org.id, doctorId: doctor.doctorId!, statusParameterId: status.id } } } });
  return { org, actor, doctor, patient, status };
}
