"use client";

import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { authenticatedFetch, getAuthSession, setAuthSession, type AuthSession } from "../auth-client";
import { useLanguage } from "../i18n";
import { Field, LoadingPanel, ModuleHeading } from "../shared/components";

const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";
type Profile = Pick<AuthSession["user"], "id" | "name" | "email">;

export default function ProfilePage() {
  const { t } = useLanguage();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const emailChanged = profile !== null && email.trim().toLowerCase() !== profile.email.toLowerCase();
  const changed = emailChanged || name.trim() !== profile?.name;

  useEffect(() => {
    const user = getAuthSession()?.user;
    if (user) {
      setProfile(user);
      setName(user.name);
      setEmail(user.email);
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || !changed || saving) return;
    const displayName = name.trim();
    if (displayName.length < 2) {
      setMessage({ text: "Renseignez le nom affiché.", error: true });
      return;
    }
    setSaving(true);
    setMessage(undefined);
    try {
      const response = await authenticatedFetch(apiBase, "/auth/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ displayName, email: email.trim().toLowerCase(), currentPassword: emailChanged ? currentPassword : undefined }),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => ({})) as { message?: string };
        const fallback = response.status === 409 ? "Cette adresse e-mail est déjà utilisée." : "Impossible d’enregistrer le profil. Réessayez.";
        setMessage({ text: typeof failure.message === "string" ? failure.message : fallback, error: true });
        return;
      }
      const updated = await response.json() as Profile;
      const session = getAuthSession();
      if (!session || updated.id !== session.user.id) return;
      setAuthSession({ ...session, user: { ...session.user, name: updated.name, email: updated.email } });
      setProfile(updated);
      setName(updated.name);
      setEmail(updated.email);
      setCurrentPassword("");
      setMessage({ text: "Profil enregistré.", error: false });
    } catch {
      setMessage({ text: "Impossible d’enregistrer le profil. Réessayez.", error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <ModuleHeading title="Modifier mon profil" description="Gérez votre nom affiché et votre adresse de connexion." />
      {profile ? (
        <section className="panel settings-panel profile-panel" aria-label={t("Informations du compte")}>
          <form className="settings-form" onSubmit={submit} onChange={() => setMessage(undefined)}>
            <div className="form-grid">
              <Field label="Nom affiché">
                <input name="displayName" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={160} required readOnly={saving} />
              </Field>
              <Field label="Adresse e-mail">
                <input name="email" type="email" value={email} onChange={(event) => {
                  setEmail(event.target.value);
                  if (event.target.value.trim().toLowerCase() === profile.email.toLowerCase()) setCurrentPassword("");
                }} autoComplete="username" maxLength={254} required readOnly={saving} />
              </Field>
              {emailChanged && (
                <Field label="Mot de passe actuel" wide>
                  <input name="currentPassword" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required readOnly={saving} aria-describedby="profile-password-hint" />
                  <small className="form-note" id="profile-password-hint">{t("Confirmez votre mot de passe pour modifier votre adresse e-mail.")}</small>
                </Field>
              )}
            </div>
            {message && <p className={message.error ? "form-error" : "form-notice"} role={message.error ? "alert" : "status"}>{t(message.text)}</p>}
            <button type="submit" className="primary-button" disabled={!changed || saving}>
              <Save size={16} />{t(saving ? "Enregistrement…" : "Enregistrer")}
            </button>
          </form>
        </section>
      ) : <LoadingPanel />}
    </>
  );
}
