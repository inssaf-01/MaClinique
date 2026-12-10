"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react";
import {
  DoctorField, EditorDialog, EditorForm, EditorUnavailable, Field, LoadingPanel, ModuleHeading, PaginatedTable,
  PatientField, SearchField, SelectMenu, readField,
} from "../shared/components";
import { useClinic } from "./clinic-provider";
import { getAuthSession } from "../auth-client";
import { appointmentTypes, clinicDay, formatDay, formatRecordedDate, matchesSearch, patientName, recordName, type Appointment, type ClinicData, type Consultation } from "./model";
import { isAppointmentScheduled, saveConsultation } from "./rules";
import { OperationEditor } from "./operations";
import { AppointmentEditor } from "./agenda";

const href = "/consultations";

function isUpcomingAppointment(entry: Appointment) {
  const end = new Date(`${entry.date}T${entry.endTime}:00`);
  return end.getTime() >= Date.now();
}

function isUpcomingSlot(entry: { date: string; endTime: string }) {
  return new Date(`${entry.date}T${entry.endTime}:00`).getTime() >= Date.now();
}

function dossierDoctorId(data: ClinicData, record: ClinicData["medicalRecords"][number]) {
  if (record.doctorId) return record.doctorId;
  return data.consultations.find((entry) => entry.medicalRecordId === record.id)?.doctorId
    ?? data.appointments.find((entry) => entry.medicalRecordId === record.id)?.doctorId
    ?? "";
}

function patientIdentifier(patient: ClinicData["patients"][number]) {
  if (patient.cin) return `CIN · ${patient.cin}`;
  if (patient.passportCode) return `Passeport / séjour · ${patient.passportCode}`;
  return `ID · ${patient.id.slice(0, 8).toUpperCase()}`;
}

