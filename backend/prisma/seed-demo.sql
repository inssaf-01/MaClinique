-- Données entièrement fictives pour la base locale MaClinique.
-- Exécuter le fichier entier dans pgAdmin après application des migrations Prisma.
-- Les créneaux prennent comme repère le jour du premier import.

BEGIN;

DO $demo$
DECLARE
    demo_day constant date := CURRENT_DATE;
    opened_at constant timestamp := (demo_day - 30) + TIME '09:00';
    clinic_id constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10001';

    youssef_user constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10011';
    salma_user constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10012';
    leila_user constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10013';
    adam_user constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10014';
    admin_user constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10015';
    secretary_user constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10016';
    doctor_youssef constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10021';
    doctor_salma constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10022';
    nurse_leila constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10023';
    nurse_adam constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10024';

    outpatient_department constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10031';
    surgery_department constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10032';
    room_one constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10041';
    room_two constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10042';
    operating_room_a constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10043';
    operating_room_b constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10044';

    patient_nadia constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10051';
    patient_karim constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10052';
    patient_sara constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10053';
    patient_omar constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10054';
    completed_appointment constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10061';
    ongoing_appointment constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10063';
    completed_consultation constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10071';
    draft_consultation constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10072';
    preoperative_consultation constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10073';
    validated_prescription constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10081';
    draft_prescription constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10082';

    medication_alpha constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10091';
    medication_beta constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10092';
    confirmed_operation constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10101';
    planned_operation constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10102';
    completed_operation constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10103';
    gloves constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10111';
    tray constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10112';
    gauze constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10113';
    glove_lot constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10121';
    tray_lot constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10122';
    gauze_lot constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10123';
    alpha_lot constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10124';
    beta_lot constant uuid := 'b5f31b3a-7ea8-4bb5-9e66-53265ce10125';
