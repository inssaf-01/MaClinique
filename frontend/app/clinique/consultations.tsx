"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, Pencil } from "lucide-react";
import {
  DoctorField, EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading,
  PatientField, SearchField, readField,
} from "../shared/components";
import { useClinic } from "./clinic-provider";
import { getAuthSession } from "../auth-client";
import { formatDay, formatRecordedDate, matchesSearch, patientName, recordName, type Appointment, type ClinicData, type Consultation } from "./model";
import { isAppointmentScheduled, saveConsultation } from "./rules";

const href = "/consultations";

export function ConsultationsView({ editor, appointmentId }: { editor?: string; appointmentId?: string }) {
  const clinic = useClinic();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [message, setMessage] = useState<string>();
  const data = clinic?.data;
  const results = data?.consultations
    .filter((entry) => (!status || status === (entry.validatedAt ? "validated" : "draft")) && matchesSearch(query, patientName(data.patients, entry.patientId), recordName(data.doctors, entry.doctorId)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) ?? [];
  const selected = data?.consultations.find((entry) => entry.id === editor || (editor === "nouveau" && entry.appointmentId && entry.appointmentId === appointmentId));
  const source = data?.appointments.find((entry) => entry.id === (selected?.appointmentId ?? appointmentId));
  const canOpen = selected || (editor === "nouveau" && (!appointmentId || (source && isAppointmentScheduled(source.status))));

  function changeStatus(entry: Consultation, value: string) {
    if (!clinic) return;
    const failure = clinic.save((current) => saveConsultation(current, entry.id, {
      appointmentId: entry.appointmentId, patientId: entry.patientId, doctorId: entry.doctorId,
      notes: entry.notes, diagnosis: entry.diagnosis,
    }, value === "validated"));
    if (failure) setMessage(failure);
  }

  return (
    <>
      <ModuleHeading title="Consultations" description="Brouillons et consultations validées." action={{ href: `${href}?nouveau=1`, label: "Nouvelle consultation" }} />
      {data ? (
        <section className="panel module-panel" aria-label="Registre des consultations">
          <div className="module-toolbar">
            <SearchField label="Rechercher par patient ou médecin" value={query} onChange={setQuery} />
            <select className="filter-select" aria-label="Filtrer les consultations" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tous les statuts</option><option value="draft">Brouillons</option><option value="validated">Validées</option>
            </select>
          </div>
          {message && <p className="form-notice" role="status">{message}</p>}
          {results.length ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Liste des consultations">
              <table className="module-table consultations-table">
                <thead><tr><th scope="col">Patient</th><th scope="col">Médecin</th><th scope="col">Diagnostic</th><th scope="col">Notes</th><th scope="col">Créée le</th><th scope="col">Statut</th><th scope="col" className="actions-column">Actions</th></tr></thead>
                <tbody>
                  {results.map((entry) => (
                    <tr key={entry.id}>
                      <th scope="row"><Link className="record-link" href={`${href}?fiche=${entry.id}`} scroll={false}>{patientName(data.patients, entry.patientId)}</Link></th>
                      <td>{recordName(data.doctors, entry.doctorId)}</td>
                      <td className="cell-preview" title={entry.diagnosis || "Aucun diagnostic renseigné"}>{entry.diagnosis || "—"}</td>
                      <td className="cell-preview notes-preview" title={entry.notes || "Aucune note renseignée"}><span className="notes-preview-text">{entry.notes || "—"}</span></td>
                      <td className="nowrap">{formatRecordedDate(entry.createdAt)}</td>
                      <td><select className="status-select" aria-label="Modifier le statut" value={entry.validatedAt ? "validated" : "draft"} onChange={(event) => changeStatus(entry, event.target.value)}><option value="draft">Brouillon</option><option value="validated">Validée</option></select></td>
                      <td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${entry.id}`} scroll={false} title="Modifier" aria-label="Modifier la consultation"><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title="Archiver" aria-label="Archiver la consultation" onClick={() => setMessage("L’archivage des consultations sera disponible avec le statut d’archivage.")}><Archive size={15} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState>Aucune consultation ne correspond à ces critères.</EmptyState>}
        </section>
      ) : <LoadingPanel />}

      {data && editor && (canOpen
        ? <ConsultationEditor key={selected?.id ?? source?.id ?? "nouveau"} data={data} record={selected} appointment={source} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function ConsultationEditor({ data, record, appointment }: { data: ClinicData; record?: Consultation; appointment?: Appointment }) {
  const readOnly = false;
  const session = getAuthSession();
  const isConnectedDoctor = Boolean(session?.user.roles.includes("DOCTOR") && session.user.doctorId);
  const patientId = appointment?.patientId ?? record?.patientId;
  const doctorId = appointment?.doctorId ?? record?.doctorId;
  const relatedDocuments = data.documents.filter((document) => record && document.consultationId === record.id);

  return (
    <EditorDialog title={record ? "Consultation" : "Nouvelle consultation"} closeHref={href}>
      <EditorForm
        closeHref={href}
        saveLabel={record?.validatedAt ? "Repasser en brouillon" : "Enregistrer le brouillon"}
        validateLabel="Valider la consultation"
        onSave={(current, fields, validate) => saveConsultation(current, record?.id, {
          appointmentId: appointment?.id ?? "", patientId: readField(fields, "patientId"), doctorId: readField(fields, "doctorId"),
          notes: readField(fields, "notes"), diagnosis: readField(fields, "diagnosis"),
        }, validate)}
      >
        <div className="form-grid">
          <PatientField patients={data.patients} value={patientId} locked={readOnly || Boolean(appointment)} />
          {isConnectedDoctor ? <input type="hidden" name="doctorId" value={session!.user.doctorId!} /> : appointment ? <Field label="Médecin"><input readOnly value={recordName(data.doctors, doctorId ?? "")} /><input type="hidden" name="doctorId" value={doctorId ?? ""} /></Field> : <DoctorField doctors={data.doctors} value={doctorId} locked={readOnly} />}
          <Field label="Observations" wide><textarea name="notes" defaultValue={record?.notes} rows={4} maxLength={8000} readOnly={readOnly} /></Field>
          <Field label="Diagnostic" wide><textarea name="diagnosis" defaultValue={record?.diagnosis} rows={2} maxLength={2000} readOnly={readOnly} /></Field>
        </div>
        {record?.validatedAt && <p className="form-note">Dernière validation le {formatRecordedDate(record.validatedAt)}.</p>}
        {appointment && <Link className="record-link" href={`/agenda?fiche=${appointment.id}`}>Rendez-vous du {formatDay(appointment.date)} à {appointment.startTime}</Link>}
        {record && (
          <div className="form-context">
            {relatedDocuments.map((document) => <Link className="record-link" href={`/documents?fiche=${document.id}`} key={document.id}>{document.title}</Link>)}
            <Link className="record-link" href={`/documents?nouveau=1&consultation=${record.id}`}>Référencer un document</Link>
          </div>
        )}
      </EditorForm>
    </EditorDialog>
  );
}
