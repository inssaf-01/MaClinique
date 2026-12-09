import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const prisma = new PrismaClient();
const ids = {
  organization: "11111111-1111-4111-8111-111111111111",
  doctorUser: "22222222-2222-4222-8222-222222222222",
  doctor: "33333333-3333-4333-8333-333333333333",
  department: "44444444-4444-4444-8444-444444444444",
  consultationRoom: "55555555-5555-4555-8555-555555555555",
  operationRoom: "66666666-6666-4666-8666-666666666666",
  adminUser: "77777777-7777-4777-8777-777777777777",
  organizationAdminUser: "88888888-8888-4888-8888-888888888888",
};

const rolePermissionCodes: Record<string, string[]> = {
  ADMIN: ["patients:read", "patients:write", "appointments:read", "appointments:write", "consultations:read", "consultations:write", "prescriptions:write", "operations:read", "operations:write", "stock:read", "stock:write", "staff:read", "staff:write", "organization:settings"],
  DOCTOR: ["patients:read", "patients:write", "appointments:read", "appointments:write", "consultations:read", "consultations:write", "prescriptions:write", "operations:read", "operations:write", "stock:read"],
  NURSE: ["patients:read", "appointments:read", "consultations:read", "operations:read", "operations:write", "stock:read", "stock:write"],
  SECRETARY: ["patients:read", "patients:write", "appointments:read", "appointments:write", "stock:read"],
  PATIENT: ["appointments:read", "consultations:read"],
};

function passwordHash(password: string) { const salt = randomBytes(16).toString("hex"); return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`; }

async function main() {
  const db = prisma as any;
  const permissionRows = [
    ["patients:read", "Patients — lecture"], ["patients:write", "Patients — modification"], ["appointments:read", "Rendez-vous — lecture"], ["appointments:write", "Rendez-vous — modification"], ["consultations:read", "Consultations — lecture"], ["consultations:write", "Consultations — modification"], ["prescriptions:write", "Ordonnances — modification"], ["operations:read", "Opérations — lecture"], ["operations:write", "Opérations — modification"], ["stock:read", "Stocks — lecture"], ["stock:write", "Stocks — modification"], ["staff:read", "Professionnels — lecture"], ["staff:write", "Professionnels — modification"], ["organization:settings", "Paramètres établissement"],
  ] as const;
  const parameterRows = [
    ["APPOINTMENT_TYPE", "CONSULTATION", "Consultation"], ["APPOINTMENT_TYPE", "FOLLOW_UP", "Suivi"], ["APPOINTMENT_TYPE", "CONTROL", "Contrôle"], ["APPOINTMENT_TYPE", "URGENT", "Urgence"], ["APPOINTMENT_TYPE", "REMOTE", "Téléconsultation"],
    ["ROOM_TYPE", "CONSULTATION", "Salle de consultation"], ["ROOM_TYPE", "LABORATORY", "Laboratoire"], ["ROOM_TYPE", "OPERATING", "Bloc opératoire"], ["ROOM_TYPE", "EMERGENCY", "Urgences"],
    ["SERVICE_TYPE", "GENERAL_MEDICINE", "Médecine générale"], ["SERVICE_TYPE", "SURGERY", "Chirurgie"], ["SERVICE_TYPE", "NURSING", "Soins infirmiers"],
  ] as const;
  for (const [category, code, label] of parameterRows) {
    const existing = await db.parameter.findFirst({ where: { category, code, organizationId: null } });
    if (existing) await db.parameter.update({ where: { id: existing.id }, data: { label, isActive: true } });
    else await db.parameter.create({ data: { category, code, label } });
  }
  for (const [code, label] of permissionRows) await db.permission.upsert({ where: { code }, update: { label, isActive: true }, create: { code, label } });
  for (const [role, codes] of Object.entries(rolePermissionCodes)) {
    const permissions = await db.permission.findMany({ where: { code: { in: codes } } });
    await db.rolePermission.deleteMany({ where: { role } });
    for (const permission of permissions) await db.rolePermission.create({ data: { role, permissionId: permission.id } });
  }
  await prisma.organization.upsert({ where: { id: ids.organization }, update: { name: "Clinique Atlas", type: "HOSPITAL" }, create: { id: ids.organization, name: "Clinique Atlas", type: "HOSPITAL" } });
  await prisma.user.upsert({ where: { id: ids.doctorUser }, update: { displayName: "Dr Youssef Amrani", passwordHash: passwordHash("Medecin123!") }, create: { id: ids.doctorUser, email: "medecin@maclinique.local", displayName: "Dr Youssef Amrani", passwordHash: passwordHash("Medecin123!") } });
  await prisma.doctor.upsert({ where: { id: ids.doctor }, update: { userId: ids.doctorUser, specialty: "Médecine générale" }, create: { id: ids.doctor, userId: ids.doctorUser, specialty: "Médecine générale" } });
  await prisma.organizationMember.upsert({ where: { organizationId_userId_role: { organizationId: ids.organization, userId: ids.doctorUser, role: "DOCTOR" } }, update: { active: true }, create: { organizationId: ids.organization, userId: ids.doctorUser, role: "DOCTOR" } });
  await prisma.department.upsert({ where: { id: ids.department }, update: { name: "Médecine générale" }, create: { id: ids.department, organizationId: ids.organization, name: "Médecine générale" } });
  await prisma.room.upsert({ where: { id: ids.consultationRoom }, update: { code: "CONS-001", name: "Salle de consultation 1", type: "CONSULTATION", isOperatingRoom: false, isActive: true }, create: { id: ids.consultationRoom, organizationId: ids.organization, code: "CONS-001", name: "Salle de consultation 1", type: "CONSULTATION", isOperatingRoom: false, isActive: true } });
  await prisma.room.upsert({ where: { id: ids.operationRoom }, update: { code: "OP-001", name: "Bloc opératoire 1", type: "OPERATION", isOperatingRoom: true, isActive: true }, create: { id: ids.operationRoom, organizationId: ids.organization, code: "OP-001", name: "Bloc opératoire 1", type: "OPERATION", isOperatingRoom: true, isActive: true } });
  await prisma.user.upsert({ where: { id: ids.adminUser }, update: { displayName: "Administrateur MaClinique", passwordHash: passwordHash("Admin123!"), isPlatformAdmin: true }, create: { id: ids.adminUser, email: "admin@maclinique.local", displayName: "Administrateur MaClinique", passwordHash: passwordHash("Admin123!"), isPlatformAdmin: true } });
  await prisma.user.upsert({ where: { id: ids.organizationAdminUser }, update: { displayName: "Administrateur Clinique Atlas", passwordHash: passwordHash("HopitalAdmin123!") }, create: { id: ids.organizationAdminUser, email: "admin.hopital@maclinique.local", displayName: "Administrateur Clinique Atlas", passwordHash: passwordHash("HopitalAdmin123!") } });
  await prisma.organizationMember.upsert({ where: { organizationId_userId_role: { organizationId: ids.organization, userId: ids.organizationAdminUser, role: "ADMIN" } }, update: { active: true }, create: { organizationId: ids.organization, userId: ids.organizationAdminUser, role: "ADMIN" } });
  console.log("Comptes créés : medecin@maclinique.local / Medecin123! ; admin@maclinique.local / Admin123!");
}

main().finally(() => prisma.$disconnect());
