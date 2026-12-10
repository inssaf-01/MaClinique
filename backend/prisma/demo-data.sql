-- MaClinique : jeu de données de démonstration non destructif.
-- Exécuter dans la base MaClinique après les migrations Prisma.
-- Les mots de passe ci-dessous utilisent le format scrypt de l'application.
BEGIN;

INSERT INTO "Organization" (id, name, type, "isActive", "updatedAt") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Cabinet Al Amal', 'CABINET', true, CURRENT_TIMESTAMP),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Hôpital Ibn Sina', 'HOSPITAL', true, CURRENT_TIMESTAMP)
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Parameter" (id, category, code, label, description, "organizationId", "isActive", "sortOrder", "updatedAt") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000020001', 'APPOINTMENT_TYPE', 'CONSULTATION', 'Consultation', 'Rendez-vous médical', NULL, true, 1, CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000020002', 'APPOINTMENT_TYPE', 'OPERATION', 'Opération', 'Rendez-vous opératoire', NULL, true, 2, CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000020003', 'APPOINTMENT_TYPE', 'FOLLOW_UP', 'Suivi', 'Rendez-vous de suivi', NULL, true, 3, CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000020004', 'ROOM_TYPE', 'CONSULTATION', 'Salle de consultation', NULL, NULL, true, 1, CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000020005', 'ROOM_TYPE', 'OPERATING', 'Bloc opératoire', NULL, NULL, true, 2, CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000020006', 'SERVICE_TYPE', 'GENERAL_MEDICINE', 'Médecine générale', NULL, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true, 1, CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000020007', 'SERVICE_TYPE', 'SURGERY', 'Chirurgie', NULL, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true, 2, CURRENT_TIMESTAMP)
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Permission" (id, code, label, description) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000021001', 'patients:read', 'Patients — lecture', NULL),
('aaaaaaaa-aaaa-4aaa-8aaa-000000021002', 'patients:write', 'Patients — modification', NULL),
('aaaaaaaa-aaaa-4aaa-8aaa-000000021003', 'appointments:read', 'Rendez-vous — lecture', NULL),
('aaaaaaaa-aaaa-4aaa-8aaa-000000021004', 'appointments:write', 'Rendez-vous — modification', NULL),
('aaaaaaaa-aaaa-4aaa-8aaa-000000021005', 'medical-records:read', 'Dossiers médicaux — lecture', NULL),
('aaaaaaaa-aaaa-4aaa-8aaa-000000021006', 'consultations:write', 'Notes médicales — modification', NULL),
('aaaaaaaa-aaaa-4aaa-8aaa-000000021007', 'operations:write', 'Opérations — modification', NULL),
('aaaaaaaa-aaaa-4aaa-8aaa-000000021008', 'stock:read', 'Stocks — lecture', NULL)
ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label, "isActive" = true;
INSERT INTO "RolePermission" (id, role, "permissionId")
SELECT values_row.id, values_row.role, permission.id
FROM (VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022001'::uuid, 'ADMIN'::"OrganizationMemberRole", 'patients:read'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022002'::uuid, 'ADMIN'::"OrganizationMemberRole", 'patients:write'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022003'::uuid, 'ADMIN'::"OrganizationMemberRole", 'appointments:read'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022004'::uuid, 'ADMIN'::"OrganizationMemberRole", 'appointments:write'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022005'::uuid, 'DOCTOR'::"OrganizationMemberRole", 'patients:read'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022006'::uuid, 'DOCTOR'::"OrganizationMemberRole", 'medical-records:read'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022007'::uuid, 'DOCTOR'::"OrganizationMemberRole", 'consultations:write'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022008'::uuid, 'NURSE'::"OrganizationMemberRole", 'medical-records:read'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000022009'::uuid, 'NURSE'::"OrganizationMemberRole", 'stock:read')
) AS values_row(id, role, code)
JOIN "Permission" permission ON permission.code = values_row.code
ON CONFLICT (role, "permissionId") DO NOTHING;

