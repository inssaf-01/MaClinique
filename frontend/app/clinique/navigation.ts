export const clinicSections = {
  agenda: "Agenda",
  patients: "Patients",
  consultations: "Consultations",
  operations: "Opérations",
  stocks: "Stocks et matériel",
  documents: "Documents",
  parametres: "Paramètres",
} as const;

export type ClinicSection = keyof typeof clinicSections;

export function isClinicSection(section: string): section is ClinicSection {
  return Object.hasOwn(clinicSections, section);
}
