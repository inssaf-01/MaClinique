export const appointmentStatuses = {
  PLANNED: { label: "Planifié", tone: "amber" },
  CONFIRMED: { label: "Confirmé", tone: "green" },
  ARRIVED: { label: "En attente", tone: "teal" },
  IN_CONSULTATION: { label: "En consultation", tone: "blue" },
  COMPLETED: { label: "Terminé", tone: "green" },
  CANCELLED: { label: "Annulé", tone: "neutral" },
  NO_SHOW: { label: "Absent", tone: "neutral" },
  ARCHIVED: { label: "Patient archivé", tone: "neutral" },
} as const;

export const operationStatuses = {
  PLANNED: { label: "Planifiée", tone: "amber" },
  CONFIRMED: { label: "Confirmée", tone: "green" },
  PREPARATION: { label: "En préparation", tone: "violet" },
  IN_PROGRESS: { label: "En cours", tone: "blue" },
  COMPLETED: { label: "Terminée", tone: "green" },
  CANCELLED: { label: "Annulée", tone: "neutral" },
  POSTPONED: { label: "Reportée", tone: "neutral" },
  ARCHIVED: { label: "Patient archivé", tone: "neutral" },
} as const;

export const inventoryTypes = {
  INSTRUMENT: "Instrument",
  DEVICE: "Dispositif médical",
  PROSTHESIS: "Prothèse",
  CONSUMABLE: "Consommable",
  EQUIPMENT: "Équipement",
} as const;

export const documentTypes = {
  PRESCRIPTION: "Ordonnance",
  RESULT: "Résultat d’examen",
  REPORT: "Compte rendu",
  OTHER: "Autre",
} as const;

export type AppointmentStatus = keyof typeof appointmentStatuses;
export type AppointmentType = "CONSULTATION" | "OPERATION" | "FOLLOW_UP" | "CONTROL" | "URGENT" | "REMOTE" | "OTHER";
export const appointmentTypes: Record<AppointmentType, string> = { CONSULTATION: "Consultation", OPERATION: "Opération", FOLLOW_UP: "Suivi", CONTROL: "Contrôle", URGENT: "Urgence", REMOTE: "Téléconsultation", OTHER: "Autre" };
export type OperationStatus = keyof typeof operationStatuses;

export type Patient = {
  id: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  phone: string;
  bloodGroup: string;
  allergies: string;
  cin: string;
  passportCode: string;
  isArchived?: boolean;
};

export type ScheduleSlot = {
  date: string;
  startTime: string;
  endTime: string;
  roomId: string;
};

export type RoomType = "CONSULTATION" | "OPERATION" | "OTHER";

export type Appointment = ScheduleSlot & {
  id: string;
  /** Present when an appointment is displayed in a multi-establishment view. */
  organizationId?: string;
  organizationName?: string;
  medicalRecordId?: string;
  patientId: string;
  doctorId: string;
  reason: string;
  status: AppointmentStatus;
  type?: AppointmentType;
};

export type Consultation = {
  id: string;
  medicalRecordId?: string;
  patientId: string;
  doctorId: string;
  appointmentId: string;
  notes: string;
  diagnosis: string;
  createdAt: string;
  mimeType?: string;
  sizeBytes?: number;
  isPrivate?: boolean;
  validatedAt: string | null;
  status?: "DRAFT" | "VALIDATED" | "ARCHIVED";
  prescriptions?: Prescription[];
};
export type PrescriptionItem = { id: string; medicationId: string; medicationName: string; dosage: string; frequency: string; duration: string; instructions: string; quantity?: number | null; countryId?: string };
export type Prescription = { id: string; consultationId: string; appointmentId: string; validatedAt: string | null; note?: string; items: PrescriptionItem[] };

export type Operation = ScheduleSlot & {
  id: string;
  appointmentId: string;
  patientId: string;
  responsibleDoctorId: string;
  departmentId: string;
  teamIds: string[];
  title: string;
  report: string;
  status: OperationStatus;
  accessible?: boolean;
};

export type InventoryItem = {
  id: string;
  name: string;
  type: keyof typeof inventoryTypes;
  unit: string;
};

