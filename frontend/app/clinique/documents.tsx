"use client";

import Link from "next/link";
import { useState } from "react";
import { EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading, SearchField, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { documentTypes, formatRecordedDate, matchesSearch, patientName, type ClinicData, type DocumentReference } from "./model";
import { addDocument } from "./rules";

const href = "/documents";

export function DocumentsView({ editor, consultationId }: { editor?: string; consultationId?: string }) {
  const clinic = useClinic();
  const [query, setQuery] = useState("");
  const data = clinic?.data;
  const documents = data?.documents.map((document) => {
    const consultation = data.consultations.find((entry) => entry.id === document.consultationId);
    return { document, patient: patientName(data.patients, consultation?.patientId ?? "") };
  }) ?? [];
  const results = documents.filter(({ document, patient }) => matchesSearch(query, document.title, documentTypes[document.type], patient)).reverse();
  const selected = documents.find(({ document }) => document.id === editor);

  return (
    <>
      <ModuleHeading title="Documents" description="Registre des références associées aux consultations." action={{ href: `${href}?nouveau=1`, label: "Référencer un document" }} />
      {data ? (
        <section className="panel module-panel" aria-label="Registre des documents">
          <div className="module-toolbar"><SearchField label="Rechercher un document" value={query} onChange={setQuery} /></div>
          {results.length ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Liste des références documentaires">
              <table className="module-table">
                <thead><tr><th scope="col">Titre</th><th scope="col">Type</th><th scope="col">Patient</th><th scope="col">Ajouté le</th></tr></thead>
                <tbody>
                  {results.map(({ document, patient }) => (
                    <tr key={document.id}>
                      <th scope="row"><Link className="record-link" href={`${href}?fiche=${document.id}`} scroll={false}>{document.title}</Link></th>
                      <td>{documentTypes[document.type]}</td><td>{patient}</td><td className="nowrap">{formatRecordedDate(document.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState>Aucun document ne correspond à la recherche.</EmptyState>}
        </section>
      ) : <LoadingPanel />}

      {data && editor === "nouveau" && <DocumentEditor key={consultationId ?? "nouveau"} data={data} consultationId={consultationId} />}
      {data && editor && editor !== "nouveau" && (selected ? (
        <EditorDialog key={selected.document.id} title={selected.document.title} closeHref={href}>
          <EditorForm closeHref={href}>
            <dl className="record-details">
              <div><dt>Type</dt><dd>{documentTypes[selected.document.type]}</dd></div>
              <div><dt>Patient</dt><dd>{selected.patient}</dd></div>
              <div><dt>Ajouté le</dt><dd>{formatRecordedDate(selected.document.createdAt)}</dd></div>
            </dl>
            <Link className="record-link" href={`/consultations?fiche=${selected.document.consultationId}`}>Ouvrir la consultation</Link>
          </EditorForm>
        </EditorDialog>
      ) : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function DocumentEditor({ data, consultationId }: { data: ClinicData; consultationId?: string }) {
  const selected = data.consultations.some((entry) => entry.id === consultationId) ? consultationId : "";
  return (
    <EditorDialog title="Référencer un document" closeHref={href}>
      {data.consultations.length ? (
        <EditorForm closeHref={href} onSave={(current, fields) => addDocument(current, {
          title: readField(fields, "title"), consultationId: readField(fields, "consultationId"), type: readField(fields, "type") as DocumentReference["type"],
        })}>
          <div className="form-grid">
            <Field label="Titre" wide><input name="title" maxLength={160} required /></Field>
            <Field label="Type">
              <select name="type" defaultValue="" required>
                <option value="" disabled>Sélectionner un type</option>
                {Object.entries(documentTypes).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Consultation" wide>
              <select name="consultationId" defaultValue={selected ?? ""} required>
                <option value="" disabled>Sélectionner une consultation</option>
                {data.consultations.map((entry) => <option value={entry.id} key={entry.id}>{patientName(data.patients, entry.patientId)} · {formatRecordedDate(entry.createdAt)} · {entry.validatedAt ? "Validée" : "Brouillon"}</option>)}
              </select>
            </Field>
          </div>
        </EditorForm>
      ) : (
        <EditorForm closeHref={href}><Link className="record-link" href="/consultations?nouveau=1">Créer une consultation pour y rattacher le document</Link></EditorForm>
      )}
    </EditorDialog>
  );
}
