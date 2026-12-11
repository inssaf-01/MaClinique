"use client";

import { ArrowLeft, KeyRound, Mail } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLanguage } from "../i18n";

const resendDelaySeconds = 60;

export function PasswordReset({ apiBase, initialEmail, onBack, onComplete }: {
  apiBase: string;
  initialEmail: string;
  onBack: () => void;
  onComplete: (email: string) => void;
}) {
  const { t } = useLanguage();
  const [email, setEmail] = useState(initialEmail);
  const [requested, setRequested] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [action, setAction] = useState<"request" | "confirm" | null>(null);
  const [error, setError] = useState("");
  const [resent, setResent] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [resendSeconds, setResendSeconds] = useState(0);
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (requested ? codeInput.current : emailInput.current)?.focus();
  }, [requested]);

  useEffect(() => {
    if (!requested) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setResendSeconds(remaining);
      if (remaining === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [requested, resendAt]);

  function post(path: "request" | "confirm", body: Record<string, string>) {
    return fetch(`${apiBase}/auth/password-reset/${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function requestCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (action || (requested && resendAt > Date.now())) return;
    const normalizedEmail = email.trim().toLowerCase();
    setAction("request");
    setError("");
    setResent(false);
    try {
      const response = await post("request", { email: normalizedEmail });
      if (!response.ok) {
        setError(response.status === 429 ? "Patientez avant de demander un autre code." : "La demande a échoué. Réessayez.");
        return;
      }
      setEmail(normalizedEmail);
      setResendAt(Date.now() + resendDelaySeconds * 1000);
      setResendSeconds(resendDelaySeconds);
      setResent(requested);
      setRequested(true);
      setCode("");
      codeInput.current?.focus();
    } catch {
      setError("La demande a échoué. Réessayez.");
    } finally {
      setAction(null);
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (action) return;
    setError("");
    setResent(false);
    if (password !== confirmation) {
      setError("Les mots de passe saisis sont différents.");
      return;
    }
    setAction("confirm");
    try {
      const response = await post("confirm", { email, code, password });
      if (response.ok) {
        onComplete(email);
      } else if (response.status === 400) {
        setError("Le code est incorrect ou a expiré. Vérifiez-le ou demandez un nouveau code.");
        setCode("");
        codeInput.current?.focus();
      } else {
        setError("La réinitialisation a échoué. Réessayez.");
      }
    } catch {
      setError("La réinitialisation a échoué. Réessayez.");
    } finally {
      setAction(null);
    }
  }

  function changeEmail() {
    setRequested(false);
    setCode("");
    setPassword("");
    setConfirmation("");
    setError("");
    setResent(false);
  }

  return (
    <>
      <div className="login-heading">
        <h2>{t(requested ? "Choisir un nouveau mot de passe" : "Mot de passe oublié ?")}</h2>
        <p id="recovery-instructions">{t(requested
          ? "Si un compte correspond à cette adresse, un code à 6 chiffres vous a été envoyé. Il est valable 10 minutes."
          : "Saisissez l’adresse e-mail de votre compte pour demander un code de réinitialisation.")}</p>
      </div>
      {requested ? (
        <form className="login-form" onSubmit={confirm} aria-describedby="recovery-instructions">
          <div className="recovery-email">
            <span>{email}</span>
            <button type="button" className="auth-text-button" onClick={changeEmail} disabled={action !== null}>{t("Modifier l’adresse")}</button>
          </div>
          <label>
            <span>{t("Code de vérification")}</span>
            <input ref={codeInput} type="text" name="code" value={code} onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required readOnly={action !== null} />
          </label>
          <label>
            <span>{t("Nouveau mot de passe")}</span>
            <input type="password" name="new-password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={12} maxLength={128} required readOnly={action !== null} aria-describedby="reset-password-hint" />
            <small className="form-note" id="reset-password-hint">{t("Utilisez au moins 12 caractères.")}</small>
          </label>
          <label>
            <span>{t("Confirmer le nouveau mot de passe")}</span>
            <input type="password" name="confirm-password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" minLength={12} maxLength={128} required readOnly={action !== null} />
          </label>
          {error && <p className="form-error" role="alert">{t(error)}</p>}
          {resent && <p className="form-notice" role="status">{t("Si un compte correspond à cette adresse, un nouveau code a été envoyé.")}</p>}
          <button type="submit" className="primary-button login-submit" disabled={action !== null}>
            {t(action === "confirm" ? "Réinitialisation…" : "Réinitialiser le mot de passe")}<KeyRound size={16} />
          </button>
          <button type="button" className="auth-text-button" disabled={action !== null || resendSeconds > 0} onClick={() => void requestCode()}>
            {t(action === "request" ? "Envoi…" : "Renvoyer un code")}{resendSeconds > 0 && ` (${resendSeconds} s)`}
          </button>
        </form>
      ) : (
        <form className="login-form" onSubmit={requestCode} aria-describedby="recovery-instructions">
          <label>
            <span>{t("Adresse e-mail")}</span>
            <input ref={emailInput} type="email" name="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" maxLength={254} required readOnly={action !== null} />
          </label>
          {error && <p className="form-error" role="alert">{t(error)}</p>}
          <button type="submit" className="primary-button login-submit" disabled={action !== null}>
            {t(action === "request" ? "Envoi…" : "Envoyer un code")}<Mail size={17} />
          </button>
        </form>
      )}
      <button type="button" className="auth-text-button recovery-back" onClick={onBack} disabled={action !== null}>
        <ArrowLeft size={16} />{t("Retour à la connexion")}
      </button>
    </>
  );
}
