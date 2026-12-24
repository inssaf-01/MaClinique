import {
  clinicDay, documentTypes, inventoryTypes, isClinicDay, normalizeSearch, stockBalance,
  type Appointment, type AppointmentStatus, type AppointmentType, type ClinicData, type Consultation,
  type DocumentReference, type InventoryItem, type Operation, type OperationStatus,
  type Patient, type ScheduleSlot,
} from "./model";

export class ClinicRuleError extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ClinicRuleError(message);
}

function replaceRecord<RecordType extends { id: string }>(records: RecordType[], record: RecordType) {
  return records.some(({ id }) => id === record.id)
    ? records.map((entry) => entry.id === record.id ? record : entry)
    : [...records, record];
}

function getRecord<RecordType extends { id: string }>(records: RecordType[], id: string) {
  const record = records.find((entry) => entry.id === id);
  check(record, "Cette fiche n’est plus disponible.");
  return record;
}

export function savePatient(data: ClinicData, id: string | undefined, input: Omit<Patient, "id">): ClinicData {
  const patient: Patient = {
    id: id ? getRecord(data.patients, id).id : crypto.randomUUID(),
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    dateOfBirth: input.dateOfBirth,
    phone: input.phone.trim(),
    bloodGroup: input.bloodGroup.trim().toUpperCase(),
    allergies: input.allergies.trim(),
    cin: input.cin.replace(/\s/g, "").toUpperCase(),
    passportCode: input.passportCode.replace(/\s/g, "").toUpperCase(),
  };

  check(patient.firstName && patient.lastName, "Renseignez le prénom et le nom du patient.");
  check(!patient.dateOfBirth || (isClinicDay(patient.dateOfBirth) && patient.dateOfBirth <= clinicDay()), "Renseignez une date de naissance valide.");
  check(Boolean(patient.cin) !== Boolean(patient.passportCode), "Renseignez soit la CIN, soit le passeport / la carte de séjour (un seul document).");
  const otherPatients = data.patients.filter((entry) => entry.id !== patient.id);
  check(!patient.cin || !otherPatients.some((entry) => entry.cin === patient.cin), "Cette CIN est déjà utilisée dans une fiche patient.");
  check(!patient.passportCode || !otherPatients.some((entry) => entry.passportCode === patient.passportCode), "Ce passeport est déjà utilisé dans une fiche patient.");

  return { ...data, patients: replaceRecord(data.patients, patient) };
}

const appointmentTransitions: Record<AppointmentStatus, AppointmentStatus[]> = {
  PLANNED: ["CONFIRMED", "ARRIVED", "COMPLETED", "CANCELLED", "NO_SHOW"],
  CONFIRMED: ["ARRIVED", "COMPLETED", "CANCELLED", "NO_SHOW"],
  ARRIVED: ["IN_CONSULTATION", "COMPLETED", "CANCELLED"],
  IN_CONSULTATION: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: ["PLANNED", "CONFIRMED"],
  ARCHIVED: [],
};

