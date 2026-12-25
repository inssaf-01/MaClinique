import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/auth/passwords";

const prisma = new PrismaClient();
const ids = {
  organization: "11111111-1111-4111-8111-111111111111",
  countryMorocco: "10000000-0000-4000-8000-000000000001",
  countryFrance: "10000000-0000-4000-8000-000000000002",
  countrySpain: "10000000-0000-4000-8000-000000000003",
  countryBelgium: "10000000-0000-4000-8000-000000000004",
  doctorUser: "22222222-2222-4222-8222-222222222222",
  doctor: "33333333-3333-4333-8333-333333333333",
  department: "44444444-4444-4444-8444-444444444444",
  consultationRoom: "55555555-5555-4555-8555-555555555555",
  operationRoom: "66666666-6666-4666-8666-666666666666",
  adminUser: "77777777-7777-4777-8777-777777777777",
  organizationAdminUser: "88888888-8888-4888-8888-888888888888",
  assistantDoctorUser: "22222222-2222-4222-8222-222222222223",
  assistantDoctor: "33333333-3333-4333-8333-333333333334",
  secondAssistantDoctorUser: "22222222-2222-4222-8222-222222222224",
  secondAssistantDoctor: "33333333-3333-4333-8333-333333333335",
  nurseUser: "22222222-2222-4222-8222-222222222225",
  nurse: "33333333-3333-4333-8333-333333333336",
  secondNurseUser: "22222222-2222-4222-8222-222222222226",
  secondNurse: "33333333-3333-4333-8333-333333333337",
};

const rolePermissionCodes: Record<string, string[]> = {
  ORGANIZATION_ADMIN: ["documents:read", "documents:write", "staff:read", "staff:write", "organization:settings"],
  CABINET_ADMIN: ["patients:read", "patients:write", "appointments:read", "appointments:write", "medical-records:read", "medical-records:write", "consultations:read", "consultations:write", "documents:read", "documents:write", "prescriptions:read", "prescriptions:write", "operative-records:read", "operative-records:write", "operations:read", "operations:write", "staff:read", "staff:write"],
  DOCTOR: ["patients:read", "patients:write", "appointments:read", "appointments:write", "medical-records:read", "medical-records:write", "consultations:read", "consultations:write", "documents:read", "documents:write", "prescriptions:write", "operative-records:read", "operative-records:write", "operations:read", "operations:write", "stock:read"],
  NURSE: ["patients:read", "appointments:read", "operations:read"],
  SECRETARY: ["patients:read", "patients:write", "appointments:read", "appointments:write", "stock:read"],
  PATIENT: [],
};

