"use client";

import { Activity, ArrowRight, Eye, EyeOff, LockKeyhole } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { isPatientOnly, setAuthSession, type AuthSession } from "../auth-client";
import { useLanguage } from "../i18n";
import { LanguagePicker } from "../shared/language-picker";
import { PasswordReset } from "./password-reset";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");

export default function LoginPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark-mode", window.localStorage.getItem("maclinique-theme") === "dark");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${apiBase}/auth/login`, {
        method: "POST", credentials: "include", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        setError("Email ou mot de passe incorrect.");
        return;
      }
      const session: AuthSession = await response.json();
      setAuthSession(session);
      router.replace(isPatientOnly(session) ? "/patient/rendez-vous" : "/");
    } catch {
      setError("Connexion impossible.");
    } finally {
      setBusy(false);
    }
  }

  function openRecovery() {
    setError("");
    setPassword("");
    setShowPassword(false);
    setResetComplete(false);
    setRecovering(true);
  }

  return (
    <main className="login-page">
      <LanguagePicker className="login-language-picker" />
      <div className="login-orb login-orb-one" />
      <div className="login-orb login-orb-two" />
      <div className="login-layout">
        <section className="login-intro">
          <div className="login-intro-mark"><Activity size={24} /></div>
          <p className="login-kicker">{t("MA CLINIQUE · ESPACE DE SOINS")}</p>
          <h1>{t("Une vision claire")}<br /><em>{t("de chaque parcours.")}</em></h1>
          <p className="login-intro-copy">{t("Patients, équipes et rendez-vous réunis dans un espace pensé pour votre quotidien médical.")}</p>
          <div className="login-pulse"><span /><span /><span /><small>{t("Plateforme active")}</small></div>
        </section>
        <section className="login-card">
          <div className="login-brand">
            <span><Activity size={23} /></span>
            <div><strong>MaClinique</strong><small>{t("Espace professionnel de santé")}</small></div>
          </div>
          {recovering ? (
            <PasswordReset
              apiBase={apiBase}
              initialEmail={email}
              onBack={() => setRecovering(false)}
              onComplete={(accountEmail) => {
                setEmail(accountEmail);
                setResetComplete(true);
                setRecovering(false);
              }}
            />
          ) : (
            <>
              <div className="login-heading">
                <p className="eyebrow">{t("Accès sécurisé")}</p>
                <h2>{t("Bienvenue dans votre espace")}</h2>
                <p>{t("Connectez-vous pour retrouver vos patients, rendez-vous et consultations.")}</p>
              </div>
              <form onSubmit={submit} className="login-form" autoComplete="on">
                {resetComplete && <p className="form-notice" role="status">{t("Mot de passe réinitialisé. Connectez-vous avec votre nouveau mot de passe.")}</p>}
                <label>
                  <span>{t("Adresse e-mail")}</span>
                  <input type="email" name="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required placeholder={t("vous@clinique.ma")} />
                </label>
                <div className="login-password-group">
                  <label htmlFor="login-password">{t("Mot de passe")}</label>
                  <div className="password-field">
                    <input id="login-password" name="password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required minLength={8} placeholder={t("Votre mot de passe")} />
                    <button type="button" className="password-toggle" aria-label={t(showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe")} onClick={() => setShowPassword((value) => !value)}>
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  <button type="button" className="auth-text-button login-forgot" onClick={openRecovery} disabled={busy}>{t("Mot de passe oublié ?")}</button>
                </div>
                {error && <p className="form-error" role="alert">{t(error)}</p>}
                <button className="primary-button login-submit" disabled={busy}>
                  {busy ? t("Connexion…") : t("Se connecter")}<ArrowRight size={17} />
                </button>
              </form>
            </>
          )}
          <p className="login-security"><LockKeyhole size={15} /> {t("Connexion chiffrée · Accès selon votre rôle")}</p>
        </section>
      </div>
    </main>
  );
}
