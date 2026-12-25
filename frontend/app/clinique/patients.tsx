"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { authenticatedFetch, getAuthSession } from "../auth-client";
import { EditorDialog, EditorForm, EditorUnavailable, Field, LoadingPanel, ModuleHeading, PaginatedTable, SearchField, SelectMenu, StatusPill, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { clinicDay, formatDay as formatDate, matchesSearch, type Patient } from "./model";
import { savePatient } from "./rules";
import { useLanguage } from "../i18n";
import { fetchPatients } from "./api-client";

const href = "/patients";
const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
const archiveReplayKeys = new Map<string, string>();

function archiveReplayKey(scope: string, body: string) {
  const replay = `${scope}:${body}`;
  if (!archiveReplayKeys.has(replay)) {
    archiveReplayKeys.set(replay, crypto.randomUUID());
    if (archiveReplayKeys.size > 100) archiveReplayKeys.delete(archiveReplayKeys.keys().next().value as string);
  }
  return archiveReplayKeys.get(replay)!;
}

function patientAge(dateOfBirth: string) {
  if (!dateOfBirth) return null;
  const birth = new Date(`${dateOfBirth}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age -= 1;
  return age >= 0 ? age : null;
}

function formatDay(dateOfBirth: string) {
  const age = patientAge(dateOfBirth);
  return `${formatDate(dateOfBirth)}${age === null ? "" : ` (${age} ans)`}`;
}

export function PatientsView({ editor }: { editor?: string }) {
  const { t, language } = useLanguage();
  const clinic = useClinic();
  const session = getAuthSession();
  const nurseOnly = Boolean(session?.user.roles.includes("NURSE") && !session.user.roles.includes("ADMIN") && !session.user.isPlatformAdmin);
  const [query, setQuery] = useState("");
  const [archiveFilter, setArchiveFilter] = useState<"active" | "archived" | "all">("active");
  const [message, setMessage] = useState<string>();
  const [archiveCandidate, setArchiveCandidate] = useState<{ id: string; name: string; appointments: number; consultations: number; operations: number }>();
  const [archiveReason, setArchiveReason] = useState<"MANUAL" | "BLACKLIST" | "DECEASED">("MANUAL");
  const [checkedArchives, setCheckedArchives] = useState<string[]>([]);
  const [checkedActive, setCheckedActive] = useState<string[]>([]);
  const [remotePatients, setRemotePatients] = useState<Patient[] | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState(false);
  useEffect(() => {
    if (!clinic?.data.organization.id) return;
    let cancelled = false;
    setListLoading(true); setListError(false); setRemotePatients(null);
    const timer = window.setTimeout(() => {
      void fetchPatients({ status: archiveFilter, search: query || undefined, page: String(page), limit: "25" }).then((result) => { if (!cancelled) { setRemotePatients(result.items); setTotal(result.total); } }).catch(() => { if (!cancelled) setListError(true); }).finally(() => { if (!cancelled) setListLoading(false); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [archiveFilter, query, page, clinic?.data.organization.id, clinic?.data.patients]);
  const pagination = { page, total, onPageChange: setPage };
  const patients = remotePatients ?? [];
  const activePatients = patients.filter((patient) => !patient.isArchived);
  const archivedPatients = patients.filter((patient) => patient.isArchived);
  const results = patients;
  const selected = nurseOnly ? undefined : activePatients.find((patient) => patient.id === editor) ?? clinic?.data.patients.find(patient => patient.id === editor);
  const toggleArchive = (id: string) => setCheckedArchives((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const toggleActive = (id: string) => setCheckedActive((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  async function archiveSelected() {
    try {
      const responses = await Promise.all(checkedActive.map((id) => {
        const body = JSON.stringify({ archived: true, reason: "MANUAL" });
        return authenticatedFetch(apiBase, `/clinic/patients/${id}/archive`, { method: "PATCH", headers: { "content-type": "application/json", "Idempotency-Key": archiveReplayKey(`archive:${id}`, body) }, body });
      }));
      if (responses.some(response => !response.ok)) { setMessage(t("Certains patients n’ont pas pu être archivés. Actualisez la liste avant de réessayer.")); return; }
      setCheckedActive([]); await clinic?.reload();
    } catch { setMessage(t("L’enregistrement a échoué. Réessayez.")); }
  }
  async function restoreSelected() {
    if (!checkedArchives.length) return;
    const body = JSON.stringify({ patientIds: checkedArchives });
    const response = await authenticatedFetch(apiBase, "/clinic/patients/archives/restore", { method: "PATCH", headers: { "content-type": "application/json", "Idempotency-Key": archiveReplayKey("restore", body) }, body });
    if (!response.ok) { setMessage("Impossible de désarchiver les patients sélectionnés."); return; }
    setMessage(`${checkedArchives.length} patient(s) désarchivé(s), avec leurs données médicales.`);
    setCheckedArchives([]);
    window.location.reload();
  }

  async function archivePatient(id: string, name: string, confirmed = false) {
    const archived = activePatients.some((patient) => patient.id === id);
    if (archived && !confirmed) {
      const summaryResponse = await authenticatedFetch(apiBase, `/clinic/patients/${id}/archive-summary`);
      const summary = await summaryResponse.json().catch(() => null);
      if (!summaryResponse.ok || !summary) { setMessage("Impossible de vérifier les éléments liés à ce patient."); return; }
      setArchiveCandidate({ id, name, appointments: summary.appointments ?? 0, consultations: summary.consultations ?? 0, operations: summary.operations ?? 0 });
      return;
    }
    const body = JSON.stringify({ archived, reason: archiveReason });
    const response = await authenticatedFetch(apiBase, `/clinic/patients/${id}/archive`, { method: "PATCH", headers: { "content-type": "application/json", "Idempotency-Key": archiveReplayKey(`archive:${id}`, body) }, body });
    if (!response.ok) { setMessage(archived ? "Impossible d’archiver ce patient." : "Impossible de désarchiver ce patient."); return; }
    setMessage(`Patient ${name} ${archived ? "archivé" : "désarchivé"}.`);
    window.location.reload();
  }

  return (
    <>
      <ModuleHeading title="Patients" description={nurseOnly ? "Patients, âge, groupe sanguin et allergies." : "Annuaire et fiches administratives de l’établissement."} action={nurseOnly ? undefined : { href: `${href}?nouveau=1`, label: "Ajouter un patient" }} />
      {clinic ? (
        <section className={`panel module-panel${nurseOnly ? " nurse-readonly-panel" : ""}`} aria-label="Annuaire des patients" onClick={(event) => {
          const target = event.target as HTMLElement;
          const button = target.closest('button[title="Archiver"],button[title="Désarchiver"]');
          const row = target.closest("tr[data-patient-id]") as HTMLElement | null;
          if (button && row?.dataset.patientId) void archivePatient(row.dataset.patientId, row.dataset.patientName ?? "");
        }}>
          <div className="module-toolbar"><SearchField label={t("Rechercher un patient")} value={query} onChange={(value) => { setQuery(value); setPage(1); }} /><label className="form-field compact-field"><span>{t("État")}</span><SelectMenu value={archiveFilter} onChange={(value) => { setArchiveFilter(value as typeof archiveFilter); setPage(1); setCheckedActive([]); setCheckedArchives([]); }} ariaLabel={t("État des patients")} options={[{ value: "active", label: t("Patients actifs") }, { value: "archived", label: t("Patients archivés") }, { value: "all", label: t("Tous les patients") }]} /></label>{!nurseOnly && archiveFilter !== "archived" && <button type="button" className="secondary-button" disabled={!checkedActive.length} onClick={() => void archiveSelected()}><Archive size={16} /> {t("Archiver la sélection")} ({checkedActive.length})</button>}{!nurseOnly && archiveFilter !== "active" && <button type="button" className="secondary-button" disabled={!checkedArchives.length} onClick={() => void restoreSelected()}><ArchiveRestore size={16} /> {t("Désarchiver la sélection")} ({checkedArchives.length})</button>}</div>
          {message && <p className="form-notice" role="status">{message}</p>}
          {listLoading && <LoadingPanel />}
          {listError && <p role="alert" className="form-error">{t("Impossible de charger la liste. Réessayez.")}</p>}
          {!listLoading && !listError && nurseOnly && <div className="nurse-patient-table"><PaginatedTable pageSize={25} pagination={pagination} headers={["Patient", "Date de naissance", "Âge", "Groupe sanguin", "Allergies"]} items={results} getKey={(patient) => patient.id} emptyLabel={query ? "Aucun patient ne correspond à la recherche." : "Aucun patient enregistré."} renderRow={(patient) => <tr key={patient.id}><th scope="row"><Link className="record-link" href={`${href}?fiche=${patient.id}`} scroll={false}>{patient.firstName} {patient.lastName}</Link></th><td>{patient.dateOfBirth ? formatDate(patient.dateOfBirth) : "—"}</td><td>{patient.dateOfBirth ? `${patientAge(patient.dateOfBirth) ?? "—"} ans` : "—"}</td><td>{patient.bloodGroup || "—"}</td><td>{patient.allergies || "Aucune allergie renseignée"}</td></tr>} /></div>}
          {!listLoading && !listError && !nurseOnly && <PaginatedTable pageSize={25} pagination={pagination} headers={["", "Patient", "Date de naissance", "Téléphone", "Identité", "Actions"]} items={results} getKey={(patient) => patient.id} emptyLabel={query ? "Aucun patient ne correspond à la recherche." : "Aucun patient enregistré."} renderRow={(patient) => <tr key={patient.id} data-patient-id={patient.id} data-patient-name={`${patient.firstName} ${patient.lastName}`}><td><input type="checkbox" checked={(patient.isArchived ? checkedArchives : checkedActive).includes(patient.id)} onChange={() => patient.isArchived ? toggleArchive(patient.id) : toggleActive(patient.id)} aria-label={`Sélectionner ${patient.firstName} ${patient.lastName}`} /></td><th scope="row"><Link className="record-link" href={`${href}?fiche=${patient.id}`} scroll={false}>{patient.firstName} {patient.lastName}</Link></th><td>{patient.dateOfBirth ? formatDay(patient.dateOfBirth) : "—"}</td><td>{patient.phone || "—"}</td><td>{patient.cin || patient.passportCode ? <div className="identity-tags">{patient.cin && <span className="identity-document"><span className="identity-tag identity-tag-cin">CIN</span><span className="identity-value">{patient.cin}</span></span>}{patient.passportCode && <span className="identity-document"><span className="identity-tag identity-tag-residence">{t("Passeport")}</span><span className="identity-value">{patient.passportCode}</span></span>}</div> : <StatusPill label="À vérifier" tone="amber" />}</td><td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${patient.id}`} scroll={false} title="Modifier" aria-label={`Modifier ${patient.firstName} ${patient.lastName}`}><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title={patient.isArchived ? "Désarchiver" : "Archiver"} aria-label={`${patient.isArchived ? "Désarchiver" : "Archiver"} ${patient.firstName} ${patient.lastName}`} onClick={() => setMessage("Traitement en cours…")}><Archive size={15} /></button></td></tr>} />}
        </section>
      ) : <LoadingPanel />}
      {clinic && editor && (editor === "nouveau" || selected
        ? <PatientEditor key={editor} patient={selected} />
        : <EditorUnavailable closeHref={href} />)}
      {archiveCandidate && <EditorDialog title="Archiver ce patient ?" closeHref={href} className="archive-confirm-dialog"><div className="archive-summary"><p>Le patient <strong>{archiveCandidate.name}</strong> possède actuellement :</p><ul><li><strong>{archiveCandidate.appointments}</strong> rendez-vous (y compris en attente et à venir)</li><li><strong>{archiveCandidate.consultations}</strong> consultation(s)</li><li><strong>{archiveCandidate.operations}</strong> opération(s)</li></ul><Field label="Motif de l’archivage"><SelectMenu value={archiveReason} onChange={(value) => setArchiveReason(value as typeof archiveReason)} ariaLabel="Motif archivage" options={[{ value: "MANUAL", label: "Archivage manuel" }, { value: "BLACKLIST", label: "Liste noire" }, { value: "DECEASED", label: "Décédé" }]} /></Field><p className="form-note">Ces éléments seront conservés dans les tables d’archives et retirés des vues actives.</p><div className="editor-actions"><button type="button" className="secondary-button" onClick={() => setArchiveCandidate(undefined)}>Annuler</button><button type="button" className="primary-button" onClick={() => { const candidate = archiveCandidate; setArchiveCandidate(undefined); void archivePatient(candidate.id, candidate.name, true); }}>Archiver le patient</button></div></div></EditorDialog>}
    </>
  );
}

