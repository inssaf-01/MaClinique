"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, Pencil } from "lucide-react";
import { authenticatedFetch } from "../auth-client";
import { EditorDialog, EditorForm, EditorUnavailable, Field, LoadingPanel, ModuleHeading, PaginatedTable, SearchField, SelectMenu, StatusPill, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { clinicDay, formatDay as formatDate, matchesSearch, type Patient } from "./model";
import { savePatient } from "./rules";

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
  const clinic = useClinic();
  const [query, setQuery] = useState("");
  const [archiveFilter, setArchiveFilter] = useState<"active" | "archived" | "all">("active");
  const [message, setMessage] = useState<string>();
  const [archiveCandidate, setArchiveCandidate] = useState<{ id: string; name: string; appointments: number; consultations: number; operations: number }>();
  const activePatients = clinic?.data.patients ?? [];
  const archivedPatients = clinic?.data.archivedPatients ?? [];
  const patients = [...activePatients, ...archivedPatients];
  const results = patients
    .filter((patient) => archiveFilter === "all" || (archiveFilter === "archived" ? patient.isArchived : !patient.isArchived))
    .filter((patient) => matchesSearch(query, patient.firstName, patient.lastName, patient.cin, patient.passportCode, patient.phone))
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr") || a.firstName.localeCompare(b.firstName, "fr"));
  const selected = activePatients.find((patient) => patient.id === editor);

  async function archivePatient(id: string, name: string, confirmed = false) {
    const archived = activePatients.some((patient) => patient.id === id);
    if (archived && !confirmed) {
      const summaryResponse = await authenticatedFetch(apiBase, `/clinic/patients/${id}/archive-summary`);
      const summary = await summaryResponse.json().catch(() => null);
      if (!summaryResponse.ok || !summary) { setMessage("Impossible de vérifier les éléments liés à ce patient."); return; }
      setArchiveCandidate({ id, name, appointments: summary.appointments ?? 0, consultations: summary.consultations ?? 0, operations: summary.operations ?? 0 });
      return;
    }
    const response = await authenticatedFetch(apiBase, `/clinic/patients/${id}/archive`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ archived }) });
    if (!response.ok) { setMessage(archived ? "Impossible d’archiver ce patient." : "Impossible de désarchiver ce patient."); return; }
    setMessage(`Patient ${name} ${archived ? "archivé" : "désarchivé"}.`);
    window.location.reload();
  }

  return (
    <>
      <ModuleHeading title="Patients" description="Annuaire et fiches administratives de l’établissement." action={{ href: `${href}?nouveau=1`, label: "Ajouter un patient" }} />
      {clinic ? (
        <section className="panel module-panel" aria-label="Annuaire des patients" onClick={(event) => {
          const target = event.target as HTMLElement;
          const button = target.closest('button[title="Archiver"],button[title="Désarchiver"]');
          const row = target.closest("tr[data-patient-id]") as HTMLElement | null;
          if (button && row?.dataset.patientId) void archivePatient(row.dataset.patientId, row.dataset.patientName ?? "");
        }}>
          <div className="module-toolbar"><SearchField label="Rechercher un patient" value={query} onChange={setQuery} /><label className="form-field compact-field"><span>État</span><SelectMenu value={archiveFilter} onChange={(value) => setArchiveFilter(value as typeof archiveFilter)} ariaLabel="État des patients" options={[{ value: "active", label: "Patients actifs" }, { value: "archived", label: "Patients archivés" }, { value: "all", label: "Tous les patients" }]} /></label></div>
          {message && <p className="form-notice" role="status">{message}</p>}
          <PaginatedTable headers={["Patient", "Date de naissance", "Téléphone", "Identité", "Actions"]} items={results} getKey={(patient) => patient.id} emptyLabel={query ? "Aucun patient ne correspond à la recherche." : "Aucun patient enregistré."} renderRow={(patient) => <tr key={patient.id} data-patient-id={patient.id} data-patient-name={`${patient.firstName} ${patient.lastName}`}><th scope="row"><Link className="record-link" href={`${href}?fiche=${patient.id}`} scroll={false}>{patient.firstName} {patient.lastName}</Link></th><td>{patient.dateOfBirth ? formatDay(patient.dateOfBirth) : "—"}</td><td>{patient.phone || "—"}</td><td>{patient.cin || patient.passportCode ? <div className="identity-tags">{patient.cin && <span className="identity-document"><span className="identity-tag identity-tag-cin">CIN</span><span className="identity-value">{patient.cin}</span></span>}{patient.passportCode && <span className="identity-document"><span className="identity-tag identity-tag-residence">Carte de séjour</span><span className="identity-value">{patient.passportCode}</span></span>}</div> : <StatusPill label="À vérifier" tone="amber" />}</td><td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${patient.id}`} scroll={false} title="Modifier" aria-label={`Modifier ${patient.firstName} ${patient.lastName}`}><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title={patient.isArchived ? "Désarchiver" : "Archiver"} aria-label={`${patient.isArchived ? "Désarchiver" : "Archiver"} ${patient.firstName} ${patient.lastName}`} onClick={() => setMessage("Traitement en cours…")}><Archive size={15} /></button></td></tr>} />
        </section>
      ) : <LoadingPanel />}
      {clinic && editor && (editor === "nouveau" || selected
        ? <PatientEditor key={editor} patient={selected} />
        : <EditorUnavailable closeHref={href} />)}
      {archiveCandidate && <EditorDialog title="Archiver ce patient ?" closeHref={href} className="archive-confirm-dialog"><div className="archive-summary"><p>Le patient <strong>{archiveCandidate.name}</strong> possède actuellement :</p><ul><li><strong>{archiveCandidate.appointments}</strong> rendez-vous (y compris en attente et à venir)</li><li><strong>{archiveCandidate.consultations}</strong> consultation(s)</li><li><strong>{archiveCandidate.operations}</strong> opération(s)</li></ul><p className="form-note">Ces éléments seront conservés et marqués « Patient archivé ». Ils ne seront plus proposés dans les vues actives.</p><div className="editor-actions"><button type="button" className="secondary-button" onClick={() => setArchiveCandidate(undefined)}>Annuler</button><button type="button" className="primary-button" onClick={() => { const candidate = archiveCandidate; setArchiveCandidate(undefined); void archivePatient(candidate.id, candidate.name, true); }}>Archiver le patient</button></div></div></EditorDialog>}
    </>
  );
}

function PatientEditor({ patient }: { patient?: Patient }) {
  return (
    <EditorDialog title={patient ? `${patient.firstName} ${patient.lastName}` : "Ajouter un patient"} closeHref={href}>
      <EditorForm closeHref={href} onSave={(data, fields) => savePatient(data, patient?.id, {
        firstName: readField(fields, "firstName"), lastName: readField(fields, "lastName"),
        dateOfBirth: readField(fields, "dateOfBirth"), phone: readField(fields, "phone"),
        cin: readField(fields, "cin"), passportCode: readField(fields, "passportCode"),
      })}>
        <div className="form-grid">
          <Field label="Prénom"><input name="firstName" defaultValue={patient?.firstName} required maxLength={80} /></Field>
          <Field label="Nom"><input name="lastName" defaultValue={patient?.lastName} required maxLength={80} /></Field>
          <Field label="Date de naissance"><input name="dateOfBirth" type="date" max={clinicDay()} defaultValue={patient?.dateOfBirth} /></Field>
          <Field label="Téléphone"><input name="phone" type="tel" defaultValue={patient?.phone} maxLength={30} /></Field>
          <Field label="CIN"><input name="cin" defaultValue={patient?.cin} maxLength={32} /></Field>
          <Field label="Passeport / carte de séjour"><input name="passportCode" defaultValue={patient?.passportCode} maxLength={32} /></Field>
        </div>
        <p className="form-note">Renseignez obligatoirement une CIN ou un passeport / une carte de séjour, mais jamais les deux.</p>
      </EditorForm>
    </EditorDialog>
  );
}
