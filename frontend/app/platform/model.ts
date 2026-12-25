import { useLanguage } from "../i18n";
import type { DatabaseHealth, Runtime } from "./service-details";

export const kinds = ["appointments", "consultations", "operations", "prescriptions", "documents"] as const;
export type Kind = typeof kinds[number];
export type Metric = Kind | "activity" | "users" | "organizations" | "patients";
export type Volumes = Record<Kind, number>;
export type Day = Volumes & { date: string; patients: number; users: number; organizations: number };
export type Organization = {
  id: string; name: string; active: boolean; createdAt: string; users: number; admins: number;
  latest: string | null; recent: Volumes; volumes: Volumes; previous: number; total: number; undated: number;
};
export type Overview = {
  days: number; asOf: string; start: string; previousStart: string; previousEnd: string;
  accounts: { total: number; admins: number; platformAdmins: number; doctors: number; inactive: number };
  patients: number; organizations: Organization[]; history: Day[];
  volumes: Omit<Volumes, "documents"> & { documents: number | null };
  reservationBreakdown: Array<{ organizationId: string; organizationName: string; doctorId: string; doctorName: string; type: string; total: number; recent: number }>;
  failedEmails: number; undated: number; health: DatabaseHealth; runtime: Runtime;
};

export function activity(values: Overview["volumes"]) {
  return kinds.reduce((total, key) => total + (values[key] ?? 0), 0);
}
export function valueFor(day: Day, metric: Metric) {
  return metric === "activity" ? activity(day) : day[metric];
}
export function sum(days: Day[], metric: Metric) {
  return days.reduce((total, day) => total + valueFor(day, metric), 0);
}

export function useLabels() {
  const { language } = useLanguage();
  const text = (fr: string, en: string) => language === "fr" ? fr : en;
  const locale = text("fr-FR", "en-GB");
  const number = (n: number) => n.toLocaleString(locale);
  const change = (current: number, previous: number) => {
    if (!previous) return current ? text("Nouveau", "New") : "—";
    return ((current - previous) / previous).toLocaleString(locale, {
      style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero",
    });
  };
  const date = (iso: string, year = false) => new Date(iso).toLocaleDateString(locale, {
    day: "numeric", month: "short", year: year ? "numeric" : undefined, timeZone: "UTC",
  });
  const labels: Record<Metric, string> = {
    organizations: text("Établissements", "Organizations"), users: text("Utilisateurs", "Users"),
    patients: text("Patients", "Patients"), activity: text("Toute l’activité", "All activity"),
    appointments: text("Rendez-vous", "Appointments"), consultations: text("Consultations", "Consultations"),
    operations: text("Opérations", "Procedures"), prescriptions: text("Ordonnances", "Prescriptions"),
    documents: "Documents",
  };
  return { text, number, change, date, labels, locale };
}