export function PatientEditor({ patient, closeHref = href, onClose }: { patient?: Patient; closeHref?: string; onClose?: () => void }) {
  const clinic = useClinic();
  const { language, t } = useLanguage();
  const bloodGroups = clinic?.data.bloodGroups ?? [];
  const identifierTypes = clinic?.data.patientIdentifierTypes ?? [{ code: "CIN", label: "CIN" }, { code: "PASSPORT", label: "Passeport" }];
  const [identifierType, setIdentifierType] = useState<"CIN" | "PASSPORT">(patient?.passportCode && !patient.cin ? "PASSPORT" : "CIN");
  const [identifierValue, setIdentifierValue] = useState(patient?.cin || patient?.passportCode || "");
  const [existingPatient, setExistingPatient] = useState<Patient | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => { const form = document.querySelector('.patient-editor-dialog .editor-form') as HTMLElement | null; if (form) form.scrollTop = 0; }, 0);
    return () => window.clearTimeout(timer);
  }, [patient?.id]);
  useEffect(() => {
    if (patient || identifierValue.trim().replace(/\s/g, "").length < 3) { setExistingPatient(null); return; }
    const timer = window.setTimeout(() => { void fetchPatients({ status: "all", identifierType, identifierValue, limit: "1" }).then((result) => { const found = result.items[0] ?? null; setExistingPatient(found); if (found) { (document.querySelector('input[name="firstName"]') as HTMLInputElement | null)?.setAttribute("value", found.firstName); (document.querySelector('input[name="lastName"]') as HTMLInputElement | null)?.setAttribute("value", found.lastName); (document.querySelector('input[name="phone"]') as HTMLInputElement | null)?.setAttribute("value", found.phone); (document.querySelector('input[name="dateOfBirth"]') as HTMLInputElement | null)?.setAttribute("value", found.dateOfBirth); const allergies = document.querySelector('textarea[name="allergies"]') as HTMLTextAreaElement | null; if (allergies) allergies.value = found.allergies; const bloodGroup = document.querySelector('[name="bloodGroup"]') as HTMLInputElement | HTMLSelectElement | null; if (bloodGroup && found.bloodGroup) { bloodGroup.value = found.bloodGroup; bloodGroup.dispatchEvent(new Event("change", { bubbles: true })); } } }).catch(() => setExistingPatient(null)); }, 350);
    return () => window.clearTimeout(timer);
  }, [identifierType, identifierValue, patient]);
  return (
    <EditorDialog className="patient-editor-dialog" title={patient ? `${patient.firstName} ${patient.lastName}` : "Ajouter un patient"} closeHref={closeHref} onClose={onClose}>
      <EditorForm closeHref={closeHref} onSave={(data, fields) => savePatient(data, patient?.id, {
        firstName: readField(fields, "firstName"), lastName: readField(fields, "lastName"),
        dateOfBirth: readField(fields, "dateOfBirth"), phone: readField(fields, "phone"),
        bloodGroup: readField(fields, "bloodGroup"), allergies: readField(fields, "allergies"),
        cin: fields.get("identifierType") === "CIN" ? readField(fields, "identifierValue") : "", passportCode: fields.get("identifierType") === "PASSPORT" ? readField(fields, "identifierValue") : "",
      })}>
        <div className="patient-editor-content">
        <section className="patient-form-section patient-identity-section"><div><span className="form-section-kicker">{t("ÉTAPE 1")}</span><h3>{t("Identifier le patient")}</h3><p>{t("La recherche se lance automatiquement pour éviter les doublons.")}</p></div><div className="form-grid"><Field label={t("Type d’identifiant")}><SelectMenu name="identifierType" value={identifierType} onChange={(value) => setIdentifierType(value as "CIN" | "PASSPORT")} ariaLabel={t("Type d’identifiant")} options={identifierTypes.map((option) => ({ value: option.code, label: language === "en" && option.labelEn ? option.labelEn : option.label, translateLabel: false }))} /></Field><Field label={t("Numéro d’identifiant")}><input name="identifierValue" value={identifierValue} onChange={(event) => setIdentifierValue(event.target.value)} maxLength={32} required />{existingPatient && <small className="patient-existing-match">{t("Patient existant prérempli")} : <strong>{existingPatient.firstName} {existingPatient.lastName}</strong></small>}</Field></div></section>
        <section className="patient-form-section"><div><span className="form-section-kicker">{t("ÉTAPE 2")}</span><h3>{t("Informations personnelles")}</h3></div><div className="form-grid"><Field label={t("Prénom")}><input name="firstName" defaultValue={patient?.firstName} required maxLength={80} /></Field><Field label={t("Nom")}><input name="lastName" defaultValue={patient?.lastName} required maxLength={80} /></Field><Field label={t("Date de naissance")}><input name="dateOfBirth" type="date" max={clinicDay()} defaultValue={patient?.dateOfBirth} /></Field><Field label={t("Téléphone")}><input name="phone" type="tel" defaultValue={patient?.phone} maxLength={30} /></Field></div></section>
        <section className="patient-form-section"><div><span className="form-section-kicker">{t("ÉTAPE 3")}</span><h3>{t("Informations médicales")}</h3></div><div className="form-grid"><Field label={t("Groupe sanguin")}><SelectMenu name="bloodGroup" defaultValue={patient?.bloodGroup ?? ""} ariaLabel={t("Groupe sanguin")} options={[{ value: "", label: t("Non renseigné") }, ...bloodGroups.map((group) => ({ value: group.label, label: group.label, translateLabel: false }))]} /></Field><Field label={t("Allergies")} wide><textarea name="allergies" defaultValue={patient?.allergies} maxLength={1000} placeholder={t("Aucune allergie connue ou préciser les allergies")} rows={3} /></Field></div></section>
        </div>
      </EditorForm>
    </EditorDialog>
  );
}