const operationTransitions: Record<OperationStatus, OperationStatus[]> = {
  PLANNED: ["CONFIRMED", "POSTPONED", "CANCELLED"],
  CONFIRMED: ["PREPARATION", "POSTPONED", "CANCELLED"],
  PREPARATION: ["IN_PROGRESS", "POSTPONED", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  POSTPONED: ["PLANNED", "CANCELLED"],
  ARCHIVED: [],
};

export function appointmentStatusChoices(status: AppointmentStatus) {
  return [status, ...appointmentTransitions[status]];
}

export function operationStatusChoices(status: OperationStatus) {
  return [status, ...operationTransitions[status]];
}

export function isAppointmentScheduled(status: AppointmentStatus) {
  return status !== "CANCELLED" && status !== "NO_SHOW" && status !== "ARCHIVED";
}

export function isOperationScheduled(status: OperationStatus) {
  return status !== "CANCELLED" && status !== "POSTPONED" && status !== "ARCHIVED";
}

export function canEditAppointmentSlot(status: AppointmentStatus) {
  return status === "PLANNED" || status === "CONFIRMED" || status === "NO_SHOW";
}

export function canEditOperationSlot(status: OperationStatus) {
  return status === "PLANNED" || status === "CONFIRMED" || status === "POSTPONED";
}

function checkSlot(slot: ScheduleSlot) {
  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  check(isClinicDay(slot.date) && timePattern.test(slot.startTime) && timePattern.test(slot.endTime), "Renseignez une date et des horaires valides.");
  check(slot.startTime < slot.endTime, "L’heure de fin doit suivre l’heure de début.");
}

function overlaps(first: ScheduleSlot, second: ScheduleSlot) {
  return first.date === second.date && first.startTime < second.endTime && second.startTime < first.endTime;
}

type AppointmentInput = Omit<Appointment, "id" | "status">;

export function saveAppointment(data: ClinicData, id: string | undefined, input: AppointmentInput, status: AppointmentStatus): ClinicData {
  const current = id ? getRecord(data.appointments, id) : undefined;
  check(current ? appointmentStatusChoices(current.status).includes(status) : status === "PLANNED", "Ce changement de statut est indisponible.");
  check(!current || appointmentTransitions[current.status].length, "Modification indisponible.");

  const canEdit = !current || canEditAppointmentSlot(current.status);
  const appointment: Appointment = {
    ...(canEdit ? { ...input, reason: input.reason.trim() } : current),
    id: current?.id ?? crypto.randomUUID(),
    status,
  };
  check(data.patients.some((patient) => patient.id === appointment.patientId), "Sélectionnez un patient.");
  check(data.doctors.some((doctor) => doctor.id === appointment.doctorId), "Sélectionnez un médecin.");
  check(!appointment.roomId || data.rooms.some((room) => room.id === appointment.roomId), "Sélectionnez une salle disponible.");
  checkSlot(appointment);

  const consultation = data.consultations.find((entry) => entry.appointmentId === appointment.id);
  check(!consultation || (consultation.patientId === appointment.patientId && consultation.doctorId === appointment.doctorId), "Le patient et le médecin sont déjà associés à une consultation.");

  const appointmentSlotChanged = !current || current.date !== appointment.date || current.startTime !== appointment.startTime || current.endTime !== appointment.endTime || current.roomId !== appointment.roomId || current.doctorId !== appointment.doctorId;
  if (isAppointmentScheduled(appointment.status) && appointmentSlotChanged) {
    const overlapping = data.appointments.filter((entry) => entry.id !== appointment.id && isAppointmentScheduled(entry.status) && overlaps(appointment, entry));
    check(!overlapping.some((entry) => entry.doctorId === appointment.doctorId), "Ce médecin a déjà un rendez-vous sur ce créneau.");
    check(!appointment.roomId || !overlapping.some((entry) => entry.roomId === appointment.roomId), "Cette salle est déjà réservée sur ce créneau.");
  }

  return { ...data, appointments: replaceRecord(data.appointments, appointment) };
}

type ConsultationInput = Omit<Consultation, "id" | "createdAt" | "validatedAt">;

export function saveConsultation(data: ClinicData, id: string | undefined, input: ConsultationInput, validate: boolean): ClinicData {
  const current = id ? getRecord(data.consultations, id) : undefined;
  const appointmentId = current?.appointmentId ?? input.appointmentId;
  const appointment = appointmentId ? getRecord(data.appointments, appointmentId) : undefined;
  const patientId = appointment?.patientId ?? input.patientId;
  const doctorId = appointment?.doctorId ?? input.doctorId;
  check(data.patients.some((entry) => entry.id === patientId), "Sélectionnez un patient.");
  check(data.doctors.some((entry) => entry.id === doctorId), "Sélectionnez un médecin.");
  if (appointment && !current) {
    check(isAppointmentScheduled(appointment.status), "Ce rendez-vous ne peut plus être associé à une consultation.");
    check(!data.consultations.some((entry) => entry.appointmentId === appointmentId), "Ce rendez-vous est déjà associé à une consultation.");
  }

  const now = new Date().toISOString();
  let medications = data.medications;
  const incomingPrescriptions = input.prescriptions ?? [];
  const existingPrescriptions = current?.prescriptions ?? [];
  const prescriptionsToSave = incomingPrescriptions.length
    ? [...existingPrescriptions.filter((prescription) => !incomingPrescriptions.some((incoming) => incoming.id === prescription.id)), ...incomingPrescriptions]
    : existingPrescriptions;
  const prescriptions = prescriptionsToSave.map((prescription) => ({
    ...prescription,
    validatedAt: incomingPrescriptions.some((incoming) => incoming.id === prescription.id) ? (validate ? now : null) : prescription.validatedAt,
    items: prescription.items.map((item) => {
      const name = item.medicationName.trim();
      if (!name || (item.medicationId && item.medicationId !== "__new__")) return item;
      const existing = medications.find((medication) => medication.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
      if (existing) return { ...item, medicationId: existing.id, medicationName: existing.name };
      const medication = { id: crypto.randomUUID(), name, form: item.dosage || "", strength: "" };
      medications = [...medications, medication];
      return { ...item, medicationId: medication.id, medicationName: medication.name };
    }),
  }));
  const consultation: Consultation = {
    id: current?.id ?? crypto.randomUUID(),
    patientId,
    doctorId,
    appointmentId,
    notes: input.notes.trim(),
    diagnosis: input.diagnosis.trim(),
    prescriptions,
    createdAt: current?.createdAt ?? now,
    validatedAt: validate ? now : null,
  };
  return { ...data, medications, consultations: replaceRecord(data.consultations, consultation) };
}

type OperationInput = Omit<Operation, "id" | "status">;

export function saveOperation(data: ClinicData, id: string | undefined, input: OperationInput, status: OperationStatus): ClinicData {
  const current = id ? getRecord(data.operations, id) : undefined;
  check(current ? operationStatusChoices(current.status).includes(status) : status === "PLANNED", "Ce changement de statut est indisponible.");
  check(!current || operationTransitions[current.status].length, "Cette opération est en lecture seule.");

  const canEdit = !current || canEditOperationSlot(current.status);
  const linkedAppointment = input.appointmentId ? data.appointments.find((entry) => entry.id === input.appointmentId) : undefined;
  check(!input.appointmentId || linkedAppointment, "Sélectionnez un rendez-vous valide.");
  if (linkedAppointment) {
    check(linkedAppointment.patientId === input.patientId, "Le rendez-vous ne correspond pas au patient sélectionné.");
    check(isAppointmentScheduled(linkedAppointment.status), "Ce rendez-vous ne peut pas être associé à une opération.");
    check(!data.operations.some((entry) => entry.id !== (current?.id ?? "") && entry.appointmentId === input.appointmentId), "Ce rendez-vous est déjà associé à une opération.");
  }
  const operation: Operation = {
    ...(canEdit ? { ...input, ...(linkedAppointment ? { patientId: linkedAppointment.patientId, responsibleDoctorId: linkedAppointment.doctorId } : {}), title: input.title.trim(), teamIds: [...new Set(input.teamIds)] } : current),
    id: current?.id ?? crypto.randomUUID(),
    report: input.report.trim(),
    status,
  };
  check(operation.title, "Renseignez le nom de l’intervention.");
  check(data.patients.some((entry) => entry.id === operation.patientId), "Sélectionnez un patient.");
  check(data.doctors.some((entry) => entry.id === operation.responsibleDoctorId), "Sélectionnez un médecin responsable.");
  check(data.departments.some((entry) => entry.id === operation.departmentId), "Sélectionnez un service.");
  check(data.rooms.some((entry) => entry.id === operation.roomId && entry.isOperatingRoom), "Sélectionnez une salle d’opération.");
  const staff = [...data.doctors, ...data.nurses];
  check(operation.teamIds.every((id) => staff.some((entry) => entry.id === id)), "Sélectionnez des membres de l’équipe de l’établissement.");
  checkSlot(operation);
  check(operation.status !== "COMPLETED" || operation.report, "Renseignez le compte rendu avant de clôturer l’opération.");

  if (isOperationScheduled(operation.status)) {
    const overlapping = data.operations.filter((entry) => entry.id !== operation.id && isOperationScheduled(entry.status) && overlaps(operation, entry));
    const participants = new Set([operation.responsibleDoctorId, ...operation.teamIds]);
    check(!overlapping.some((entry) => entry.roomId === operation.roomId), "Ce bloc est déjà réservé sur ce créneau.");
    check(!overlapping.some((entry) => [entry.responsibleDoctorId, ...entry.teamIds].some((id) => participants.has(id))), "Un membre de l’équipe est déjà affecté à une opération sur ce créneau.");
    const conflictingAppointment = data.appointments.find((entry) => {
      if (entry.id === operation.appointmentId || !isAppointmentScheduled(entry.status)) return false;
      const appointmentSlot: ScheduleSlot = { date: entry.date, startTime: entry.startTime, endTime: entry.endTime, roomId: entry.roomId };
      return overlaps(operation, appointmentSlot) && participants.has(entry.doctorId);
    });
    check(!conflictingAppointment, "Le médecin ou un membre de l’équipe a déjà un rendez-vous sur ce créneau.");
  }

  const updatedAppointments = operation.appointmentId && linkedAppointment
    ? data.appointments.map((appointment) => appointment.id === operation.appointmentId
      ? { ...appointment, date: operation.date, startTime: operation.startTime, endTime: operation.endTime, roomId: operation.roomId }
      : appointment)
    : data.appointments;
  return { ...data, appointments: updatedAppointments, operations: replaceRecord(data.operations, operation) };
}

export function addInventoryItem(data: ClinicData, input: Omit<InventoryItem, "id"> & { quantity?: string }): ClinicData {
  const name = input.name.trim();
  const unit = input.unit.trim();
  check(name && unit, "Renseignez le nom du matériel et son unité.");
  check(Object.hasOwn(inventoryTypes, input.type), "Sélectionnez un type de matériel.");
  check(!data.inventory.some((entry) => normalizeSearch(entry.name) === normalizeSearch(name)), "Ce matériel figure déjà dans le stock.");
  const quantity = (input.quantity ?? "0").trim().replace(",", ".");
  check(/^\d{1,9}(\.\d{1,3})?$/.test(quantity) && Number(quantity) >= 0, "Renseignez une quantité valide.");
  const itemId = crypto.randomUUID();
  const item = { id: itemId, name, unit, type: input.type };
  const stockMovements = Number(quantity) > 0 ? [...data.stockMovements, { id: crypto.randomUUID(), itemId, deltaInThousandths: Math.round(Number(quantity) * 1000), reason: "Stock initial", createdAt: new Date().toISOString() }] : data.stockMovements;
  return { ...data, inventory: [...data.inventory, item], stockMovements };
}

export function addRoom(data: ClinicData, input: { name: string; type: string; code?: string }): ClinicData {
  const name = input.name.trim();
  const type = input.type.trim().toUpperCase();
  const code = input.code?.trim().toUpperCase() || `ROOM-${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  check(name && type, "Renseignez le nom et le type de la salle.");
  check(!data.rooms.some((room) => normalizeSearch(room.name) === normalizeSearch(name)), "Cette salle existe déjà.");
  check(!data.rooms.some((room) => (room.code ?? "").toUpperCase() === code), "Ce code de salle est déjà utilisé.");
  const isOperatingRoom = type === "OPERATION";
  return { ...data, rooms: [...data.rooms, { id: crypto.randomUUID(), code, name, type, isOperatingRoom, isActive: true }] };
}

export function addStockMovement(data: ClinicData, itemId: string, direction: string, quantity: string, reason: string): ClinicData {
  getRecord(data.inventory, itemId);
  check(direction === "in" || direction === "out", "Sélectionnez une entrée ou une sortie.");
  const amount = quantity.trim().replace(",", ".");
  check(/^\d{1,9}(\.\d{1,3})?$/.test(amount) && Number(amount) > 0, "Saisissez une quantité positive avec au plus trois décimales.");
  check(reason.trim(), "Renseignez le motif du mouvement.");
  const deltaInThousandths = Math.round(Number(amount) * 1000) * (direction === "in" ? 1 : -1);
  check(stockBalance(data.stockMovements, itemId) + deltaInThousandths >= 0, "Le stock disponible est insuffisant pour cette sortie.");

  return {
    ...data,
    stockMovements: [...data.stockMovements, { id: crypto.randomUUID(), itemId, deltaInThousandths, reason: reason.trim(), createdAt: new Date().toISOString() }],
  };
}

export function addDocument(data: ClinicData, input: Omit<DocumentReference, "id" | "createdAt"> & { id?: string }): ClinicData {
  const title = input.title.trim();
  check(title, "Renseignez le titre du document.");
  // Les types viennent du référentiel en base (data.documentTypes), pas
  // uniquement de l'ancien catalogue statique du frontend.
  check(Boolean(input.type) && (data.documentTypes.some((option) => option.code === input.type) || Object.hasOwn(documentTypes, input.type)), "Sélectionnez un type de document.");
  if (input.consultationId) getRecord(data.consultations, input.consultationId);

  const document = { ...input, title, id: input.id ?? crypto.randomUUID(), createdAt: new Date().toISOString() };
  return { ...data, documents: [...data.documents, document] };
}

export function updateDocument(data: ClinicData, id: string, input: Partial<Pick<DocumentReference, "title" | "type" | "isPrivate" | "consultationId">>): ClinicData {
  const title = input.title?.trim();
  if (title !== undefined) check(title, "Renseignez le titre du document.");
  if (input.type !== undefined) check(data.documentTypes.some((option) => option.code === input.type) || Object.hasOwn(documentTypes, input.type), "Sélectionnez un type de document.");
  const existing = getRecord(data.documents, id);
  return { ...data, documents: data.documents.map((document) => document.id === id ? { ...document, ...input, title: title ?? existing.title } : document) };
}

export function saveOrganization(data: ClinicData, input: ClinicData["organization"]): ClinicData {
  const name = input.name.trim();
  const city = input.city.trim();
  check(name && city, "Renseignez le nom et la ville de l’établissement.");
  check(input.type === "CABINET" || input.type === "HOSPITAL", "Sélectionnez un type d’établissement.");
  const countryIds = [...new Set(input.countryIds ?? data.organization.countryIds ?? [])];
  check(countryIds.length > 0, "Sélectionnez au moins un pays pour l’établissement.");
  return { ...data, organization: { ...data.organization, name, city, type: input.type, countryIds } };
}