INSERT INTO "User" (id, email, "displayName", "passwordHash", "isPlatformAdmin", "updatedAt") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'dr.nadia@maclinique.local', 'Dr Nadia El Mansouri', '00112233445566778899aabbccddeeff:8ad715f8e0dea83565e29ecca1c8982957fbfc40cfbeabde8a4d394f93427f9bd8ba8f72939f3c7a50b588dd21ee8939218aeea0df464d9a52f8d27d897e6cc3', false, CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'infirmier.amine@maclinique.local', 'Amine Benali', '00112233445566778899aabbccddeeff:88618c2fe9f53e17f56610d019f0c86adde0d0b3da526b339b56448ed34b6dfb4c4ffc4897452b8926723d807344a09bd7ed35861aaaba81a1b4f9093e59a8ee', false, CURRENT_TIMESTAMP),
('bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'admin.hopital2@maclinique.local', 'Administrateur Hôpital Ibn Sina', '00112233445566778899aabbccddeeff:1ff04be8a541bb6aae6a962b0e0bd23390e51cf5c9168738b4d89908db4a3f64fb7ba755fb44f9b2038f6b0fdae0660eb8cd6ea92c332afca5d1905837861327', false, CURRENT_TIMESTAMP)
ON CONFLICT (id) DO NOTHING;

INSERT INTO "OrganizationMember" (id, "organizationId", "userId", role, active) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'DOCTOR', true),
('aaaaaaaa-aaaa-4aaa-8aaa-000000000102', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'NURSE', true),
('bbbbbbbb-bbbb-4bbb-8bbb-000000000101', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001', 'ADMIN', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Doctor" (id, "userId", "licenseNumber", specialty) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000001001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'MED-2026-0042', 'Médecine générale')
ON CONFLICT (id) DO NOTHING;
INSERT INTO "Nurse" (id, "userId", department) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000002001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'Soins infirmiers')
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Department" (id, "organizationId", name) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000003001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Médecine générale'),
('bbbbbbbb-bbbb-4bbb-8bbb-000000003001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Chirurgie')
ON CONFLICT (id) DO NOTHING;
INSERT INTO "Room" (id, "organizationId", code, name, type, "isOperatingRoom", "isActive") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000004001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'CONS-001', 'Salle de consultation 1', 'CONSULTATION', false, true),
('aaaaaaaa-aaaa-4aaa-8aaa-000000004002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'OP-001', 'Bloc opératoire 1', 'OPERATING', true, true),
('bbbbbbbb-bbbb-4bbb-8bbb-000000004001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'CONS-001', 'Consultation chirurgie', 'CONSULTATION', false, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Patient" (id, "firstName", "lastName", cin, "passportCode", phone, "dateOfBirth", "updatedAt") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000005001', 'Amine', 'Fatouaki', 'AA111111', NULL, '0661837759', '1992-04-18', CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000005002', 'Selma', 'Youssri', NULL, 'MA-P99881', '0612345678', '1987-11-02', CURRENT_TIMESTAMP),
('bbbbbbbb-bbbb-4bbb-8bbb-000000005001', 'Hassan', 'Alaoui', 'BE222222', NULL, '0677889900', '1979-06-25', CURRENT_TIMESTAMP)
ON CONFLICT (id) DO NOTHING;
INSERT INTO "PatientOrganization" (id, "patientId", "organizationId", reference) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000006001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000005001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'PAT-0001'),
('aaaaaaaa-aaaa-4aaa-8aaa-000000006002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000005002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'PAT-0002'),
('bbbbbbbb-bbbb-4bbb-8bbb-000000006001', 'bbbbbbbb-bbbb-4bbb-8bbb-000000005001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'PAT-0001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO "MedicalRecord" (id, "organizationId", "patientId", "doctorId", "updatedAt") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000007001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000005001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000001001', CURRENT_TIMESTAMP),
('aaaaaaaa-aaaa-4aaa-8aaa-000000007002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000005002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000001001', CURRENT_TIMESTAMP)
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Appointment" (id, "organizationId", "patientId", "doctorId", "departmentId", "roomId", "startsAt", "endsAt", status, type, reason, description, "medicalRecordId") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000008001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000005001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000001001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000003001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004001', '2026-12-10 09:00:00+01', '2026-12-10 09:30:00+01', 'CONFIRMED', 'CONSULTATION', 'Contrôle annuel', 'Bilan général et tension artérielle', 'aaaaaaaa-aaaa-4aaa-8aaa-000000007001'),
('aaaaaaaa-aaaa-4aaa-8aaa-000000008002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000005002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000001001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000003001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004002', '2026-12-11 11:00:00+01', '2026-12-11 12:30:00+01', 'PLANNED', 'OPERATION', 'Intervention du pied', 'Préparation préopératoire', NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Consultation" (id, "organizationId", "patientId", "doctorId", "appointmentId", "medicalRecordId", status, notes, diagnosis, "validatedAt") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000009001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000005001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000001001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000008001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000007001', 'VALIDATED', 'Patient stable. Conseils hygiéno-diététiques.', 'Bilan normal', '2026-12-10 09:35:00+01')
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Operation" (id, "organizationId", "patientId", "appointmentId", "responsibleDoctorId", "departmentId", "roomId", title, indication, "scheduledStart", "scheduledEnd", status, report) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000010001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000005002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000008002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000001001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000003001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004002', 'Intervention du pied', 'Douleur persistante', '2026-12-11 11:00:00+01', '2026-12-11 12:30:00+01', 'PLANNED', NULL)
ON CONFLICT (id) DO NOTHING;
INSERT INTO "OperationTeam" (id, "operationId", "doctorId", role) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000011001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000010001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000001001', 'SURGEON'),
('aaaaaaaa-aaaa-4aaa-8aaa-000000011002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000010001', NULL, 'INSTRUMENT_NURSE')
ON CONFLICT (id) DO NOTHING;

INSERT INTO "Prescription" (id, "consultationId", "appointmentId", "validatedAt") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000012001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000009001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000008001', '2026-12-10 09:40:00+01')
ON CONFLICT (id) DO NOTHING;
INSERT INTO "Medication" (id, name, form, strength) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000013001', 'Paracétamol', 'Comprimé', '1 g'),
('aaaaaaaa-aaaa-4aaa-8aaa-000000013002', 'Amoxicilline', 'Gélule', '500 mg')
ON CONFLICT (id) DO NOTHING;
INSERT INTO "PrescriptionItem" (id, "prescriptionId", "medicationId", dosage, frequency, duration, instructions) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000014001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000012001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000013001', '1 comprimé', '3 fois par jour', '5 jours', 'Après les repas')
ON CONFLICT (id) DO NOTHING;

INSERT INTO "InventoryItem" (id, "organizationId", name, type, unit, "trackLot") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000015001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Gants stériles', 'CONSUMABLE', 'boîte', true),
('aaaaaaaa-aaaa-4aaa-8aaa-000000015002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Set de petite chirurgie', 'INSTRUMENT', 'pièce', false)
ON CONFLICT (id) DO NOTHING;
INSERT INTO "StockLot" (id, "inventoryItemId", "lotNumber", "expiresAt", quantity) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000016001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000015001', 'LOT-GS-26-01', '2028-01-31', 42),
('aaaaaaaa-aaaa-4aaa-8aaa-000000016002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000015002', NULL, NULL, 8)
ON CONFLICT (id) DO NOTHING;
INSERT INTO "StockMovement" (id, "stockLotId", type, quantity, reason) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000017001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000016001', 'INBOUND', 42, 'Stock initial'),
('aaaaaaaa-aaaa-4aaa-8aaa-000000017002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000016002', 'INBOUND', 8, 'Stock initial')
ON CONFLICT (id) DO NOTHING;
INSERT INTO "OperationMaterial" (id, "operationId", "inventoryItemId", "plannedQuantity", "usedQuantity", "stockLotId") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000018001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000010001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000015001', 2, NULL, 'aaaaaaaa-aaaa-4aaa-8aaa-000000016001')
ON CONFLICT (id) DO NOTHING;
INSERT INTO "OperationMedication" (id, "operationId", "medicationId", "plannedQuantity", dosage, route) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000019001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000010001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000013001', 2, '1 g', 'Orale')
ON CONFLICT (id) DO NOTHING;

INSERT INTO "AuditEvent" (id, "organizationId", "userId", action, "entityType", "entityId") VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-000000023001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'CREATE', 'Consultation', 'aaaaaaaa-aaaa-4aaa-8aaa-000000009001'),
('aaaaaaaa-aaaa-4aaa-8aaa-000000023002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'CREATE', 'Operation', 'aaaaaaaa-aaaa-4aaa-8aaa-000000010001')
ON CONFLICT (id) DO NOTHING;

COMMIT;
