export type AuthSession = {
  accessToken: string;
  user: { id: string; name: string; email: string; doctorId: string | null; organizationId: string; roles: string[]; permissions: string[]; isPlatformAdmin: boolean };
};

const key = "maclinique-auth";
let refreshInFlight: Promise<AuthSession | null> | null = null;
export function getAuthSession(): AuthSession | null { if (typeof window === "undefined") return null; try { return JSON.parse(window.sessionStorage.getItem(key) ?? "null") as AuthSession | null; } catch { return null; } }
export function setAuthSession(session: AuthSession) { window.sessionStorage.setItem(key, JSON.stringify(session)); window.dispatchEvent(new Event("maclinique-auth-changed")); }
export function clearAuthSession() { window.sessionStorage.removeItem(key); window.dispatchEvent(new Event("maclinique-auth-changed")); }

export async function refreshAuthSession(apiBase: string) {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const response = await fetch(`${apiBase.replace(/\/$/, "")}/auth/refresh`, { method: "POST", credentials: "include", headers: { accept: "application/json" } });
    if (!response.ok) { clearAuthSession(); return null; }
    const session = await response.json() as AuthSession;
    setAuthSession(session);
    return session;
  })().finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}

/** Fetch authenticated API data and transparently rotate the DB-backed refresh cookie after a 401. */
export async function authenticatedFetch(apiBase: string, path: string, init: RequestInit = {}) {
  const base = apiBase.replace(/\/$/, "");
  const session = getAuthSession();
  const headers = new Headers(init.headers);
  if (session?.accessToken) headers.set("authorization", `Bearer ${session.accessToken}`);
  const request = () => fetch(`${base}${path}`, { ...init, headers, credentials: "include" });
  const response = await request();
  if (response.status !== 401 || path.startsWith("/auth/")) return response;
  const renewed = await refreshAuthSession(base);
  if (!renewed) return response;
  headers.set("authorization", `Bearer ${renewed.accessToken}`);
  return request();
}