BEGIN
    -- Établissement, comptes et rôles
    INSERT INTO public."Organization" ("id", "name", "type", "createdAt", "updatedAt")
    VALUES (clinic_id, 'Clinique Atlas Démo', 'HOSPITAL', opened_at, opened_at)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."User" ("id", "email", "displayName", "createdAt", "updatedAt")
    VALUES
        (youssef_user, 'youssef@maclinique-demo.test', 'Dr Youssef Exemple', opened_at, opened_at),
        (salma_user, 'salma@maclinique-demo.test', 'Dre Salma Démo', opened_at, opened_at),
        (leila_user, 'leila@maclinique-demo.test', 'Leïla Exemple', opened_at, opened_at),
        (adam_user, 'adam@maclinique-demo.test', 'Adam Démo', opened_at, opened_at),
        (admin_user, 'admin@maclinique-demo.test', 'Meryem Exemple', opened_at, opened_at),
        (secretary_user, 'secretariat@maclinique-demo.test', 'Inès Démo', opened_at, opened_at)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."OrganizationMember" ("id", "organizationId", "userId", "role")
    VALUES
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10201', clinic_id, youssef_user, 'DOCTOR'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10202', clinic_id, salma_user, 'DOCTOR'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10203', clinic_id, leila_user, 'NURSE'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10204', clinic_id, adam_user, 'NURSE'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10205', clinic_id, admin_user, 'ADMIN'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10206', clinic_id, secretary_user, 'SECRETARY')
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."Doctor" ("id", "userId", "licenseNumber", "specialty")
    VALUES
        (doctor_youssef, youssef_user, 'MACLINIQUE-DEMO-MED-01', 'Chirurgie générale'),
        (doctor_salma, salma_user, 'MACLINIQUE-DEMO-MED-02', 'Chirurgie ambulatoire')
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."Nurse" ("id", "userId", "department")
    VALUES (nurse_leila, leila_user, 'Chirurgie'), (nurse_adam, adam_user, 'Chirurgie')
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."Department" ("id", "organizationId", "name")
    VALUES
        (outpatient_department, clinic_id, 'Consultations'),
        (surgery_department, clinic_id, 'Chirurgie')
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."Room" ("id", "organizationId", "name", "isOperatingRoom")
    VALUES
        (room_one, clinic_id, 'Salle 1', false),
        (room_two, clinic_id, 'Salle 2', false),
        (operating_room_a, clinic_id, 'Bloc A', true),
        (operating_room_b, clinic_id, 'Bloc B', true)
    ON CONFLICT ("id") DO NOTHING;

    -- Patients et références de dossier
    INSERT INTO public."Patient"
        ("id", "firstName", "lastName", "cin", "passportCode", "dateOfBirth", "createdAt", "updatedAt")
    VALUES
        (patient_nadia, 'Nadia', 'Exemple', 'MACLINIQUE-DEMO-CIN-01', NULL, DATE '1986-05-12', opened_at, opened_at),
        (patient_karim, 'Karim', 'Démo', 'MACLINIQUE-DEMO-CIN-02', NULL, DATE '1978-09-21', opened_at, opened_at),
        (patient_sara, 'Sara', 'Exemple', NULL, 'MACLINIQUE-DEMO-PASS-03', DATE '1993-04-05', opened_at, opened_at),
        (patient_omar, 'Omar', 'Démo', NULL, NULL, DATE '1980-11-18', opened_at, opened_at)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."PatientOrganization" ("id", "patientId", "organizationId", "reference")
    VALUES
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10211', patient_nadia, clinic_id, 'DEMO-001'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10212', patient_karim, clinic_id, 'DEMO-002'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10213', patient_sara, clinic_id, 'DEMO-003'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10214', patient_omar, clinic_id, 'DEMO-004')
    ON CONFLICT ("id") DO NOTHING;

    -- Agenda et consultations
    INSERT INTO public."Appointment"
        ("id", "organizationId", "patientId", "doctorId", "departmentId", "roomId", "startsAt", "endsAt", "status", "reason")
    VALUES
        (completed_appointment, clinic_id, patient_nadia, doctor_youssef, outpatient_department, room_one,
         (demo_day - 1) + TIME '08:30', (demo_day - 1) + TIME '09:00', 'COMPLETED', 'Visite de suivi fictive'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10062', clinic_id, patient_karim, doctor_salma, surgery_department, room_two,
         demo_day + TIME '09:15', demo_day + TIME '09:45', 'ARRIVED', 'Bilan préopératoire fictif'),
        (ongoing_appointment, clinic_id, patient_sara, doctor_youssef, outpatient_department, room_one,
         demo_day + TIME '10:00', demo_day + TIME '10:30', 'IN_CONSULTATION', 'Consultation générale fictive'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10064', clinic_id, patient_omar, doctor_salma, outpatient_department, room_two,
         demo_day + TIME '11:30', demo_day + TIME '12:00', 'CONFIRMED', 'Visite de contrôle fictive'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10065', clinic_id, patient_nadia, doctor_youssef, outpatient_department, room_one,
         demo_day + TIME '14:00', demo_day + TIME '14:30', 'PLANNED', 'Rendez-vous de suivi fictif'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10066', clinic_id, patient_karim, doctor_salma, outpatient_department, room_two,
         (demo_day - 3) + TIME '10:00', (demo_day - 3) + TIME '10:30', 'CANCELLED', 'Annulation de démonstration'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10067', clinic_id, patient_omar, doctor_youssef, outpatient_department, room_one,
         (demo_day - 2) + TIME '15:00', (demo_day - 2) + TIME '15:30', 'NO_SHOW', 'Absence de démonstration')
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."Consultation"
        ("id", "organizationId", "patientId", "doctorId", "appointmentId", "status", "notes", "diagnosis", "createdAt", "validatedAt")
    VALUES
        (completed_consultation, clinic_id, patient_nadia, doctor_youssef, completed_appointment, 'VALIDATED',
         'Dossier de suivi de démonstration.', 'Conclusion fictive', (demo_day - 1) + TIME '08:35', (demo_day - 1) + TIME '09:00'),
        (draft_consultation, clinic_id, patient_sara, doctor_youssef, ongoing_appointment, 'DRAFT',
         'Brouillon de démonstration.', NULL, demo_day + TIME '10:05', NULL),
        (preoperative_consultation, clinic_id, patient_karim, doctor_salma, NULL, 'VALIDATED',
         'Compte rendu préopératoire fictif.', 'Bilan fictif', (demo_day - 2) + TIME '11:00', (demo_day - 2) + TIME '11:30')
    ON CONFLICT ("id") DO NOTHING;

    -- Ordonnances et produits fictifs
    INSERT INTO public."Medication" ("id", "name", "form", "strength")
    VALUES
        (medication_alpha, 'Produit fictif Alpha', 'Comprimé de démonstration', 'Concentration de test A'),
        (medication_beta, 'Produit fictif Bêta', 'Solution de démonstration', 'Concentration de test B')
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."Prescription" ("id", "consultationId", "validatedAt")
    VALUES
        (validated_prescription, completed_consultation, (demo_day - 1) + TIME '09:00'),
        (draft_prescription, draft_consultation, NULL)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."PrescriptionItem"
        ("id", "prescriptionId", "medicationId", "freeText", "dosage", "frequency", "duration", "instructions")
    VALUES
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10221', validated_prescription, medication_alpha, NULL,
         'Valeur fictive', 'Fréquence fictive', 'Durée fictive', 'Ligne de démonstration'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10222', validated_prescription, NULL, 'Examen de contrôle fictif',
         NULL, NULL, NULL, 'Ligne de démonstration'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10223', draft_prescription, medication_beta, NULL,
         NULL, NULL, NULL, 'Brouillon de démonstration')
    ON CONFLICT ("id") DO NOTHING;

    -- Planning du bloc et équipes
    INSERT INTO public."Operation"
        ("id", "organizationId", "patientId", "consultationId", "responsibleDoctorId", "departmentId", "roomId",
         "title", "indication", "scheduledStart", "scheduledEnd", "actualStart", "actualEnd", "status", "report")
    VALUES
        (confirmed_operation, clinic_id, patient_karim, preoperative_consultation, doctor_salma, surgery_department, operating_room_a,
         'Intervention ambulatoire simulée', 'Cas de démonstration', (demo_day + 1) + TIME '09:15', (demo_day + 1) + TIME '10:30',
         NULL, NULL, 'CONFIRMED', NULL),
        (planned_operation, clinic_id, patient_omar, NULL, doctor_youssef, surgery_department, operating_room_b,
         'Intervention programmée fictive', 'Cas de démonstration', (demo_day + 2) + TIME '14:00', (demo_day + 2) + TIME '15:30',
         NULL, NULL, 'PLANNED', NULL),
        (completed_operation, clinic_id, patient_nadia, completed_consultation, doctor_youssef, surgery_department, operating_room_a,
         'Intervention clôturée fictive', 'Cas de démonstration', (demo_day - 1) + TIME '14:00', (demo_day - 1) + TIME '15:00',
         (demo_day - 1) + TIME '14:05', (demo_day - 1) + TIME '14:55', 'COMPLETED', 'Compte rendu entièrement fictif.')
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."OperationTeam" ("id", "operationId", "doctorId", "nurseId", "role", "joinedAt", "leftAt")
    VALUES
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10231', confirmed_operation, NULL, nurse_leila, 'INSTRUMENT_NURSE', NULL, NULL),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10232', confirmed_operation, doctor_youssef, NULL, 'SURGEON', NULL, NULL),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10233', planned_operation, NULL, nurse_adam, 'CIRCULATING_NURSE', NULL, NULL),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10234', completed_operation, NULL, nurse_leila, 'INSTRUMENT_NURSE',
         (demo_day - 1) + TIME '14:05', (demo_day - 1) + TIME '14:55'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10235', completed_operation, NULL, nurse_adam, 'CIRCULATING_NURSE',
         (demo_day - 1) + TIME '14:05', (demo_day - 1) + TIME '14:55')
    ON CONFLICT ("id") DO NOTHING;

    -- Inventaire, lots et consommations
    INSERT INTO public."InventoryItem" ("id", "organizationId", "name", "type", "unit", "trackLot")
    VALUES
        (gloves, clinic_id, 'Gants d’examen', 'CONSUMABLE', 'boîte', true),
        (tray, clinic_id, 'Plateau d’instruments', 'INSTRUMENT', 'pièce', false),
        (gauze, clinic_id, 'Compresses stériles', 'CONSUMABLE', 'paquet', true)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."StockLot" ("id", "inventoryItemId", "medicationId", "lotNumber", "expiresAt", "quantity")
    VALUES
        (glove_lot, gloves, NULL, 'DEMO-GANTS-01', demo_day + 180, 23),
        (tray_lot, tray, NULL, NULL, NULL, 5),
        (gauze_lot, gauze, NULL, 'DEMO-COMP-01', demo_day + 150, 37),
        (alpha_lot, NULL, medication_alpha, 'DEMO-ALPHA-01', demo_day + 120, 19),
        (beta_lot, NULL, medication_beta, 'DEMO-BETA-01', demo_day + 90, 28)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."OperationMaterial"
        ("id", "operationId", "inventoryItemId", "plannedQuantity", "usedQuantity", "stockLotId")
    VALUES
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10241', confirmed_operation, tray, 1, NULL, tray_lot),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10242', completed_operation, gloves, 1, 1, glove_lot),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10243', completed_operation, gauze, 3, 3, gauze_lot)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."OperationMedication"
        ("id", "operationId", "medicationId", "plannedQuantity", "administeredQty", "dosage", "route", "administeredAt", "stockLotId")
    VALUES
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10251', confirmed_operation, medication_beta, 2, NULL, NULL, NULL, NULL, beta_lot),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10252', completed_operation, medication_alpha, 1, 1, 'Valeur fictive',
         'Voie fictive', (demo_day - 1) + TIME '14:20', alpha_lot)
    ON CONFLICT ("id") DO NOTHING;

    INSERT INTO public."StockMovement" ("id", "stockLotId", "type", "quantity", "reason", "createdAt")
    VALUES
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10261', glove_lot, 'INBOUND', 24, 'Stock initial fictif', (demo_day - 7) + TIME '10:00'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10262', tray_lot, 'INBOUND', 6, 'Stock initial fictif', (demo_day - 7) + TIME '10:00'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10263', gauze_lot, 'INBOUND', 40, 'Stock initial fictif', (demo_day - 7) + TIME '10:00'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10264', alpha_lot, 'INBOUND', 20, 'Stock initial fictif', (demo_day - 7) + TIME '10:00'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10265', beta_lot, 'INBOUND', 30, 'Stock initial fictif', (demo_day - 7) + TIME '10:00'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10266', glove_lot, 'OUTBOUND', 1, 'Consommation simulée au bloc', (demo_day - 1) + TIME '14:55'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10267', gauze_lot, 'OUTBOUND', 3, 'Consommation simulée au bloc', (demo_day - 1) + TIME '14:55'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10268', alpha_lot, 'OUTBOUND', 1, 'Administration simulée au bloc', (demo_day - 1) + TIME '14:20'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10269', tray_lot, 'RESERVATION', 1, 'Réservation fictive pour le bloc A', demo_day + TIME '09:00'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10270', beta_lot, 'RESERVATION', 2, 'Réservation fictive pour le bloc A', demo_day + TIME '09:00')
    ON CONFLICT ("id") DO NOTHING;

    -- Historique d’activité
    INSERT INTO public."AuditEvent" ("id", "organizationId", "userId", "action", "entityType", "entityId", "createdAt")
    VALUES
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10271', clinic_id, admin_user, 'ORGANIZATION_CREATED', 'Organization', clinic_id::text, opened_at),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10272', clinic_id, secretary_user, 'PATIENT_CREATED', 'Patient', patient_nadia::text, opened_at),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10273', clinic_id, secretary_user, 'APPOINTMENT_CREATED', 'Appointment', completed_appointment::text,
         (demo_day - 4) + TIME '09:00'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10274', clinic_id, youssef_user, 'CONSULTATION_VALIDATED', 'Consultation', completed_consultation::text,
         (demo_day - 1) + TIME '09:00'),
        ('b5f31b3a-7ea8-4bb5-9e66-53265ce10275', clinic_id, youssef_user, 'OPERATION_COMPLETED', 'Operation', completed_operation::text,
         (demo_day - 1) + TIME '15:00')
    ON CONFLICT ("id") DO NOTHING;
END;
$demo$;

COMMIT;

-- Cet UUID permet aussi de configurer NEXT_PUBLIC_ORGANIZATION_ID.
SELECT "id" AS "organizationId", "name" AS "établissement"
FROM public."Organization"
WHERE "id" = 'b5f31b3a-7ea8-4bb5-9e66-53265ce10001';
