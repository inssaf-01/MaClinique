export type AuthSession = {
  accessToken: string;
  user: { id: string; name: string; email: string; doctorId: string | null; nurseId?: string | null; organizationId: string; organizations?: { id: string; name: string }[]; roles: string[]; permissions: string[]; isPlatformAdmin: boolean };
};

const key = "maclinique-auth";
export function isPatientOnly(session: AuthSession | null) {
  return Boolean(session && !session.user.isPlatformAdmin && session.user.roles.length === 1 && session.user.roles[0] === "PATIENT");
}
let refreshInFlight: Promise<AuthSession | null> | null = null;
let organizationSwitchInFlight: Promise<AuthSession | null> | null = null;
export function getAuthSession(): AuthSession | null { if (typeof window === "undefined") return null; try { return JSON.parse(window.sessionStorage.getItem(key) ?? "null") as AuthSession | null; } catch { return null; } }
export function setAuthSession(session: AuthSession) { window.sessionStorage.setItem(key, JSON.stringify(session)); window.dispatchEvent(new Event("maclinique-auth-changed")); }
export function clearAuthSession() { window.sessionStorage.removeItem(key); window.dispatchEvent(new Event("maclinique-auth-changed")); }

function redirectToLogin() {
  clearAuthSession();
  if (typeof window !== "undefined" && window.location.pathname !== "/login") window.location.assign("/login");
}

function changeOrganizationSession(session: AuthSession) {
  // Recreate the clinic provider and its in-memory records for the selected establishment.
  window.sessionStorage.setItem(key, JSON.stringify(session));
  window.location.replace(isPatientOnly(session) ? "/patient/rendez-vous" : `${window.location.pathname}${window.location.search}`);
}

export async function refreshAuthSession(apiBase: string) {
  if (organizationSwitchInFlight) {
    try { return await organizationSwitchInFlight; } catch { /* A refused switch leaves the current refresh cookie usable. */ }
  }
  if (refreshInFlight) return refreshInFlight;
  const current = getAuthSession();
  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${apiBase.replace(/\/$/, "")}/auth/refresh`, {
        method: "POST", credentials: "include", headers: { "content-type": "application/json" },
        body: JSON.stringify({ organizationId: current?.user.organizationId || undefined }),
      });
      if (!response.ok) { redirectToLogin(); return null; }
      const session = await response.json() as AuthSession;
      if (current && session.user.id !== current.user.id) { redirectToLogin(); return null; }
      if (current && session.user.organizationId !== current.user.organizationId) changeOrganizationSession(session);
      else setAuthSession(session);
      return session;
    } catch {
      redirectToLogin();
      return null;
    }
  })().finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

export async function switchAuthOrganization(apiBase: string, organizationId: string) {
  if (organizationSwitchInFlight) return organizationSwitchInFlight;
  const startingSession = getAuthSession();
  organizationSwitchInFlight = (async () => {
    const current = refreshInFlight ? await refreshInFlight : startingSession;
    if (!current || current.user.organizationId === organizationId || current.user.organizationId !== startingSession?.user.organizationId) return current;

    const response = await fetch(`${apiBase.replace(/\/$/, "")}/auth/organization`, {
      method: "POST", credentials: "include", headers: { "content-type": "application/json" },
      body: JSON.stringify({ organizationId }),
    });
    if (response.status === 401) { redirectToLogin(); return null; }
    if (!response.ok) throw new Error("Impossible de changer d’établissement.");
    const session = await response.json() as AuthSession;
    if (session.user.id !== current.user.id) { redirectToLogin(); return null; }
    changeOrganizationSession(session);
    return session;
  })().finally(() => { organizationSwitchInFlight = null; });
  return organizationSwitchInFlight;
}

/** Fetch authenticated API data and refresh the session after an expired or newly-upgraded authorization token. */
export async function authenticatedFetch(apiBase: string, path: string, init: RequestInit = {}) {
  const base = apiBase.replace(/\/$/, "");
  const session = getAuthSession();
  const headers = new Headers(init.headers);
  if (session?.accessToken) headers.set("authorization", `Bearer ${session.accessToken}`);
  const request = () => fetch(`${base}${path}`, { ...init, headers, credentials: "include" });
  let response: Response;
  try { response = await request(); } catch (error) { throw error; }
  if (![401, 403].includes(response.status) || (path.startsWith("/auth/") && path !== "/auth/profile")) return response;
  const renewed = await refreshAuthSession(base);
  if (!renewed) { redirectToLogin(); return response; }
  if (session && (renewed.user.id !== session.user.id || renewed.user.organizationId !== session.user.organizationId)) return response;
  headers.set("authorization", `Bearer ${renewed.accessToken}`);
  return request();
}
