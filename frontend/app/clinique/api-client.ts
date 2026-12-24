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

export async function persistClinicContext(data: ClinicData, previous: ClinicData, countriesChanged: boolean) {
  if (!isClinicApiConfigured()) return;
  const session = getAuthSession();
  const organizationId = data.organization.id || session?.user.organizationId || configuredOrganizationId;
  const { organization, ...context } = data;
  const existingDocumentIds = new Set(previous.documents.map(({ id }) => id));
  const payload = {
    ...context,
    documents: data.documents.filter(({ id }) => !existingDocumentIds.has(id))
      // Le backend doit connaître le propriétaire médical du document pour
      // appliquer les règles de confidentialité et d'établissement.
      .map(({ id, consultationId, patientId, doctorId, title, type, isPrivate }) => ({
        id, consultationId, patientId, doctorId, title, type, isPrivate,
      })),
    appointments: changedRows(data.appointments, previous.appointments),
    operations: changedRows(data.operations, previous.operations),
    organization: countriesChanged ? organization : undefined,
  };
  const response = await authenticatedFetch(apiBase, `/clinic/context/${organizationId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.message === "string" ? body.message : "La modification n’a pas pu être enregistrée dans PostgreSQL.");
  }
}

function changedRows<T extends { id: string }>(current: T[], previous: T[]) {
  const previousById = new Map(previous.map((item) => [item.id, item]));
  return current.filter((item) => item !== previousById.get(item.id));
}
