"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, ArchiveRestore, Pencil } from "lucide-react";
import { authenticatedFetch, getAuthSession } from "../auth-client";
import { EditorDialog, EditorForm, EditorUnavailable, Field, LoadingPanel, ModuleHeading, PaginatedTable, SearchField, SelectMenu, StatusPill, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { clinicDay, formatDay as formatDate, matchesSearch, type Patient } from "./model";
import { savePatient } from "./rules";
import { useLanguage } from "../i18n";

const href = "/patients";
const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");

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
  const { t } = useLanguage();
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
  const activePatients = clinic?.data.patients ?? [];
  const archivedPatients = clinic?.data.archivedPatients ?? [];
  const patients = [...activePatients, ...archivedPatients];
  const results = patients
    .filter((patient) => archiveFilter === "all" || (archiveFilter === "archived" ? patient.isArchived : !patient.isArchived))
    .filter((patient) => matchesSearch(query, patient.firstName, patient.lastName, patient.cin, patient.passportCode, patient.phone))
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr") || a.firstName.localeCompare(b.firstName, "fr"));
  const selected = nurseOnly ? undefined : activePatients.find((patient) => patient.id === editor);
  const toggleArchive = (id: string) => setCheckedArchives((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const toggleActive = (id: string) => setCheckedActive((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  async function archiveSelected() { await Promise.all(checkedActive.map((id) => authenticatedFetch(apiBase, `/clinic/patients/${id}/archive`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ archived: true, reason: "MANUAL" }) }))); window.location.reload(); }
  async function restoreSelected() {
    if (!checkedArchives.length) return;
    const response = await authenticatedFetch(apiBase, "/clinic/patients/archives/restore", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ patientIds: checkedArchives }) });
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
    const response = await authenticatedFetch(apiBase, `/clinic/patients/${id}/archive`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ archived, reason: archiveReason }) });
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
          <div className="module-toolbar"><SearchField label={t("Rechercher un patient")} value={query} onChange={setQuery} /><label className="form-field compact-field"><span>{t("État")}</span><SelectMenu value={archiveFilter} onChange={(value) => setArchiveFilter(value as typeof archiveFilter)} ariaLabel={t("État des patients")} options={[{ value: "active", label: t("Patients actifs") }, { value: "archived", label: t("Patients archivés") }, { value: "all", label: t("Tous les patients") }]} /></label>{!nurseOnly && archiveFilter !== "archived" && <button type="button" className="secondary-button" disabled={!checkedActive.length} onClick={() => void archiveSelected()}><Archive size={16} /> {t("Archiver la sélection")} ({checkedActive.length})</button>}{!nurseOnly && archiveFilter !== "active" && <button type="button" className="secondary-button" disabled={!checkedArchives.length} onClick={() => void restoreSelected()}><ArchiveRestore size={16} /> {t("Désarchiver la sélection")} ({checkedArchives.length})</button>}</div>
          {message && <p className="form-notice" role="status">{message}</p>}
          {nurseOnly && <div className="nurse-patient-table"><PaginatedTable headers={["Patient", "Date de naissance", "Âge", "Groupe sanguin", "Allergies"]} items={results} getKey={(patient) => patient.id} emptyLabel={query ? "Aucun patient ne correspond à la recherche." : "Aucun patient enregistré."} renderRow={(patient) => <tr key={patient.id}><th scope="row"><Link className="record-link" href={`${href}?fiche=${patient.id}`} scroll={false}>{patient.firstName} {patient.lastName}</Link></th><td>{patient.dateOfBirth ? formatDate(patient.dateOfBirth) : "—"}</td><td>{patient.dateOfBirth ? `${patientAge(patient.dateOfBirth) ?? "—"} ans` : "—"}</td><td>{patient.bloodGroup || "—"}</td><td>{patient.allergies || "Aucune allergie renseignée"}</td></tr>} /></div>}
          {!nurseOnly && <PaginatedTable headers={["", "Patient", "Date de naissance", "Téléphone", "Identité", "Actions"]} items={results} getKey={(patient) => patient.id} emptyLabel={query ? "Aucun patient ne correspond à la recherche." : "Aucun patient enregistré."} renderRow={(patient) => <tr key={patient.id} data-patient-id={patient.id} data-patient-name={`${patient.firstName} ${patient.lastName}`}><td><input type="checkbox" checked={(patient.isArchived ? checkedArchives : checkedActive).includes(patient.id)} onChange={() => patient.isArchived ? toggleArchive(patient.id) : toggleActive(patient.id)} aria-label={`Sélectionner ${patient.firstName} ${patient.lastName}`} /></td><th scope="row"><Link className="record-link" href={`${href}?fiche=${patient.id}`} scroll={false}>{patient.firstName} {patient.lastName}</Link></th><td>{patient.dateOfBirth ? formatDay(patient.dateOfBirth) : "—"}</td><td>{patient.phone || "—"}</td><td>{patient.cin || patient.passportCode ? <div className="identity-tags">{patient.cin && <span className="identity-document"><span className="identity-tag identity-tag-cin">CIN</span><span className="identity-value">{patient.cin}</span></span>}{patient.passportCode && <span className="identity-document"><span className="identity-tag identity-tag-residence">Carte de séjour</span><span className="identity-value">{patient.passportCode}</span></span>}</div> : <StatusPill label="À vérifier" tone="amber" />}</td><td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${patient.id}`} scroll={false} title="Modifier" aria-label={`Modifier ${patient.firstName} ${patient.lastName}`}><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title={patient.isArchived ? "Désarchiver" : "Archiver"} aria-label={`${patient.isArchived ? "Désarchiver" : "Archiver"} ${patient.firstName} ${patient.lastName}`} onClick={() => setMessage("Traitement en cours…")}><Archive size={15} /></button></td></tr>} />}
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
  const bloodGroups = clinic?.data.bloodGroups ?? [];
  return (
    <EditorDialog title={patient ? `${patient.firstName} ${patient.lastName}` : "Ajouter un patient"} closeHref={closeHref} onClose={onClose}>
      <EditorForm closeHref={closeHref} onSave={(data, fields) => savePatient(data, patient?.id, {
        firstName: readField(fields, "firstName"), lastName: readField(fields, "lastName"),
        dateOfBirth: readField(fields, "dateOfBirth"), phone: readField(fields, "phone"),
        bloodGroup: readField(fields, "bloodGroup"), allergies: readField(fields, "allergies"),
        cin: readField(fields, "cin"), passportCode: readField(fields, "passportCode"),
      })}>
        <div className="form-grid">
          <Field label="Prénom"><input name="firstName" defaultValue={patient?.firstName} required maxLength={80} /></Field>
          <Field label="Nom"><input name="lastName" defaultValue={patient?.lastName} required maxLength={80} /></Field>
          <Field label="Date de naissance"><input name="dateOfBirth" type="date" max={clinicDay()} defaultValue={patient?.dateOfBirth} /></Field>
          <Field label="Groupe sanguin"><SelectMenu name="bloodGroup" defaultValue={patient?.bloodGroup ?? ""} ariaLabel="Groupe sanguin" options={[{ value: "", label: "Non renseigné" }, ...bloodGroups.map((group) => ({ value: group.label, label: group.label, translateLabel: false }))]} /></Field>
          <Field label="Allergies" wide><textarea name="allergies" defaultValue={patient?.allergies} maxLength={1000} placeholder="Aucune allergie connue ou préciser les allergies" rows={3} /></Field>
          <Field label="Téléphone"><input name="phone" type="tel" defaultValue={patient?.phone} maxLength={30} /></Field>
          <Field label="CIN"><input name="cin" defaultValue={patient?.cin} maxLength={32} /></Field>
          <Field label="Passeport / carte de séjour"><input name="passportCode" defaultValue={patient?.passportCode} maxLength={32} /></Field>
        </div>
        <p className="form-note">Renseignez obligatoirement une CIN ou un passeport / une carte de séjour, mais jamais les deux.</p>
      </EditorForm>
    </EditorDialog>
  );
}

