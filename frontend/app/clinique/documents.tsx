"use client";

import Link from "next/link";
import { useState } from "react";
import { EditorDialog, EditorForm, EditorUnavailable, Field, LoadingPanel, ModuleHeading, PaginatedTable, SearchField, SelectMenu, readField } from "../shared/components";
import { useClinic } from "./clinic-provider";
import { documentTypes, formatRecordedDate, matchesSearch, patientName, type ClinicData, type DocumentReference } from "./model";
import { addDocument } from "./rules";
import { useLanguage } from "../i18n";

const href = "/documents";

export function DocumentsView({ editor, consultationId }: { editor?: string; consultationId?: string }) {
  const clinic = useClinic();
  const { t } = useLanguage();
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
          <PaginatedTable headers={["Titre", "Type", "Patient", "Ajouté le"]} items={results} getKey={({ document }) => document.id} emptyLabel="Aucun document ne correspond à la recherche." renderRow={({ document, patient }) => <tr key={document.id}><th scope="row"><Link className="record-link" href={`${href}?fiche=${document.id}`} scroll={false}>{document.title}</Link></th><td>{t(documentTypes[document.type])}</td><td>{patient}</td><td className="nowrap">{formatRecordedDate(document.createdAt)}</td></tr>} />
        </section>
      ) : <LoadingPanel />}

      {data && editor === "nouveau" && <DocumentEditor key={consultationId ?? "nouveau"} data={data} consultationId={consultationId} />}
      {data && editor && editor !== "nouveau" && (selected ? (
        <EditorDialog key={selected.document.id} title={selected.document.title} closeHref={href}>
          <EditorForm closeHref={href}>
            <dl className="record-details">
              <div><dt>{t("Type")}</dt><dd>{t(documentTypes[selected.document.type])}</dd></div>
              <div><dt>{t("Patient")}</dt><dd>{selected.patient}</dd></div>
              <div><dt>{t("Ajouté le")}</dt><dd>{formatRecordedDate(selected.document.createdAt)}</dd></div>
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
              <SelectMenu name="type" required ariaLabel="Type de document" placeholder="Sélectionner un type" options={Object.entries(documentTypes).map(([value, label]) => ({ value, label }))} />
            </Field>
            <Field label="Consultation" wide>
              <SelectMenu name="consultationId" defaultValue={selected ?? ""} required ariaLabel="Consultation" placeholder="Sélectionner une consultation" options={data.consultations.map((entry) => ({ value: entry.id, label: `${patientName(data.patients, entry.patientId)} · ${formatRecordedDate(entry.createdAt)} · ${entry.validatedAt ? "Validée" : "Brouillon"}` }))} />
            </Field>
          </div>
        </EditorForm>
      ) : (
        <EditorForm closeHref={href}><Link className="record-link" href="/consultations?nouveau=1">Créer une consultation pour y rattacher le document</Link></EditorForm>
      )}
    </EditorDialog>
  );
}
