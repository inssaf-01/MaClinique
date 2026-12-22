"use client";

import { Dices, Eye, EyeOff, Save } from "lucide-react";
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
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const emailChanged = profile !== null && email.trim().toLowerCase() !== profile.email.toLowerCase();
  const changed = emailChanged || name.trim() !== profile?.name;
  const passwordReady = newPassword.length > 0 || confirmPassword.length > 0;

  function generatePassword() {
    const groups = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%^&*-_+=?"];
    const random = (max: number) => crypto.getRandomValues(new Uint32Array(1))[0] % max;
    const characters = groups.map((group) => group[random(group.length)]);
    const all = groups.join("");
    while (characters.length < 16) characters.push(all[random(all.length)]);
    for (let index = characters.length - 1; index > 0; index -= 1) {
      const swapIndex = random(index + 1);
      [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
    }
    const generated = characters.join("");
    setNewPassword(generated);
    setConfirmPassword(generated);
    setMessage({ text: "Mot de passe robuste généré. Pensez à l’enregistrer dans un gestionnaire de mots de passe.", error: false });
  }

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
    if (!profile || (!changed && !passwordReady) || saving) return;
    const displayName = name.trim();
    if (displayName.length < 2) {
      setMessage({ text: "Renseignez le nom affiché.", error: true });
      return;
    }
    if (passwordReady && (!currentPassword || !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).{12,128}$/.test(newPassword) || newPassword !== confirmPassword)) {
      setMessage({ text: "Le nouveau mot de passe doit contenir 12 caractères, une majuscule, une minuscule, un chiffre et un caractère spécial, et les deux saisies doivent correspondre.", error: true });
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
      if (passwordReady) {
        const passwordResponse = await authenticatedFetch(apiBase, "/auth/password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ currentPassword, newPassword }) });
        if (!passwordResponse.ok) {
          const failure = await passwordResponse.json().catch(() => ({})) as { message?: string };
          setMessage({ text: typeof failure.message === "string" ? failure.message : "Impossible de modifier le mot de passe.", error: true });
          return;
        }
        setNewPassword(""); setConfirmPassword(""); setCurrentPassword("");
        setMessage({ text: "Profil et mot de passe enregistrés.", error: false });
      }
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
              {(emailChanged || passwordReady) && (
                <Field label="Mot de passe actuel" wide>
                  <div className="password-input-row"><input name="currentPassword" type={showCurrentPassword ? "text" : "password"} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required readOnly={saving} aria-describedby="profile-password-hint" /><button type="button" className="password-visibility-button" onClick={() => setShowCurrentPassword((visible) => !visible)} aria-label={showCurrentPassword ? "Masquer le mot de passe actuel" : "Afficher le mot de passe actuel"}>{showCurrentPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
                  <small className="form-note" id="profile-password-hint">{t(emailChanged ? "Confirmez votre mot de passe pour modifier votre adresse e-mail." : "Confirmez votre mot de passe pour le modifier.")}</small>
                </Field>
              )}
              <Field label="Nouveau mot de passe" wide>
                <div className="password-input-row">
                  <input name="newPassword" type={showNewPassword ? "text" : "password"} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={12} maxLength={128} readOnly={saving} aria-describedby="new-password-hint" />
                  <button type="button" className="password-visibility-button" onClick={() => setShowNewPassword((visible) => !visible)} aria-label={showNewPassword ? "Masquer le nouveau mot de passe" : "Afficher le nouveau mot de passe"}>{showNewPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                  <button type="button" className="secondary-button" onClick={generatePassword} disabled={saving} title="Générer un mot de passe robuste"><Dices size={16} /> Générer</button>
                </div>
                <small className="form-note" id="new-password-hint">12 caractères minimum, avec majuscule, minuscule, chiffre et caractère spécial.</small>
              </Field>
              <Field label="Confirmer le nouveau mot de passe" wide>
                <div className="password-input-row"><input name="confirmPassword" type={showConfirmPassword ? "text" : "password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={12} maxLength={128} readOnly={saving} /><button type="button" className="password-visibility-button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? "Masquer la confirmation" : "Afficher la confirmation"}>{showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
              </Field>
            </div>
            {message && <p className={message.error ? "form-error" : "form-notice"} role={message.error ? "alert" : "status"}>{t(message.text)}</p>}
            <button type="submit" className="primary-button" disabled={(!changed && !passwordReady) || saving}>
              <Save size={16} />{t(saving ? "Enregistrement…" : "Enregistrer")}
            </button>
          </form>
        </section>
      ) : <LoadingPanel />}
    </>
  );
}