export type StockMovement = {
  id: string;
  itemId: string;
  deltaInThousandths: number;
  reason: string;
  createdAt: string;
};

export type DocumentReference = {
  id: string;
  consultationId?: string;
  patientId?: string;
  doctorId?: string;
  title: string;
  type: keyof typeof documentTypes;
  createdAt: string;
  mimeType?: string;
  sizeBytes?: number;
  isPrivate?: boolean;
};
export type DocumentTypeOption = { code: string; label: string; labelEn?: string | null };

type NamedRecord = { id: string; name: string };
export type Country = NamedRecord & { code: string; isActive?: boolean };
export type Medication = NamedRecord & { form?: string; strength?: string; countryId?: string; countryName?: string };
export type PrescriptionParameter = { category: string; code: string; label: string; labelEn?: string | null };

export type ClinicData = {
  organization: { id?: string; name: string; city: string; type: "CABINET" | "HOSPITAL"; countryIds?: string[] };
  countries: Country[];
  doctors: (NamedRecord & { specialty?: string | null })[];
  nurses: NamedRecord[];
  medications: Medication[];
  prescriptionParameters: PrescriptionParameter[];
  bloodGroups: PrescriptionParameter[];
  documentTypes: DocumentTypeOption[];
  patientIdentifierTypes: { code: "CIN" | "PASSPORT" | string; label: string; labelEn?: string | null }[];
  departments: NamedRecord[];
  rooms: (NamedRecord & { code?: string; isOperatingRoom: boolean; isActive?: boolean; type?: RoomType | string })[];
  patients: Patient[];
    archivedPatients?: Patient[];
  medicalRecords: { id: string; patientId: string; doctorId: string }[];
  appointments: Appointment[];
  consultations: Consultation[];
  operations: Operation[];
  inventory: InventoryItem[];
  stockMovements: StockMovement[];
  documents: DocumentReference[];
};

export const clinicTimeZone = "Africa/Casablanca";

const clinicDateFormat = new Intl.DateTimeFormat("fr-MA", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: clinicTimeZone,
});

export function clinicDay(date = new Date()) {
  const fields = Object.fromEntries(clinicDateFormat.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${fields.year.padStart(4, "0")}-${fields.month}-${fields.day}`;
}

export function isClinicDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function shiftDay(day: string, offset: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  const shifted = date.toISOString().slice(0, 10);
  return isClinicDay(shifted) ? shifted : day;
}

export function formatDay(day: string, options?: Intl.DateTimeFormatOptions) {
  const locale = typeof document !== "undefined" && document.documentElement.lang === "en" ? "en-US" : "fr-FR";
  return new Intl.DateTimeFormat(locale, {
    ...(options ?? { day: "numeric", month: "short", year: "numeric" }), timeZone: "UTC",
  }).format(new Date(`${day}T12:00:00Z`));
}

export function formatRecordedDate(timestamp: string) {
  return formatDay(clinicDay(new Date(timestamp)));
}

export function patientName(patients: Patient[], id: string) {
  const patient = patients.find((entry) => entry.id === id);
  return patient ? `${patient.firstName} ${patient.lastName}` : "Patient indisponible";
}

export function recordName(records: NamedRecord[], id: string) {
  return records.find((entry) => entry.id === id)?.name ?? "—";
}

export function normalizeSearch(value: string) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function matchesSearch(query: string, ...fields: string[]) {
  const text = normalizeSearch(fields.join(" "));
  return normalizeSearch(query).split(/\s+/).every((word) => text.includes(word));
}

export function bySchedule(first: Pick<ScheduleSlot, "date" | "startTime">, second: Pick<ScheduleSlot, "date" | "startTime">) {
  return `${first.date}T${first.startTime}`.localeCompare(`${second.date}T${second.startTime}`);
}

export function stockBalance(movements: StockMovement[], itemId: string) {
  return movements.reduce((total, movement) => movement.itemId === itemId ? total + movement.deltaInThousandths : total, 0);
}

export function formatQuantity(thousandths: number) {
  return new Intl.NumberFormat("fr", { maximumFractionDigits: 3 }).format(thousandths / 1000);
}
