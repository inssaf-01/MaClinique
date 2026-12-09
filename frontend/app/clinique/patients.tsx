"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, Pencil } from "lucide-react";
import { EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading, SearchField, StatusPill, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { clinicDay, formatDay, matchesSearch, type Patient } from "./model";
import { savePatient } from "./rules";

const href = "/patients";

export function PatientsView({ editor }: { editor?: string }) {
  const clinic = useClinic();
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string>();
  const patients = clinic?.data.patients ?? [];
  const results = patients
    .filter((patient) => matchesSearch(query, patient.firstName, patient.lastName, patient.cin, patient.passportCode, patient.phone))
    .sort((a, b) => a.lastName.localeCompare(b.lastName, "fr") || a.firstName.localeCompare(b.firstName, "fr"));
  const selected = patients.find((patient) => patient.id === editor);

  return (
    <>
      <ModuleHeading title="Patients" description="Annuaire et fiches administratives de l’établissement." action={{ href: `${href}?nouveau=1`, label: "Ajouter un patient" }} />
      {clinic ? (
        <section className="panel module-panel" aria-label="Annuaire des patients">
          <div className="module-toolbar"><SearchField label="Rechercher un patient" value={query} onChange={setQuery} /></div>
          {message && <p className="form-notice" role="status">{message}</p>}
          {results.length ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Résultats de la recherche de patients">
              <table className="module-table">
                <thead><tr><th scope="col">Patient</th><th scope="col">Date de naissance</th><th scope="col">Téléphone</th><th scope="col">Identité</th><th scope="col" className="actions-column">Actions</th></tr></thead>
                <tbody>
                  {results.map((patient) => (
                    <tr key={patient.id}>
                      <th scope="row"><Link className="record-link" href={`${href}?fiche=${patient.id}`} scroll={false}>{patient.firstName} {patient.lastName}</Link></th>
                      <td>{patient.dateOfBirth ? formatDay(patient.dateOfBirth) : "—"}</td>
                      <td>{patient.phone || "—"}</td>
                      <td>
                        {patient.cin || patient.passportCode ? (
                          <div className="cell-lines">
                            {patient.cin && <span>CIN {patient.cin}</span>}
                            {patient.passportCode && <span>Passeport {patient.passportCode}</span>}
                          </div>
                        ) : <StatusPill label="À vérifier" tone="amber" />}
                      </td>
                      <td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${patient.id}`} scroll={false} title="Modifier" aria-label={`Modifier ${patient.firstName} ${patient.lastName}`}><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title="Archiver" aria-label={`Archiver ${patient.firstName} ${patient.lastName}`} onClick={() => setMessage("L’archivage des patients sera disponible après activation du statut d’archivage.")}><Archive size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState>{query ? "Aucun patient ne correspond à la recherche." : "Aucun patient enregistré."}</EmptyState>}
        </section>
      ) : <LoadingPanel />}
      {clinic && editor && (editor === "nouveau" || selected
        ? <PatientEditor key={editor} patient={selected} />
        : <EditorUnavailable closeHref={href} />)}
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
