export type AuthSession = {
  accessToken: string;
  user: { id: string; name: string; email: string; doctorId: string | null; organizationId: string; roles: string[]; permissions: string[]; isPlatformAdmin: boolean };
};

const key = "maclinique-auth";
export function getAuthSession(): AuthSession | null { if (typeof window === "undefined") return null; try { return JSON.parse(window.sessionStorage.getItem(key) ?? "null") as AuthSession | null; } catch { return null; } }
export function setAuthSession(session: AuthSession) { window.sessionStorage.setItem(key, JSON.stringify(session)); window.dispatchEvent(new Event("maclinique-auth-changed")); }
export function clearAuthSession() { window.sessionStorage.removeItem(key); window.dispatchEvent(new Event("maclinique-auth-changed")); }

export async function refreshAuthSession(apiBase: string) {
  const response = await fetch(`${apiBase.replace(/\/$/, "")}/auth/refresh`, { method: "POST", credentials: "include" });
  if (!response.ok) { clearAuthSession(); return null; }
  const session = await response.json() as AuthSession;
  setAuthSession(session);
  return session;
}
