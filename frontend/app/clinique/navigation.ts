export const clinicSections = {
  agenda: "Agenda",
  historiqueRdv: "Historique des rendez-vous",
  patients: "Patients",
  consultations: "Dossiers médicaux",
  operations: "Dossiers opératoires",
  stocks: "Stocks et matériel",
  documents: "Documents",
  parametres: "Paramètres",
} as const;

export type ClinicSection = keyof typeof clinicSections;

export function isClinicSection(section: string): section is ClinicSection {
  return Object.hasOwn(clinicSections, section);
}
