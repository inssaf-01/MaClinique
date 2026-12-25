import type { ClinicData } from "./model";
import { authenticatedFetch, getAuthSession, isPatientOnly } from "../auth-client";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
const configuredOrganizationId = process.env.NEXT_PUBLIC_ORGANIZATION_ID;

export function isClinicApiConfigured() {
  return Boolean(apiBase && (configuredOrganizationId || getAuthSession()?.user.organizationId));
}

export async function fetchClinicContext(): Promise<ClinicData | null> {
  if (!isClinicApiConfigured()) return null;
  const session = getAuthSession();
  if (isPatientOnly(session)) return null;
  const organizationId = session?.user.organizationId || configuredOrganizationId;
  const response = await authenticatedFetch(apiBase, `/clinic/context/${organizationId}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`API clinic (${response.status})`);
  return response.json() as Promise<ClinicData>;
}

export async function fetchClinicContexts(): Promise<ClinicData[]> {
  const session = getAuthSession();
  if (!isClinicApiConfigured() || isPatientOnly(session)) return [];
  if (!session?.user.roles.includes("DOCTOR") || session.user.roles.includes("ADMIN") || (session.user.organizations?.length ?? 0) < 2) {
    const current = await fetchClinicContext();
    return current ? [current] : [];
  }
  const response = await authenticatedFetch(apiBase, "/clinic/contexts", { cache: "no-store" });
  if (!response.ok) throw new Error(`API clinic contexts (${response.status})`);
  return response.json() as Promise<ClinicData[]>;
}

export async function fetchAppointments(query: Record<string, string | undefined>) {
  const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])));
  const response = await authenticatedFetch(apiBase, `/clinic/appointments?${params.toString()}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`API appointments (${response.status})`);
  return response.json() as Promise<{ items: ClinicData["appointments"]; page: number; limit: number; total: number; totalPages: number }>;
}

export async function fetchDocuments(query: Record<string, string | undefined>) {
  const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])));
  const response = await authenticatedFetch(apiBase, `/clinic/documents?${params.toString()}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`API documents (${response.status})`);
  return response.json() as Promise<{ items: ClinicData["documents"]; page: number; limit: number; total: number; totalPages: number }>;
}

export async function fetchPatients(query: Record<string, string | undefined>) {
  const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])));
  const response = await authenticatedFetch(apiBase, `/clinic/patients?${params.toString()}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`API patients (${response.status})`);
  return response.json() as Promise<{ items: ClinicData["patients"]; page: number; limit: number; total: number; totalPages: number }>;
}

export async function fetchMedicalRecord(patientId: string) {
  const response = await authenticatedFetch(apiBase, `/clinic/patients/${patientId}/medical-record`, { cache: "no-store" });
  if (!response.ok) throw new Error(`API medical record (${response.status})`);
  return response.json() as Promise<{ patient: ClinicData["patients"][number]; appointments: ClinicData["appointments"]; consultations: ClinicData["consultations"]; operations: ClinicData["operations"]; documents: ClinicData["documents"] }>;
}

export async function persistClinicContext(data: ClinicData, previous: ClinicData, countriesChanged: boolean) {
  if (!isClinicApiConfigured()) return;
  const session = getAuthSession();
  const organizationId = data.organization.id || session?.user.organizationId || configuredOrganizationId;
  const { organization } = data;
  const payload = {
    patients: changedRows(data.patients, previous.patients),
    consultations: changedRows(data.consultations, previous.consultations),
    rooms: changedRows(data.rooms, previous.rooms),
    medications: changedRows(data.medications, previous.medications),
    inventory: changedRows(data.inventory, previous.inventory),
    stockMovements: changedRows(data.stockMovements, previous.stockMovements),
    documents: changedRows(data.documents, previous.documents)
      // Le backend doit connaître le propriétaire médical du document pour
      // appliquer les règles de confidentialité et d'établissement.
      .map(({ id, consultationId, patientId, doctorId, title, type, isPrivate }) => ({
        id, consultationId, patientId, doctorId, title, type, isPrivate,
      })),
    appointments: changedRows(data.appointments, previous.appointments),
    operations: changedRows(data.operations, previous.operations),
    organization: countriesChanged ? organization : undefined,
  };
  const body = JSON.stringify(payload);
  const replayKeys = persistClinicContextReplayKeys;
  if (!replayKeys.has(body)) {
    replayKeys.set(body, crypto.randomUUID());
    if (replayKeys.size > 100) replayKeys.delete(replayKeys.keys().next().value as string);
  }
  const response = await authenticatedFetch(apiBase, `/clinic/context/${organizationId}`, { method: "PUT", headers: { "content-type": "application/json", "Idempotency-Key": replayKeys.get(body)! }, body });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.message === "string" ? body.message : "La modification n’a pas pu être enregistrée dans PostgreSQL.");
  }
}

const persistClinicContextReplayKeys = new Map<string, string>();

function changedRows<T extends { id: string }>(current: T[], previous: T[]) {
  const previousById = new Map(previous.map((item) => [item.id, item]));
  return current.filter((item) => JSON.stringify(item) !== JSON.stringify(previousById.get(item.id)));
}