export function ConsultationsView({ editor, appointmentId, dossierId, patientId, operationId }: { editor?: string; appointmentId?: string; dossierId?: string; patientId?: string; operationId?: string }) {
  const clinic = useClinic();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [dossierEditorId, setDossierEditorId] = useState<string | null>(null);
  const [dossierPrescriptionOnly, setDossierPrescriptionOnly] = useState(false);
  const [dossierNewPrescription, setDossierNewPrescription] = useState(false);
  const [dossierAppointmentId, setDossierAppointmentId] = useState<string | null>(null);
  const session = getAuthSession();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const scopedDoctor = hydrated && Boolean(session?.user.roles.includes("DOCTOR") && !session.user.isPlatformAdmin && !session.user.roles.includes("ADMIN"));
  const data = clinic?.data;
  // Un dossier médical reste lié à un patient et à un médecin en base, mais
  // l'écran de travail est regroupé par patient pour éviter les doublons.
  const uniquePatients = data ? Array.from(new Map(data.patients.map((patient) => [patient.id, patient])).values()) : [];
  const results = uniquePatients.map((patient) => {
    // L'identifiant patient est la clé métier : le nom sert uniquement à la recherche.
    const records = data!.medicalRecords.filter((record) => record.patientId === patient.id);
    const recordIds = new Set(records.map((record) => record.id));
    const appointments = data!.appointments.filter((entry) => entry.patientId === patient.id);
    const notes = data!.consultations
      .filter((entry) => entry.patientId === patient.id || (entry.medicalRecordId ? recordIds.has(entry.medicalRecordId) : false))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const doctorIds = Array.from(new Set([
      ...records.map((record) => record.doctorId),
      ...appointments.map((entry) => entry.doctorId),
      ...notes.map((entry) => entry.doctorId),
    ].filter(Boolean)));
    return { patient, records, appointments, notes, doctorIds, primaryRecord: records[0] };
  }).filter((entry) => entry.records.length > 0)
    .filter((entry) => (!status || entry.notes.some((note) => status === (note.validatedAt ? "validated" : "draft")))
      && matchesSearch(query, `${entry.patient.firstName} ${entry.patient.lastName}`, ...entry.doctorIds.map((id) => recordName(data!.doctors, id)))) ?? [];
  const dossier = data?.medicalRecords.find((entry) => entry.id === dossierId);
  const dossierPatient = dossier && data?.patients.find((entry) => entry.id === dossier.patientId);
  const dossierRecords = dossier && data ? data.medicalRecords.filter((entry) => entry.patientId === dossier.patientId) : [];
  const dossierRecordIds = new Set(dossierRecords.map((entry) => entry.id));
  const dossierAppointments = dossier && data ? data.appointments.filter((entry) => entry.patientId === dossier.patientId) : [];
  const dossierNotes = dossier && data ? data.consultations.filter((entry) => entry.patientId === dossier.patientId || (entry.medicalRecordId ? dossierRecordIds.has(entry.medicalRecordId) : false)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
  const dossierDoctors = dossier && data ? Array.from(new Set(dossierRecords.map((entry) => entry.doctorId))).map((id) => recordName(data.doctors, id)).filter((name) => name && name !== "—") : [];
  const dossierPastAppointments = [...dossierAppointments].filter((entry) => !isUpcomingAppointment(entry)).sort((a, b) => `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`));
  const dossierUpcomingAppointments = [...dossierAppointments].filter(isUpcomingAppointment).sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  const dossierOperations = dossier && data ? data.operations.filter((entry) => entry.patientId === dossier.patientId) : [];
  const dossierPastOperations = [...dossierOperations].filter((entry) => !isUpcomingSlot(entry)).sort((a, b) => `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`));
  const dossierUpcomingOperations = [...dossierOperations].filter(isUpcomingSlot).sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  const selected = data?.consultations.find((entry) => entry.id === editor || (editor === "nouveau" && entry.appointmentId && entry.appointmentId === appointmentId));
  const source = data?.appointments.find((entry) => entry.id === (selected?.appointmentId ?? appointmentId));
  const canOpen = selected || (editor === "nouveau" && (!patientId || data?.patients.some((entry) => entry.id === patientId)) && (!appointmentId || (source && isAppointmentScheduled(source.status))));

  return (
    <>
      {!dossierId && <ModuleHeading title="Dossiers médicaux" description="Un dossier par patient. Les rendez-vous et les notes de ses médecins y sont regroupés." />}
      {data && !dossierId ? (
        <section className="panel module-panel" aria-label="Dossiers médicaux">
          <div className="module-toolbar">
            <SearchField label="Rechercher par patient ou médecin" value={query} onChange={setQuery} />
            <SelectMenu className="filter-select" ariaLabel="Filtrer les dossiers médicaux" value={status} onChange={setStatus} options={[{ value: "", label: "Tous les dossiers" }, { value: "draft", label: "Avec brouillon" }, { value: "validated", label: "Avec note validée" }]} />
          </div>
          <PaginatedTable headers={["Patient", "Identifiant", ...(scopedDoctor ? [] : ["Médecin(s)"]), "Rendez-vous", "Notes médicales", "Dernière note", "Actions"]} items={results} getKey={(entry) => entry.patient.id} emptyLabel="Aucun dossier médical ne correspond à ces critères." renderRow={({ patient, records, appointments, notes, doctorIds, primaryRecord }) => {
            const doctorNames = doctorIds.map((id) => recordName(data.doctors, id)).filter((name) => name && name !== "—");
            const hasUrgentAppointment = appointments.some((entry) => entry.type === "URGENT" && isUpcomingAppointment(entry));
            return <tr key={patient.id}><th scope="row"><Link className="record-link" href={`/consultations/dossier?record=${primaryRecord?.id ?? ""}`}>{patient.firstName} {patient.lastName}</Link></th><td><span className="patient-identifier">{patientIdentifier(patient)}</span></td>{!scopedDoctor && <td><span className="table-secondary-text">{doctorNames.length ? doctorNames.join(" · ") : "Médecin à attribuer"}</span></td>}<td><div className="consultation-count-cell"><strong>{appointments.length}</strong>{hasUrgentAppointment && <span className="urgent-badge"><AlertTriangle size={13} aria-hidden="true" />Urgence</span>}</div></td><td>{notes.length}</td><td>{notes[0] ? formatRecordedDate(notes[0].createdAt) : "Aucune note"}</td><td className="table-actions actions-column"><Link className="table-action icon-action" href={`/consultations/dossier?record=${primaryRecord?.id ?? ""}`} title="Ouvrir le dossier médical" aria-label={`Ouvrir le dossier de ${patient.firstName} ${patient.lastName}`}><Pencil size={15} /></Link></td></tr>;
          }} />
        </section>
      ) : !data ? <LoadingPanel /> : null}

      {data && dossierPatient && !editor && <section className="panel dossier-page" aria-label={`Dossier médical de ${dossierPatient.firstName} ${dossierPatient.lastName}`}><header className="dossier-page-heading"><div><p className="eyebrow">Dossier médical</p><h2>{dossierPatient.firstName} {dossierPatient.lastName}</h2><p className="subheading">Historique des rendez-vous, notes et ordonnances.</p></div><Link className="secondary-button" href={href}>Retour aux dossiers</Link></header>
        <div className="dossier-summary"><div><span>Patient</span><strong>{dossierPatient.firstName} {dossierPatient.lastName}</strong></div><div><span>Médecin(s)</span><strong>{dossierDoctors.length ? dossierDoctors.join(" · ") : "Médecin à attribuer"}</strong></div><div><span>Activité</span><strong>{dossierAppointments.length} RDV · {dossierNotes.length} notes</strong></div><div><span>Opérations</span><strong>{dossierOperations.length ? `${dossierOperations.length} · ${dossierPastOperations.length} passée(s)` : "Aucune opération"}</strong></div></div>
        <div className="dossier-toolbar"><p className="form-note">Historique du dossier médical</p><button type="button" className="primary-button" onClick={() => { setDossierEditorId(dossierNotes[0]?.id ?? "nouveau"); setDossierPrescriptionOnly(false); setDossierNewPrescription(false); }}>Ajouter une note médicale</button></div>
        <div className="dossier-grid">
          <section className="dossier-section"><h3>Prochains rendez-vous</h3>{dossierUpcomingAppointments.map((entry) => <button type="button" className={`dossier-item dossier-item-button${entry.type === "URGENT" ? " dossier-item-urgent" : ""}`} onClick={() => setDossierAppointmentId(entry.id)} key={entry.id}><strong>{entry.type === "URGENT" && <AlertTriangle size={14} aria-label="Urgence" />} {formatDay(entry.date)} · {entry.startTime}{entry.type === "URGENT" && <span className="urgent-label">Urgence</span>}</strong><span>{entry.reason || "Rendez-vous médical"}</span></button>)}{!dossierUpcomingAppointments.length && <p className="form-note">Aucun prochain rendez-vous.</p>}</section>
          <section className="dossier-section"><h3>Rendez-vous passés</h3>{dossierPastAppointments.map((entry) => <button type="button" className="dossier-item dossier-item-button" onClick={() => setDossierAppointmentId(entry.id)} key={entry.id}><strong>{formatDay(entry.date)} · {entry.startTime}</strong><span>{entry.reason || "Rendez-vous médical"}</span></button>)}{!dossierPastAppointments.length && <p className="form-note">Aucun rendez-vous passé.</p>}</section>
          <section className="dossier-section"><h3>Notes médicales · récentes</h3>{dossierNotes.map((entry) => <button type="button" className="dossier-item dossier-item-button" onClick={() => { setDossierEditorId(entry.id); setDossierPrescriptionOnly(false); setDossierNewPrescription(false); }} key={entry.id}><strong>{formatRecordedDate(entry.createdAt)} · {entry.validatedAt ? "Validée" : "Brouillon"}</strong><span>{entry.diagnosis || "Diagnostic non renseigné"}</span><small>{entry.notes || "Aucune observation"}</small></button>)}{!dossierNotes.length && <p className="form-note">Aucune note médicale.</p>}</section>
          <section className="dossier-section"><div className="dossier-section-heading"><h3>Ordonnances liées aux rendez-vous</h3>{dossierNotes[0] && <button type="button" className="secondary-button dossier-add-button" onClick={() => { setDossierEditorId(dossierNotes[0].id); setDossierPrescriptionOnly(true); setDossierNewPrescription(true); }}>Ajouter une ordonnance</button>}</div>{dossierNotes.flatMap((entry) => (entry.prescriptions ?? []).map((prescription) => <div className="dossier-item" key={prescription.id}><strong>{prescription.validatedAt ? "Validée" : "Brouillon"}<button type="button" className="record-link dossier-edit-link dossier-inline-button" onClick={() => { setDossierEditorId(entry.id); setDossierPrescriptionOnly(true); setDossierNewPrescription(false); }}>Modifier</button></strong><small>{entry.appointmentId ? "Liée au rendez-vous" : "Liée à la note médicale"}</small>{prescription.items.map((item) => <span key={item.id}>{item.medicationName || "Médicament ou examen"}{item.dosage ? ` · ${item.dosage}` : ""}{item.frequency ? ` · ${item.frequency}` : ""}{item.duration ? ` · ${item.duration}` : ""}</span>)}</div>))}{!dossierNotes.some((entry) => (entry.prescriptions ?? []).length) && <p className="form-note">Aucune ordonnance. Utilisez « Ajouter une ordonnance » pour en créer une liée au rendez-vous.</p>}</section>
          <section className="dossier-section"><h3>Opérations</h3>{dossierOperations.length ? <><div className="dossier-operation-state">{dossierPastOperations.length ? `Oui · ${dossierPastOperations.length} opération(s) passée(s)` : "Aucune opération passée"}</div>{[...dossierUpcomingOperations, ...dossierPastOperations].map((entry) => <Link className="dossier-item" href={`${href}/dossier?record=${dossier?.id ?? ""}&operation=${entry.id}`} key={entry.id}><strong>{formatDay(entry.date)} · {entry.startTime}–{entry.endTime}</strong><span>{entry.title}</span><small>{entry.status}</small></Link>)}</> : <p className="form-note">Aucune opération enregistrée.</p>}</section>
        </div>
      </section>}

      {data && operationId && <OperationEditor data={data} operation={data.operations.find((entry) => entry.id === operationId)} closeHref={`${href}/dossier?record=${dossier?.id ?? ""}`} />}
      {data && dossierAppointmentId && <AppointmentEditor data={data} appointment={data.appointments.find((entry) => entry.id === dossierAppointmentId)} date={clinicDay()} closeHref={`${href}/dossier?record=${dossier?.id ?? ""}`} />}
      {data && dossierEditorId && <ConsultationEditor key={`${dossierEditorId}-${dossierPrescriptionOnly}-${dossierNewPrescription}`} data={data} record={data.consultations.find((entry) => entry.id === dossierEditorId)} initialDossierId={dossierId} prescriptionOnly={dossierPrescriptionOnly} newPrescription={dossierNewPrescription} />}

      {data && editor && (canOpen
        ? <ConsultationEditor key={selected?.id ?? source?.id ?? patientId ?? "nouveau"} data={data} record={selected} appointment={source} initialPatientId={patientId} initialDossierId={dossierId} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function ConsultationEditor({ data, record, appointment, initialPatientId, initialDossierId, prescriptionOnly = false, newPrescription = false }: { data: ClinicData; record?: Consultation; appointment?: Appointment; initialPatientId?: string; initialDossierId?: string; prescriptionOnly?: boolean; newPrescription?: boolean }) {
  const readOnly = false;
  const session = getAuthSession();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const dossier = initialDossierId ? data.medicalRecords.find((entry) => entry.id === initialDossierId) : undefined;
  const patientId = appointment?.patientId ?? record?.patientId ?? dossier?.patientId ?? initialPatientId;
  const doctorId = appointment?.doctorId ?? record?.doctorId ?? (dossier ? dossierDoctorId(data, dossier) : "");
  const isConnectedDoctor = hydrated && Boolean(session?.user.roles.includes("DOCTOR") && !session.user.roles.includes("ADMIN") && !session.user.isPlatformAdmin && session.user.doctorId);
  const [selectedPatientId, setSelectedPatientId] = useState(patientId ?? "");
  const patientAppointments = data.appointments.filter((entry) => entry.patientId === selectedPatientId && isAppointmentScheduled(entry.status));
  const relatedDocuments = data.documents.filter((document) => record && document.consultationId === record.id);
  const [prescriptions, setPrescriptions] = useState(record?.prescriptions ?? []);
  const [activePrescriptionId, setActivePrescriptionId] = useState(record?.prescriptions?.[0]?.id ?? "");
  const activePrescription = prescriptions.find((prescription) => prescription.id === activePrescriptionId);
  const [prescriptionId] = useState(() => crypto.randomUUID());
  const [prescriptionItems, setPrescriptionItems] = useState(prescriptionOnly && newPrescription ? [] : activePrescription?.items ?? []);
  const updatePrescriptionItems = (updater: (items: NonNullable<Consultation["prescriptions"]>[number]["items"]) => NonNullable<Consultation["prescriptions"]>[number]["items"]) => {
    setPrescriptionItems((items) => updater(items));
  };
  const selectPrescription = (id: string) => {
    const next = prescriptions.find((prescription) => prescription.id === id);
    setActivePrescriptionId(id);
    setPrescriptionItems(next?.items ?? []);
  };
  const addPrescription = () => {
    const id = crypto.randomUUID();
    setPrescriptions((items) => [...items, { id, consultationId: record?.id ?? "", appointmentId: appointment?.id ?? "", validatedAt: null, items: [] }]);
    setActivePrescriptionId(id);
    setPrescriptionItems([]);
  };

  return (
    <EditorDialog title={prescriptionOnly ? "Ordonnance" : record ? "Dossier médical" : "Nouvelle note médicale"} closeHref={initialDossierId ? `${href}/dossier?record=${initialDossierId}` : href} className="medical-note-dialog">
      <EditorForm
        closeHref={href}
        saveLabel={record?.validatedAt ? "Repasser en brouillon" : "Enregistrer le brouillon"}
        validateLabel="Valider la note médicale"
        onSave={(current, fields, validate) => saveConsultation(current, record?.id, {
          appointmentId: appointment?.id ?? record?.appointmentId ?? readField(fields, "appointmentId"), patientId: readField(fields, "patientId"), doctorId: readField(fields, "doctorId"),
          notes: prescriptionOnly ? (record?.notes ?? "") : readField(fields, "notes"), diagnosis: prescriptionOnly ? (record?.diagnosis ?? "") : readField(fields, "diagnosis"),
            prescriptions: JSON.parse(readField(fields, "prescriptions") || "[]"),
          }, validate)}
      >
        <div className="form-grid">
          {appointment || initialPatientId ? <PatientField patients={data.patients} value={patientId} locked /> : <Field label="Patient"><select name="patientId" value={selectedPatientId} onChange={(event) => setSelectedPatientId(event.target.value)} required><option value="" disabled>Sélectionner un patient</option>{data.patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.firstName} {patient.lastName}</option>)}</select></Field>}
          {!appointment && <Field label="Rendez-vous lié"><select name="appointmentId" defaultValue={record?.appointmentId ?? ""} disabled={!selectedPatientId}><option value="">Aucun rendez-vous</option>{patientAppointments.map((entry) => <option key={entry.id} value={entry.id}>{appointmentTypes[entry.type ?? "CONSULTATION"]} · {formatDay(entry.date)} à {entry.startTime}</option>)}</select></Field>}
          {isConnectedDoctor ? <input type="hidden" name="doctorId" value={session!.user.doctorId!} /> : appointment || (dossier && doctorId && data.doctors.some((entry) => entry.id === doctorId)) ? <Field label="Médecin"><input readOnly value={recordName(data.doctors, doctorId)} /><input type="hidden" name="doctorId" value={doctorId} /></Field> : <DoctorField doctors={data.doctors} value={doctorId} locked={false} />}
          {!prescriptionOnly && <Field label="Observations" wide><textarea name="notes" defaultValue={record?.notes} rows={4} maxLength={8000} readOnly={readOnly} /></Field>}
          {!prescriptionOnly && <Field label="Diagnostic" wide><textarea name="diagnosis" defaultValue={record?.diagnosis} rows={2} maxLength={2000} readOnly={readOnly} /></Field>}
          {prescriptionOnly && <Field label="Ordonnance" wide><div className="prescription-editor"><input type="hidden" name="prescriptions" value={JSON.stringify(prescriptionItems.length ? [{ id: record?.prescriptions?.[0]?.id ?? crypto.randomUUID(), consultationId: record?.id ?? "", appointmentId: appointment?.id ?? record?.appointmentId ?? "", validatedAt: record?.prescriptions?.[0]?.validatedAt ?? null, items: prescriptionItems }] : [])} /><div className="prescription-heading"><div><strong>{record?.prescriptions?.[0] ? "Ordonnance existante" : "Nouvelle ordonnance"}</strong><small>Une ordonnance peut contenir un ou plusieurs médicaments ou examens.</small></div><button type="button" className="secondary-button" onClick={() => setPrescriptionItems((items) => [...items, { id: crypto.randomUUID(), medicationId: "", medicationName: "", dosage: "", frequency: "", duration: "", instructions: "" }])}><Plus size={14} /> Ajouter un médicament / examen</button></div>{prescriptionItems.map((item, index) => <div className="prescription-row" key={item.id}><input placeholder="Médicament ou examen" value={item.medicationName} onChange={(event) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, medicationName: event.target.value } : row))} /><input placeholder="Dosage" value={item.dosage} onChange={(event) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, dosage: event.target.value } : row))} /><input placeholder="Fréquence" value={item.frequency} onChange={(event) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, frequency: event.target.value } : row))} /><input placeholder="Durée / consignes" value={item.duration} onChange={(event) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, duration: event.target.value } : row))} /><button type="button" className="table-action danger icon-action" title="Supprimer le médicament" aria-label="Supprimer le médicament" onClick={() => setPrescriptionItems((items) => items.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={14} /></button></div>)}{!prescriptionItems.length && <p className="form-note">Aucun médicament ou examen ajouté.</p>}</div></Field>}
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
