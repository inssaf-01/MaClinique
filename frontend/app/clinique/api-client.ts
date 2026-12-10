import type { ClinicData } from "./model";
import { authenticatedFetch, getAuthSession } from "../auth-client";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
const configuredOrganizationId = process.env.NEXT_PUBLIC_ORGANIZATION_ID;

export function isClinicApiConfigured() {
  return Boolean(apiBase && (configuredOrganizationId || getAuthSession()?.user.organizationId));
}

export async function fetchClinicContext(): Promise<ClinicData | null> {
  if (!isClinicApiConfigured()) return null;
  const session = getAuthSession();
  const organizationId = session?.user.organizationId || configuredOrganizationId;
  const response = await authenticatedFetch(apiBase, `/clinic/context/${organizationId}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`API clinic (${response.status})`);
  return response.json() as Promise<ClinicData>;
}

export async function persistClinicContext(data: ClinicData) {
  if (!isClinicApiConfigured()) return;
  const session = getAuthSession();
  const organizationId = session?.user.organizationId || configuredOrganizationId;
  const response = await authenticatedFetch(apiBase, `/clinic/context/${organizationId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
  if (!response.ok) throw new Error(`API clinic write (${response.status})`);
}