async function main() {
  const db = prisma as any;
  const permissionRows = [
    ["patients:read", "Patients — lecture"], ["patients:write", "Patients — modification"], ["appointments:read", "Rendez-vous — lecture"], ["appointments:write", "Rendez-vous — modification"], ["medical-records:read", "Dossiers médicaux — lecture"], ["medical-records:write", "Dossiers médicaux — modification"], ["consultations:read", "Notes médicales — lecture"], ["consultations:write", "Notes médicales — modification"], ["prescriptions:write", "Ordonnances — modification"], ["operative-records:read", "Dossiers opératoires — lecture"], ["operative-records:write", "Dossiers opératoires — modification"], ["operations:read", "Opérations — lecture"], ["operations:write", "Opérations — modification"], ["stock:read", "Stocks — lecture"], ["stock:write", "Stocks — modification"], ["staff:read", "Professionnels — lecture"], ["staff:write", "Professionnels — modification"], ["organization:settings", "Paramètres établissement"],
  ] as const;
  const parameterRows = [
    ["APPOINTMENT_TYPE", "CONSULTATION", "Consultation"], ["APPOINTMENT_TYPE", "OPERATION", "Opération"], ["APPOINTMENT_TYPE", "FOLLOW_UP", "Suivi"], ["APPOINTMENT_TYPE", "CONTROL", "Contrôle"], ["APPOINTMENT_TYPE", "URGENT", "Urgence"], ["APPOINTMENT_TYPE", "REMOTE", "Téléconsultation"],
    ["ROOM_TYPE", "CONSULTATION", "Salle de consultation"], ["ROOM_TYPE", "LABORATORY", "Laboratoire"], ["ROOM_TYPE", "OPERATING", "Bloc opératoire"], ["ROOM_TYPE", "EMERGENCY", "Urgences"],
    ["SERVICE_TYPE", "GENERAL_MEDICINE", "Médecine générale"], ["SERVICE_TYPE", "SURGERY", "Chirurgie"], ["SERVICE_TYPE", "NURSING", "Soins infirmiers"],
    ["DOCUMENT_TYPE", "PRESCRIPTION", "Ordonnance"], ["DOCUMENT_TYPE", "RESULT", "Résultat d’examen"], ["DOCUMENT_TYPE", "REPORT", "Compte rendu"], ["DOCUMENT_TYPE", "IMAGE", "Image médicale"], ["DOCUMENT_TYPE", "SCAN", "Scanner"], ["DOCUMENT_TYPE", "OTHER", "Autre"],
    ["PATIENT_IDENTIFIER_TYPE", "CIN", "CIN"], ["PATIENT_IDENTIFIER_TYPE", "PASSPORT", "Passeport"],
    ["BLOOD_GROUP", "A_POSITIVE", "A+"], ["BLOOD_GROUP", "A_NEGATIVE", "A-"], ["BLOOD_GROUP", "B_POSITIVE", "B+"], ["BLOOD_GROUP", "B_NEGATIVE", "B-"], ["BLOOD_GROUP", "AB_POSITIVE", "AB+"], ["BLOOD_GROUP", "AB_NEGATIVE", "AB-"], ["BLOOD_GROUP", "O_POSITIVE", "O+"], ["BLOOD_GROUP", "O_NEGATIVE", "O-"],
    ["DOSAGE_UNIT", "TABLET", "Comprimé"], ["DOSAGE_UNIT", "CAPSULE", "Gélule"], ["DOSAGE_UNIT", "SPOON", "Cuillère"], ["DOSAGE_UNIT", "AMPOULE", "Ampoule"], ["DOSAGE_UNIT", "DOSE", "Dose"],
    ["PRESCRIPTION_FREQUENCY", "ONCE_DAILY", "1 fois par jour"], ["PRESCRIPTION_FREQUENCY", "TWICE_DAILY", "2 fois par jour"], ["PRESCRIPTION_FREQUENCY", "THREE_DAILY", "3 fois par jour"], ["PRESCRIPTION_FREQUENCY", "EVERY_8_HOURS", "Toutes les 8 heures"], ["PRESCRIPTION_FREQUENCY", "AS_NEEDED", "Au besoin"],
    ["PRESCRIPTION_DURATION", "ONE_DAY", "1 jour"], ["PRESCRIPTION_DURATION", "THREE_DAYS", "3 jours"], ["PRESCRIPTION_DURATION", "FIVE_DAYS", "5 jours"], ["PRESCRIPTION_DURATION", "SEVEN_DAYS", "7 jours"], ["PRESCRIPTION_DURATION", "FIFTEEN_DAYS", "15 jours"], ["PRESCRIPTION_DURATION", "ONE_MONTH", "1 mois"],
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
  const countries = [
    [ids.countryMorocco, "MA", "Maroc"],
    [ids.countryFrance, "FR", "France"],
    [ids.countrySpain, "ES", "Espagne"],
    [ids.countryBelgium, "BE", "Belgique"],
  ] as const;
  for (const [id, code, name] of countries) {
    await (db.country as any).upsert({ where: { id }, update: { code, name, isActive: true }, create: { id, code, name, isActive: true } });
  }
  // Clinique Atlas est volontairement internationale dans les données de démo.
  const demoOrganization = { name: "Clinique Atlas", type: "HOSPITAL" as const, countries: {
    createMany: { data: [ids.countryMorocco, ids.countryFrance, ids.countrySpain].map((countryId) => ({ countryId })), skipDuplicates: true },
  } };
  await prisma.organization.upsert({ where: { id: ids.organization }, update: demoOrganization, create: { id: ids.organization, ...demoOrganization } });
  await prisma.user.upsert({ where: { id: ids.doctorUser }, update: {}, create: { id: ids.doctorUser, email: "medecin@maclinique.local", displayName: "Dr Youssef Amrani", passwordHash: await hashPassword("Medecin123!") } });
  await prisma.doctor.upsert({ where: { id: ids.doctor }, update: { userId: ids.doctorUser, specialty: "Médecine générale" }, create: { id: ids.doctor, userId: ids.doctorUser, specialty: "Médecine générale" } });
  await prisma.organizationMember.upsert({ where: { organizationId_userId_role: { organizationId: ids.organization, userId: ids.doctorUser, role: "DOCTOR" } }, update: { active: true }, create: { organizationId: ids.organization, userId: ids.doctorUser, role: "DOCTOR" } });
  await prisma.department.upsert({ where: { id: ids.department }, update: { name: "Médecine générale" }, create: { id: ids.department, organizationId: ids.organization, name: "Médecine générale" } });
  await prisma.room.upsert({ where: { id: ids.consultationRoom }, update: { code: "CONS-001", name: "Salle de consultation 1", type: "CONSULTATION", isOperatingRoom: false, isActive: true }, create: { id: ids.consultationRoom, organizationId: ids.organization, code: "CONS-001", name: "Salle de consultation 1", type: "CONSULTATION", isOperatingRoom: false, isActive: true } });
  await prisma.room.upsert({ where: { id: ids.operationRoom }, update: { code: "OP-001", name: "Bloc opératoire 1", type: "OPERATION", isOperatingRoom: true, isActive: true }, create: { id: ids.operationRoom, organizationId: ids.organization, code: "OP-001", name: "Bloc opératoire 1", type: "OPERATION", isOperatingRoom: true, isActive: true } });

  // Stock de démonstration : articles, lots, quantités initiales et mouvements.
  const stockItems = [
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000030001", "Gants nitrile", "CONSUMABLE", "boîte", true],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000030002", "Seringues 5 ml", "CONSUMABLE", "boîte", true],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000030003", "Oxymètre de pouls", "DEVICE", "pièce", false],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000030004", "Kit petite chirurgie", "INSTRUMENT", "kit", true],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000030005", "Compresses stériles", "CONSUMABLE", "paquet", true],
  ] as const;
  for (const [id, name, type, unit, trackLot] of stockItems) {
    await prisma.inventoryItem.upsert({ where: { id }, update: { name, type, unit, trackLot }, create: { id, organizationId: ids.organization, name, type, unit, trackLot } });
  }
  const stockLots = [
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000031001", stockItems[0][0], "GN-2026-01", "2028-01-31", "120"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000031002", stockItems[1][0], "SER-2026-02", "2029-02-28", "80"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000031003", stockItems[2][0], null, null, "6"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000031004", stockItems[3][0], "KPC-2026-01", "2030-12-31", "12"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000031005", stockItems[4][0], "CMP-2026-03", "2028-03-31", "45"],
  ] as const;
  for (const [id, inventoryItemId, lotNumber, expiresAt, quantity] of stockLots) {
    await prisma.stockLot.upsert({ where: { id }, update: { inventoryItemId, lotNumber, expiresAt: expiresAt ? new Date(`${expiresAt}T00:00:00Z`) : null, quantity }, create: { id, inventoryItemId, lotNumber, expiresAt: expiresAt ? new Date(`${expiresAt}T00:00:00Z`) : null, quantity } });
    const movementId = `${id.slice(0, -1)}1`;
    await prisma.stockMovement.upsert({ where: { id: movementId }, update: { stockLotId: id, type: "INBOUND", quantity, reason: "Stock initial" }, create: { id: movementId, stockLotId: id, type: "INBOUND", quantity, reason: "Stock initial" } });
  }
  await prisma.user.upsert({ where: { id: ids.adminUser }, update: { isPlatformAdmin: true }, create: { id: ids.adminUser, email: "admin@maclinique.local", displayName: "Administrateur MaClinique", passwordHash: await hashPassword("Admin123!"), isPlatformAdmin: true } });
  await prisma.user.upsert({ where: { id: ids.organizationAdminUser }, update: {}, create: { id: ids.organizationAdminUser, email: "admin.hopital@maclinique.local", displayName: "Administrateur Clinique Atlas", passwordHash: await hashPassword("HopitalAdmin123!") } });
  await prisma.organizationMember.upsert({ where: { organizationId_userId_role: { organizationId: ids.organization, userId: ids.organizationAdminUser, role: "ADMIN" } }, update: { active: true }, create: { organizationId: ids.organization, userId: ids.organizationAdminUser, role: "ADMIN" } });

  const additionalDoctors = [
    [ids.assistantDoctorUser, ids.assistantDoctor, "Dr Salma El Idrissi", "salma.elidrissi@maclinique.local", "Cardiologie", "SalmaMedecin123!"],
    [ids.secondAssistantDoctorUser, ids.secondAssistantDoctor, "Dr Karim Bennani", "karim.bennani@maclinique.local", "Chirurgie", "KarimMedecin123!"],
  ] as const;
  for (const [userId, doctorId, displayName, email, specialty, password] of additionalDoctors) {
    await prisma.user.upsert({ where: { id: userId }, update: {}, create: { id: userId, email, displayName, passwordHash: await hashPassword(password) } });
    await prisma.doctor.upsert({ where: { id: doctorId }, update: { userId, specialty }, create: { id: doctorId, userId, specialty } });
    await prisma.organizationMember.upsert({ where: { organizationId_userId_role: { organizationId: ids.organization, userId, role: "DOCTOR" } }, update: { active: true }, create: { organizationId: ids.organization, userId, role: "DOCTOR" } });
  }
  const additionalNurses = [
    [ids.nurseUser, ids.nurse, "Infirmière Leïla Alaoui", "leila.alaoui@maclinique.local", "Bloc opératoire", "LeilaInfirmier123!"],
    [ids.secondNurseUser, ids.secondNurse, "Infirmier Adam Tazi", "adam.tazi@maclinique.local", "Anesthésie", "AdamInfirmier123!"],
  ] as const;
  for (const [userId, nurseId, displayName, email, department, password] of additionalNurses) {
    await prisma.user.upsert({ where: { id: userId }, update: {}, create: { id: userId, email, displayName, passwordHash: await hashPassword(password) } });
    await prisma.nurse.upsert({ where: { id: nurseId }, update: { userId, department }, create: { id: nurseId, userId, department } });
    await prisma.organizationMember.upsert({ where: { organizationId_userId_role: { organizationId: ids.organization, userId, role: "NURSE" } }, update: { active: true }, create: { organizationId: ids.organization, userId, role: "NURSE" } });
  }

  // Jeu de données de démonstration rattaché au médecin de test.
  const demoPatients = [
    ["90000000-0000-4000-8000-000000000001", "Amine", "Fatouaki", "MC-DEMO-001", "0600000001"],
    ["90000000-0000-4000-8000-000000000002", "Selma", "Youssri", "MC-DEMO-002", "0600000002"],
    ["90000000-0000-4000-8000-000000000003", "Nadia", "Bennani", "MC-DEMO-003", "0600000003"],
    ["90000000-0000-4000-8000-000000000004", "Omar", "El Idrissi", "MC-DEMO-004", "0600000004"],
    ["90000000-0000-4000-8000-000000000005", "Leïla", "Alaoui", "MC-DEMO-005", "0600000005"],
    ["90000000-0000-4000-8000-000000000006", "Yassine", "Tazi", "MC-DEMO-006", "0600000006"],
    ["90000000-0000-4000-8000-000000000007", "Sara", "Naciri", "MC-DEMO-007", "0600000007"],
    ["90000000-0000-4000-8000-000000000008", "Hicham", "Berrada", "MC-DEMO-008", "0600000008"],
  ] as const;
  for (const [id, firstName, lastName, cin, phone] of demoPatients) {
    await prisma.patient.upsert({ where: { id }, update: { firstName, lastName, cin, phone }, create: { id, firstName, lastName, cin, phone, dateOfBirth: new Date("1988-05-15T00:00:00.000Z") } });
    await prisma.patientOrganization.upsert({ where: { patientId_organizationId: { patientId: id, organizationId: ids.organization } }, update: {}, create: { patientId: id, organizationId: ids.organization } });
    await prisma.medicalRecord.upsert({ where: { organizationId_patientId_doctorId: { organizationId: ids.organization, patientId: id, doctorId: ids.doctor } }, update: {}, create: { organizationId: ids.organization, patientId: id, doctorId: ids.doctor } });
  }

  // Patient de test avec carte de séjour pour vérifier l'affichage de l'identité.
  const residencePatient = { id: "90000000-0000-4000-8000-000000000009", firstName: "Nour", lastName: "El Amrani", passportCode: "MA-P99882", phone: "0600000009" };
  await prisma.patient.upsert({
    where: { id: residencePatient.id },
    update: { firstName: residencePatient.firstName, lastName: residencePatient.lastName, cin: null, passportCode: residencePatient.passportCode, phone: residencePatient.phone },
    create: { id: residencePatient.id, firstName: residencePatient.firstName, lastName: residencePatient.lastName, cin: null, passportCode: residencePatient.passportCode, phone: residencePatient.phone, dateOfBirth: new Date("1992-09-21T00:00:00.000Z") },
  });
  await prisma.patientOrganization.upsert({ where: { patientId_organizationId: { patientId: residencePatient.id, organizationId: ids.organization } }, update: {}, create: { patientId: residencePatient.id, organizationId: ids.organization } });
  await prisma.medicalRecord.upsert({ where: { organizationId_patientId_doctorId: { organizationId: ids.organization, patientId: residencePatient.id, doctorId: ids.doctor } }, update: {}, create: { organizationId: ids.organization, patientId: residencePatient.id, doctorId: ids.doctor } });

  const demoAppointments = [
    ["91000000-0000-4000-8000-000000000001", demoPatients[0][0], "2026-12-10T09:00:00.000Z", "2026-12-10T09:30:00.000Z", "PLANNED", "CONSULTATION", "Première consultation"],
    ["91000000-0000-4000-8000-000000000002", demoPatients[1][0], "2026-12-10T10:00:00.000Z", "2026-12-10T10:30:00.000Z", "CONFIRMED", "FOLLOW_UP", "Suivi tension artérielle"],
    ["91000000-0000-4000-8000-000000000003", demoPatients[2][0], "2026-12-10T11:00:00.000Z", "2026-12-10T11:30:00.000Z", "ARRIVED", "CONTROL", "Contrôle annuel"],
    ["91000000-0000-4000-8000-000000000004", demoPatients[3][0], "2026-12-10T14:00:00.000Z", "2026-12-10T14:30:00.000Z", "PLANNED", "CONSULTATION", "Douleurs abdominales"],
    ["91000000-0000-4000-8000-000000000005", demoPatients[4][0], "2026-12-11T09:30:00.000Z", "2026-12-11T10:00:00.000Z", "CONFIRMED", "URGENT", "Résultat d’analyse à revoir"],
    ["91000000-0000-4000-8000-000000000006", demoPatients[5][0], "2026-12-11T11:00:00.000Z", "2026-12-11T12:30:00.000Z", "PLANNED", "OPERATION", "Intervention du genou"],
    ["91000000-0000-4000-8000-000000000007", demoPatients[6][0], "2026-12-12T10:30:00.000Z", "2026-12-12T12:00:00.000Z", "CONFIRMED", "OPERATION", "Chirurgie ambulatoire"],
    ["91000000-0000-4000-8000-000000000008", demoPatients[7][0], "2026-12-15T15:00:00.000Z", "2026-12-15T15:30:00.000Z", "PLANNED", "CONSULTATION", "Bilan de santé"],
    ["91000000-0000-4000-8000-000000000009", demoPatients[0][0], "2026-12-10T16:00:00.000Z", "2026-12-10T16:30:00.000Z", "ARRIVED", "URGENT", "Douleur aiguë à évaluer"],
    ["91000000-0000-4000-8000-000000000010", demoPatients[1][0], "2026-12-11T11:00:00.000Z", "2026-12-11T11:30:00.000Z", "CONFIRMED", "CONSULTATION", "Consultation de suivi"],
    ["91000000-0000-4000-8000-000000000011", demoPatients[2][0], "2026-12-11T13:00:00.000Z", "2026-12-11T13:30:00.000Z", "PLANNED", "REMOTE", "Téléconsultation de résultats"],
    ["91000000-0000-4000-8000-000000000012", demoPatients[3][0], "2026-12-12T09:00:00.000Z", "2026-12-12T09:30:00.000Z", "PLANNED", "URGENT", "Fièvre persistante"],
    ["91000000-0000-4000-8000-000000000013", demoPatients[4][0], "2026-12-12T14:00:00.000Z", "2026-12-12T14:30:00.000Z", "CONFIRMED", "FOLLOW_UP", "Suivi post-traitement"],
    ["91000000-0000-4000-8000-000000000014", demoPatients[5][0], "2026-12-13T08:30:00.000Z", "2026-12-13T10:00:00.000Z", "PLANNED", "OPERATION", "Arthroscopie du genou"],
    ["91000000-0000-4000-8000-000000000015", demoPatients[6][0], "2026-12-14T11:00:00.000Z", "2026-12-14T12:00:00.000Z", "CONFIRMED", "OPERATION", "Chirurgie ambulatoire"],
    ["91000000-0000-4000-8000-000000000016", demoPatients[7][0], "2026-12-15T09:00:00.000Z", "2026-12-15T09:30:00.000Z", "COMPLETED", "CONTROL", "Contrôle de cicatrice"],
    ["91000000-0000-4000-8000-000000000017", demoPatients[0][0], "2026-12-16T10:00:00.000Z", "2026-12-16T10:30:00.000Z", "PLANNED", "OTHER", "Échange avec le patient"],
    ["91000000-0000-4000-8000-000000000018", demoPatients[2][0], "2026-12-17T15:00:00.000Z", "2026-12-17T15:30:00.000Z", "ARRIVED", "URGENT", "Résultats à interpréter rapidement"],
    ["91000000-0000-4000-8000-000000000019", demoPatients[0][0], "2026-12-18T10:00:00.000Z", "2026-12-18T11:30:00.000Z", "PLANNED", "OPERATION", "Petite intervention programmée"],
    ["91000000-0000-4000-8000-000000000020", demoPatients[3][0], "2026-12-09T08:30:00.000Z", "2026-12-09T09:00:00.000Z", "COMPLETED", "CONSULTATION", "Consultation initiale — douleurs lombaires"],
    ["91000000-0000-4000-8000-000000000021", demoPatients[3][0], "2026-12-12T09:30:00.000Z", "2026-12-12T10:00:00.000Z", "CONFIRMED", "CONTROL", "Contrôle des résultats"],
    ["91000000-0000-4000-8000-000000000022", demoPatients[3][0], "2026-12-15T13:00:00.000Z", "2026-12-15T14:30:00.000Z", "PLANNED", "OPERATION", "Exérèse ambulatoire"],
  ] as const;
  for (const [id, patientId, startsAt, endsAt, status, type, reason] of demoAppointments) {
    const medicalRecord = await prisma.medicalRecord.findUniqueOrThrow({ where: { organizationId_patientId_doctorId: { organizationId: ids.organization, patientId, doctorId: ids.doctor } } });
    await prisma.appointment.upsert({ where: { id }, update: { patientId, doctorId: ids.doctor, medicalRecordId: medicalRecord.id, roomId: type === "OPERATION" ? ids.operationRoom : ids.consultationRoom, startsAt: new Date(startsAt), endsAt: new Date(endsAt), status, type, reason }, create: { id, organizationId: ids.organization, patientId, doctorId: ids.doctor, medicalRecordId: medicalRecord.id, roomId: type === "OPERATION" ? ids.operationRoom : ids.consultationRoom, startsAt: new Date(startsAt), endsAt: new Date(endsAt), status, type, reason } });
  }

  // Cas supplémentaires pour tester l’historique, les statuts et les opérations d’Omar El Idrissi.
  const extraOmarAppointments = [
    ["91000000-0000-4000-8000-000000000023", demoPatients[3][0], "2026-12-05T08:30:00.000Z", "2026-12-05T09:00:00.000Z", "COMPLETED", "CONSULTATION", "Consultation de suivi — bilan complet"],
    ["91000000-0000-4000-8000-000000000024", demoPatients[3][0], "2026-12-06T10:00:00.000Z", "2026-12-06T10:30:00.000Z", "CANCELLED", "CONSULTATION", "Rendez-vous annulé par le patient"],
    ["91000000-0000-4000-8000-000000000025", demoPatients[3][0], "2026-12-07T14:00:00.000Z", "2026-12-07T14:30:00.000Z", "NO_SHOW", "CONTROL", "Patient absent au contrôle"],
    ["91000000-0000-4000-8000-000000000026", demoPatients[3][0], "2026-12-13T09:00:00.000Z", "2026-12-13T09:45:00.000Z", "ARRIVED", "FOLLOW_UP", "Suivi des résultats biologiques"],
    ["91000000-0000-4000-8000-000000000027", demoPatients[3][0], "2026-12-16T11:00:00.000Z", "2026-12-16T11:30:00.000Z", "CONFIRMED", "REMOTE", "Téléconsultation de contrôle"],
    ["91000000-0000-4000-8000-000000000028", demoPatients[3][0], "2026-12-20T15:00:00.000Z", "2026-12-20T16:30:00.000Z", "PLANNED", "OPERATION", "Révision cicatricielle"],
  ] as const;
  for (const [id, patientId, startsAt, endsAt, status, type, reason] of extraOmarAppointments) {
    const medicalRecord = await prisma.medicalRecord.findUniqueOrThrow({ where: { organizationId_patientId_doctorId: { organizationId: ids.organization, patientId, doctorId: ids.doctor } } });
    await prisma.appointment.upsert({ where: { id }, update: { patientId, doctorId: ids.doctor, medicalRecordId: medicalRecord.id, roomId: type === "OPERATION" ? ids.operationRoom : ids.consultationRoom, startsAt: new Date(startsAt), endsAt: new Date(endsAt), status, type, reason }, create: { id, organizationId: ids.organization, patientId, doctorId: ids.doctor, medicalRecordId: medicalRecord.id, roomId: type === "OPERATION" ? ids.operationRoom : ids.consultationRoom, startsAt: new Date(startsAt), endsAt: new Date(endsAt), status, type, reason } });
  }

  const notes = [
    ["92000000-0000-4000-8000-000000000001", demoPatients[0][0], demoAppointments[0][0], "Diagnostic initial", "Patient en bon état général. Contrôle recommandé dans trois mois.", true],
    ["92000000-0000-4000-8000-000000000002", demoPatients[1][0], demoAppointments[1][0], "Hypertension stabilisée", "Poursuite du traitement et mesure de la tension à domicile.", true],
    ["92000000-0000-4000-8000-000000000003", demoPatients[2][0], demoAppointments[2][0], "Bilan normal", "Aucun signe d’alerte. Prochain contrôle dans un an.", true],
    ["92000000-0000-4000-8000-000000000004", demoPatients[3][0], demoAppointments[3][0], "Douleurs abdominales à explorer", "Prescrire une échographie et revoir le patient avec les résultats.", false],
    ["92000000-0000-4000-8000-000000000005", demoPatients[3][0], demoAppointments[19][0], "Lombalgie mécanique", "Douleurs lombaires sans signe neurologique. Repos relatif et contrôle clinique.", true],
    ["92000000-0000-4000-8000-000000000006", demoPatients[3][0], demoAppointments[20][0], "Suivi des examens", "Résultats à revoir lors du prochain contrôle.", false],
  ] as const;
  for (const [id, patientId, appointmentId, diagnosis, notesText, validated] of notes) {
    const medicalRecord = await prisma.medicalRecord.findUniqueOrThrow({ where: { organizationId_patientId_doctorId: { organizationId: ids.organization, patientId, doctorId: ids.doctor } } });
    await prisma.consultation.upsert({ where: { id }, update: { patientId, doctorId: ids.doctor, appointmentId, medicalRecordId: medicalRecord.id, diagnosis, notes: notesText, status: validated ? "VALIDATED" : "DRAFT", validatedAt: validated ? new Date("2026-12-09T16:00:00.000Z") : null }, create: { id, organizationId: ids.organization, patientId, doctorId: ids.doctor, appointmentId, medicalRecordId: medicalRecord.id, diagnosis, notes: notesText, status: validated ? "VALIDATED" : "DRAFT", validatedAt: validated ? new Date("2026-12-09T16:00:00.000Z") : null } });
  }

  const extraOmarNotes = [
    ["92000000-0000-4000-8000-000000000007", demoPatients[3][0], extraOmarAppointments[0][0], "Bilan de suivi détaillé", "Le patient décrit une amélioration progressive des douleurs abdominales. L’examen clinique retrouve un abdomen souple, sans fièvre ni signe d’irritation péritonéale. Poursuite de la surveillance et contrôle biologique recommandé dans quinze jours.", true],
    ["92000000-0000-4000-8000-000000000008", demoPatients[3][0], extraOmarAppointments[2][0], "Absence au contrôle", "Le patient ne s’est pas présenté au rendez-vous programmé. Un message de rappel a été envoyé afin de proposer une nouvelle date et de vérifier l’évolution des symptômes.", false],
    ["92000000-0000-4000-8000-000000000009", demoPatients[3][0], extraOmarAppointments[3][0], "Résultats biologiques à surveiller", "Les résultats montrent une inflammation modérée en amélioration. Revoir les constantes, maintenir l’hydratation et réévaluer la douleur lors du prochain passage. Consulter rapidement en cas de fièvre persistante ou d’aggravation.", true],
    ["92000000-0000-4000-8000-000000000010", demoPatients[3][0], extraOmarAppointments[4][0], "Conseils préopératoires", "Le patient a reçu les consignes préopératoires : jeûne selon le protocole, arrêt des anti-inflammatoires non indispensables et présentation avec les examens récents. Consentement à confirmer avant l’intervention.", false],
  ] as const;
  for (const [id, patientId, appointmentId, diagnosis, notesText, validated] of extraOmarNotes) {
    const medicalRecord = await prisma.medicalRecord.findUniqueOrThrow({ where: { organizationId_patientId_doctorId: { organizationId: ids.organization, patientId, doctorId: ids.doctor } } });
    await prisma.consultation.upsert({ where: { id }, update: { patientId, doctorId: ids.doctor, appointmentId, medicalRecordId: medicalRecord.id, diagnosis, notes: notesText, status: validated ? "VALIDATED" : "DRAFT", validatedAt: validated ? new Date("2026-12-10T11:00:00.000Z") : null }, create: { id, organizationId: ids.organization, patientId, doctorId: ids.doctor, appointmentId, medicalRecordId: medicalRecord.id, diagnosis, notes: notesText, status: validated ? "VALIDATED" : "DRAFT", validatedAt: validated ? new Date("2026-12-10T11:00:00.000Z") : null } });
  }

  const demoMedications = [
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000040001", "Paracétamol", "Comprimé", "1 g"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000040002", "Amoxicilline", "Gélule", "500 mg"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000040003", "Ibuprofène", "Comprimé", "400 mg"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000040004", "Oméprazole", "Gélule", "20 mg"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000040005", "Vitamine D", "Gouttes", "1000 UI"],
    ["aaaaaaaa-aaaa-4aaa-8aaa-000000040006", "Diclofénac", "Comprimé", "50 mg"],
  ] as const;
  const medicationCountries = [ids.countryFrance, ids.countryFrance, ids.countryMorocco, ids.countrySpain, ids.countryBelgium, ids.countryMorocco];
  for (let index = 0; index < demoMedications.length; index += 1) {
    const [id, name, form, strength] = demoMedications[index];
    await (prisma.medication as any).upsert({ where: { id }, update: { name, form, strength, countryId: medicationCountries[index] }, create: { id, name, form, strength, countryId: medicationCountries[index] } });
  }
  const demoPrescriptions = [
    ["94000000-0000-4000-8000-000000000001", notes[0][0], demoAppointments[0][0], true, [[demoMedications[0][0], "1 comprimé", "Matin et soir", "5 jours", "Après le repas"]], null],
    ["94000000-0000-4000-8000-000000000002", notes[1][0], demoAppointments[1][0], true, [[demoMedications[1][0], "1 gélule", "Toutes les 8 heures", "7 jours", "Terminer la cure"] , [demoMedications[0][0], "1 comprimé", "Si douleur", "5 jours", "Ne pas dépasser 3 par jour"]], "Prendre après le repas et boire suffisamment."],
    ["94000000-0000-4000-8000-000000000003", notes[3][0], demoAppointments[3][0], false, [[demoMedications[2][0], "1 comprimé", "Après le repas", "3 jours", "Brouillon à valider"]], "Prévoir une radiographie si les douleurs persistent."],
    ["94000000-0000-4000-8000-000000000004", notes[4][0], demoAppointments[19][0], true, [[demoMedications[0][0], "1 comprimé", "2 fois/jour", "7 jours", "Après le repas"], [demoMedications[2][0], "1 comprimé", "Si besoin", "5 jours", "Ne pas dépasser 3 comprimés par jour"]], "Ordonnance de traitement symptomatique."],
    ["94000000-0000-4000-8000-000000000005", notes[4][0], demoAppointments[19][0], true, [[demoMedications[1][0], "1 gélule", "1 fois/jour", "7 jours", "Le matin"]], "Bilan biologique de contrôle à réaliser avant le prochain rendez-vous."],
    ["94000000-0000-4000-8000-000000000006", notes[5][0], demoAppointments[20][0], false, [[demoMedications[0][0], "1 comprimé", "Si douleur", "3 jours", "En attendant le contrôle"]], "Brouillon à confirmer après lecture des résultats."],
  ] as const;
  for (const [id, consultationId, appointmentId, validated, items, note] of demoPrescriptions) {
    await prisma.prescription.upsert({ where: { id }, update: { consultationId, appointmentId, validatedAt: validated ? new Date("2026-12-10T09:00:00.000Z") : null, note }, create: { id, consultationId, appointmentId, validatedAt: validated ? new Date("2026-12-10T09:00:00.000Z") : null, note } });
    await prisma.prescriptionItem.deleteMany({ where: { prescriptionId: id } });
    for (const [medicationId, dosage, frequency, duration, instructions] of items) await prisma.prescriptionItem.create({ data: { prescriptionId: id, medicationId, dosage, frequency, duration, instructions } });
  }

  const extraOmarPrescriptions = [
    ["94000000-0000-4000-8000-000000000007", extraOmarNotes[0][0], extraOmarAppointments[0][0], true, [[demoMedications[3][0], "1 gélule", "1 fois/jour", "15 jours", "Avant le petit-déjeuner"], [demoMedications[0][0], "1 comprimé", "Si douleur", "5 jours", "Maximum 3 par jour"]], "Traitement de fond et traitement symptomatique après le bilan."],
    ["94000000-0000-4000-8000-000000000008", extraOmarNotes[2][0], extraOmarAppointments[3][0], true, [[demoMedications[4][0], "20 gouttes", "1 fois/jour", "1 mois", "Le matin"], [demoMedications[2][0], "1 comprimé", "2 fois/jour", "7 jours", "Pendant les repas"], [demoMedications[3][0], "1 gélule", "1 fois/jour", "7 jours", "Le soir"]], "Ordonnance liée au contrôle biologique ; revoir les résultats avant renouvellement."],
    ["94000000-0000-4000-8000-000000000009", extraOmarNotes[3][0], extraOmarAppointments[4][0], false, [[demoMedications[5][0], "1 comprimé", "Si besoin", "3 jours", "Suspendre en cas de douleur gastrique"]], "Brouillon préopératoire à confirmer avec le médecin responsable."],
  ] as const;
  for (const [id, consultationId, appointmentId, validated, items, note] of extraOmarPrescriptions) {
    await prisma.prescription.upsert({ where: { id }, update: { consultationId, appointmentId, validatedAt: validated ? new Date("2026-12-10T12:00:00.000Z") : null, note }, create: { id, consultationId, appointmentId, validatedAt: validated ? new Date("2026-12-10T12:00:00.000Z") : null, note } });
    await prisma.prescriptionItem.deleteMany({ where: { prescriptionId: id } });
    for (const [medicationId, dosage, frequency, duration, instructions] of items) await prisma.prescriptionItem.create({ data: { prescriptionId: id, medicationId, dosage, frequency, duration, instructions } });
  }

  const demoOperations = [
    ["93000000-0000-4000-8000-000000000001", demoPatients[5][0], demoAppointments[5][0], "Intervention du genou", "2026-12-11T11:00:00.000Z", "2026-12-11T12:30:00.000Z", "PLANNED"],
    ["93000000-0000-4000-8000-000000000002", demoPatients[6][0], demoAppointments[6][0], "Chirurgie ambulatoire", "2026-12-12T10:30:00.000Z", "2026-12-12T12:00:00.000Z", "CONFIRMED"],
    ["93000000-0000-4000-8000-000000000003", demoPatients[5][0], demoAppointments[13][0], "Arthroscopie du genou", "2026-12-13T08:30:00.000Z", "2026-12-13T10:00:00.000Z", "PREPARATION"],
    ["93000000-0000-4000-8000-000000000004", demoPatients[6][0], demoAppointments[14][0], "Chirurgie ambulatoire", "2026-12-14T11:00:00.000Z", "2026-12-14T12:00:00.000Z", "IN_PROGRESS"],
    ["93000000-0000-4000-8000-000000000005", demoPatients[0][0], demoAppointments[18][0], "Petite intervention programmée", "2026-12-18T10:00:00.000Z", "2026-12-18T11:30:00.000Z", "PLANNED"],
    ["93000000-0000-4000-8000-000000000006", demoPatients[3][0], demoAppointments[21][0], "Exérèse ambulatoire", "2026-12-15T13:00:00.000Z", "2026-12-15T14:30:00.000Z", "PLANNED"],
  ] as const;
  for (const [id, patientId, appointmentId, title, scheduledStart, scheduledEnd, status] of demoOperations) {
    await prisma.operation.upsert({ where: { id }, update: { patientId, appointmentId, responsibleDoctorId: ids.doctor, departmentId: ids.department, roomId: ids.operationRoom, title, scheduledStart: new Date(scheduledStart), scheduledEnd: new Date(scheduledEnd), status }, create: { id, organizationId: ids.organization, patientId, appointmentId, responsibleDoctorId: ids.doctor, departmentId: ids.department, roomId: ids.operationRoom, title, scheduledStart: new Date(scheduledStart), scheduledEnd: new Date(scheduledEnd), status } });
  }
  const operationTeamRows = [
    [demoOperations[0][0], ids.assistantDoctor, "SURGEON"], [demoOperations[0][0], ids.nurse, "INSTRUMENT_NURSE"], [demoOperations[0][0], ids.secondNurse, "ANESTHESIA_NURSE"],
    [demoOperations[1][0], ids.assistantDoctor, "ASSISTANT"], [demoOperations[1][0], ids.secondAssistantDoctor, "ANESTHESIOLOGIST"], [demoOperations[1][0], ids.nurse, "CIRCULATING_NURSE"],
    [demoOperations[2][0], ids.secondAssistantDoctor, "SURGEON"], [demoOperations[2][0], ids.secondNurse, "INSTRUMENT_NURSE"], [demoOperations[2][0], ids.nurse, "CIRCULATING_NURSE"],
    [demoOperations[3][0], ids.assistantDoctor, "SURGEON"], [demoOperations[3][0], ids.secondAssistantDoctor, "ASSISTANT"], [demoOperations[3][0], ids.secondNurse, "ANESTHESIA_NURSE"],
    [demoOperations[4][0], ids.secondAssistantDoctor, "SURGEON"], [demoOperations[4][0], ids.nurse, "INSTRUMENT_NURSE"], [demoOperations[4][0], ids.secondNurse, "CIRCULATING_NURSE"],
    [demoOperations[5][0], ids.doctor, "SURGEON"], [demoOperations[5][0], ids.assistantDoctor, "ASSISTANT"], [demoOperations[5][0], ids.nurse, "CIRCULATING_NURSE"],
  ] as const;
  await prisma.operationTeam.deleteMany({ where: { operationId: { in: demoOperations.map(([id]) => id) } } });
  for (const [operationId, personId, role] of operationTeamRows) {
    const doctor = await prisma.doctor.findUnique({ where: { id: personId }, select: { id: true } });
    if (doctor) await prisma.operationTeam.create({ data: { operationId, doctorId: doctor.id, role } });
    else await prisma.operationTeam.create({ data: { operationId, nurseId: personId, role } });
  }

  const extraOmarOperations = [
    ["93000000-0000-4000-8000-000000000007", demoPatients[3][0], extraOmarAppointments[0][0], "Coelioscopie diagnostique", "2026-12-05T09:30:00.000Z", "2026-12-05T11:00:00.000Z", "COMPLETED", "Intervention terminée sans complication. Suites simples et consignes de surveillance remises."],
    ["93000000-0000-4000-8000-000000000008", demoPatients[3][0], extraOmarAppointments[5][0], "Révision cicatricielle", "2026-12-20T15:00:00.000Z", "2026-12-20T16:30:00.000Z", "CONFIRMED", null],
  ] as const;
  for (const [id, patientId, appointmentId, title, scheduledStart, scheduledEnd, status, report] of extraOmarOperations) {
    await prisma.operation.upsert({ where: { id }, update: { patientId, appointmentId, responsibleDoctorId: ids.doctor, departmentId: ids.department, roomId: ids.operationRoom, title, scheduledStart: new Date(scheduledStart), scheduledEnd: new Date(scheduledEnd), status, report }, create: { id, organizationId: ids.organization, patientId, appointmentId, responsibleDoctorId: ids.doctor, departmentId: ids.department, roomId: ids.operationRoom, title, scheduledStart: new Date(scheduledStart), scheduledEnd: new Date(scheduledEnd), status, report } });
    await prisma.operationTeam.deleteMany({ where: { operationId: id } });
    await prisma.operationTeam.create({ data: { operationId: id, doctorId: ids.doctor, role: "SURGEON" } });
    await prisma.operationTeam.create({ data: { operationId: id, nurseId: ids.nurse, role: "CIRCULATING_NURSE" } });
  }
  console.log("Comptes créés : medecin@maclinique.local / Medecin123! ; salma.elidrissi@maclinique.local / SalmaMedecin123! ; karim.bennani@maclinique.local / KarimMedecin123! ; leila.alaoui@maclinique.local / LeilaInfirmier123! ; adam.tazi@maclinique.local / AdamInfirmier123! ; admin@maclinique.local / Admin123! ; admin.hopital@maclinique.local / HopitalAdmin123!");
  console.log(`Données de démonstration : ${demoPatients.length + 1} patients, ${demoAppointments.length + extraOmarAppointments.length} rendez-vous, ${notes.length + extraOmarNotes.length} notes médicales, ${demoPrescriptions.length + extraOmarPrescriptions.length} ordonnances, ${demoOperations.length + extraOmarOperations.length} opérations.`);
}

main().finally(() => prisma.$disconnect());
