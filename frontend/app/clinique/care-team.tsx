"use client";

import { useEffect, useState } from "react";
import { authenticatedFetch, getAuthSession } from "../auth-client";
import { useLanguage } from "../i18n";
import { Field, SelectMenu } from "../shared/components";
import { useClinic } from "./clinic-provider";

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
export function CareTeamSettings() {
  const clinic = useClinic(); const { t } = useLanguage();
  const user = getAuthSession()?.user;
  const permitted = Boolean(user?.isPlatformAdmin || (user?.permissions.includes("staff:write") && user.roles.some(role => ["ORGANIZATION_ADMIN", "CABINET_ADMIN"].includes(role))));
  const [doctorId, setDoctorId] = useState("");
  const [links, setLinks] = useState<{ doctorId: string; nurseId: string }[]>([]);
  const [nurseIds, setNurseIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  useEffect(() => {
    if (!permitted || !clinic?.data.organization.id) return;
    let cancelled = false; setLoading(true); setError(""); setDoctorId(""); setNurseIds([]);
    void authenticatedFetch(apiBase, "/clinic/care-team").then(async response => {
      if (!response.ok) throw new Error();
      const rows = await response.json(); if (!cancelled) setLinks(rows);
    }).catch(() => { if (!cancelled) setError("Impossible de charger l’équipe."); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [permitted, clinic?.data.organization.id]);
  if (!permitted || !clinic) return null;
  return <section className="panel care-team-panel">
    <h2>{t("Équipes de soins")}</h2>
    <p className="form-note">{t("Associez les infirmiers aux médecins. Chaque infirmier voit uniquement les patients de son équipe.")}</p>
    <form onSubmit={async event => {
      event.preventDefault(); if (!doctorId || saving || loading) return;
      setSaving(true); setError(""); setSuccess(false);
      try {
        const response = await authenticatedFetch(apiBase, `/clinic/care-team/${doctorId}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ nurseIds }) });
        if (!response.ok) throw new Error();
        setLinks(current => [...current.filter(row => row.doctorId !== doctorId), ...nurseIds.map(nurseId => ({ doctorId, nurseId }))]); setSuccess(true);
      } catch { setError("Impossible d’enregistrer l’équipe."); } finally { setSaving(false); }
    }}>
      <div className="form-grid"><Field label="Médecin"><SelectMenu value={doctorId} disabled={loading || saving} ariaLabel="Médecin" placeholder="Sélectionner un médecin" onChange={id => { setDoctorId(id); setNurseIds(links.filter(row => row.doctorId === id).map(row => row.nurseId)); setSuccess(false); }} options={clinic.data.doctors.map(doctor => ({ value: doctor.id, label: doctor.name, translateLabel: false }))} /></Field>
      <Field label="Infirmiers de l’équipe"><SelectMenu multiple value={nurseIds} disabled={!doctorId || loading || saving} onChange={setNurseIds} ariaLabel="Infirmiers de l’équipe" placeholder="Sélectionner les infirmiers" options={clinic.data.nurses.map(nurse => ({ value: nurse.id, label: nurse.name, translateLabel: false }))} /></Field></div>
      {loading && <p role="status">{t("Chargement…")}</p>}{error && <p role="alert" className="form-error">{t(error)}</p>}{success && <p role="status" className="form-success">{t("Équipe enregistrée.")}</p>}
      <button className="primary-button" type="submit" disabled={!doctorId || loading || saving}>{t(saving ? "Enregistrement…" : "Enregistrer l’équipe")}</button>
    </form>
  </section>;
}
