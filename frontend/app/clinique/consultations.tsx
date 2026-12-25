"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, Pencil, Plus, Trash2 } from "lucide-react";
import {
  DoctorField, EditorDialog, EditorForm, EditorUnavailable, Field, LoadingPanel, ModuleHeading, PaginatedTable, StatusPill,
  PatientField, SearchField, SelectMenu, readField,
} from "../shared/components";
import { useClinic } from "./clinic-provider";
import { authenticatedFetch, getAuthSession } from "../auth-client";
import { appointmentStatuses, appointmentTypes, clinicDay, formatDay, formatRecordedDate, matchesSearch, operationStatuses, patientName, recordName, type Appointment, type ClinicData, type Consultation } from "./model";
import { isAppointmentScheduled, saveConsultation } from "./rules";
import { OperationEditor } from "./operations";
import { AppointmentEditor } from "./agenda";
import { useLanguage } from "../i18n";
import { fetchMedicalRecord } from "./api-client";
import { DocumentEditor, DocumentPreview } from "./documents";
import { PatientEditor } from "./patients";

const href = "/consultations";
type DossierTab = "overview" | "appointments" | "allergies" | "notes" | "prescriptions" | "operations" | "documents";

function isUpcomingAppointment(entry: Appointment) {
  const end = new Date(`${entry.date}T${entry.endTime}:00`);
  return end.getTime() >= Date.now();
}

function isActiveDossierAppointment(entry: Appointment) {
  return entry.status !== "COMPLETED" && entry.status !== "CANCELLED" && entry.status !== "NO_SHOW" && entry.status !== "ARCHIVED";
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

function prescriptionLinkLabel(data: ClinicData, appointmentId?: string) {
  if (!appointmentId) return "Liée à la note médicale";
  const appointment = data.appointments.find((entry) => entry.id === appointmentId);
  return appointment ? `Rendez-vous du ${formatDay(appointment.date)} à ${appointment.startTime}` : "Rendez-vous lié (date indisponible)";
}

function operationStateLabel(pastCount: number, upcomingCount: number) {
  const upcomingLabel = `${upcomingCount} opération${upcomingCount > 1 ? "s" : ""} à venir`;
  const pastLabel = `${pastCount} opération${pastCount > 1 ? "s" : ""} passée${pastCount > 1 ? "s" : ""}`;
  if (upcomingCount && pastCount) return `${upcomingLabel} · ${pastLabel}`;
  if (upcomingCount) return upcomingLabel;
  if (pastCount) return pastLabel;
  return "Aucune opération";
}

export function ConsultationsView({ editor, appointmentId, dossierId, patientId, operationId }: { editor?: string; appointmentId?: string; dossierId?: string; patientId?: string; operationId?: string }) {
  const clinic = useClinic();
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [appointmentQuery, setAppointmentQuery] = useState("");
  const [appointmentStatus, setAppointmentStatus] = useState("");
  const [noteQuery, setNoteQuery] = useState("");
  const [prescriptionQuery, setPrescriptionQuery] = useState("");
  const [operationQuery, setOperationQuery] = useState("");
  const [dossierEditorId, setDossierEditorId] = useState<string | null>(null);
  const [dossierPrescriptionOnly, setDossierPrescriptionOnly] = useState(false);
  const [dossierNewPrescription, setDossierNewPrescription] = useState(false);
  const [dossierPrescriptionId, setDossierPrescriptionId] = useState<string | null>(null);
  const [dossierTab, setDossierTab] = useState<DossierTab>("overview");
  const [dossierDocumentId, setDossierDocumentId] = useState<string | null>(null);
  const [dossierDocumentEditor, setDossierDocumentEditor] = useState(false);
  const [patientSafetyEditor, setPatientSafetyEditor] = useState(false);
  const [prescriptionMessage, setPrescriptionMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [remoteDossier, setRemoteDossier] = useState<Awaited<ReturnType<typeof fetchMedicalRecord>> | null>(null);
  useEffect(() => {
    if (!prescriptionMessage || prescriptionMessage.error) return;
    const timeout = window.setTimeout(() => setPrescriptionMessage(null), 1500);
    return () => window.clearTimeout(timeout);
  }, [prescriptionMessage]);
  const [dossierAppointmentId, setDossierAppointmentId] = useState<string | null>(null);
  const session = getAuthSession();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const scopedDoctor = hydrated && Boolean(session?.user.roles.includes("DOCTOR") && !session.user.isPlatformAdmin && !session.user.roles.includes("ADMIN"));
  const data = clinic?.data;
  useEffect(() => {
    const patient = dossierId && data?.medicalRecords.find((record) => record.id === dossierId)?.patientId;
    if (!patient) { setRemoteDossier(null); return; }
    let cancelled = false;
    void fetchMedicalRecord(patient).then((result) => { if (!cancelled) setRemoteDossier(result); }).catch(() => { if (!cancelled) setRemoteDossier(null); });
    return () => { cancelled = true; };
  }, [data?.medicalRecords, dossierId]);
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
  const dossierAppointments = dossier && data ? (remoteDossier?.appointments ?? data.appointments.filter((entry) => entry.patientId === dossier.patientId)) : [];
  const dossierActiveAppointments = dossierAppointments.filter(isActiveDossierAppointment);
  const dossierNotes = dossier && data ? (remoteDossier?.consultations ?? data.consultations.filter((entry) => entry.patientId === dossier.patientId || (entry.medicalRecordId ? dossierRecordIds.has(entry.medicalRecordId) : false))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
  const dossierDoctors = dossier && data ? Array.from(new Set(dossierRecords.map((entry) => entry.doctorId))).map((id) => recordName(data.doctors, id)).filter((name) => name && name !== "—") : [];
  const dossierPastAppointments = [...dossierAppointments].filter((entry) => !isUpcomingAppointment(entry)).sort((a, b) => `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`));
  const dossierUpcomingAppointments = [...dossierAppointments].filter(isUpcomingAppointment).sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  const matchesAppointmentFilter = (entry: Appointment) => (!appointmentStatus || entry.status === appointmentStatus)
    && matchesSearch(appointmentQuery, entry.reason ?? "", appointmentTypes[entry.type ?? "CONSULTATION"] ?? "", formatDay(entry.date));
  const filteredPastAppointments = dossierPastAppointments.filter(matchesAppointmentFilter);
  const filteredUpcomingAppointments = dossierUpcomingAppointments.filter(matchesAppointmentFilter);
  const filteredDossierNotes = dossierNotes.filter((entry) => matchesSearch(noteQuery, entry.diagnosis ?? "", entry.notes ?? "", entry.validatedAt ? "Validée" : "Brouillon"));
  const dossierOperations = dossier && data ? (remoteDossier?.operations ?? data.operations.filter((entry) => entry.patientId === dossier.patientId)) : [];
  const dossierDocuments = dossier && data ? (remoteDossier?.documents ?? data.documents.filter((entry) => entry.patientId === dossier.patientId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
  const filteredDossierOperations = dossierOperations.filter((entry) => matchesSearch(operationQuery, entry.title ?? "", operationStatuses[entry.status]?.label ?? "", formatDay(entry.date)));
  const dossierPastOperations = [...dossierOperations].filter((entry) => !isUpcomingSlot(entry)).sort((a, b) => `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`));
  const dossierUpcomingOperations = [...dossierOperations].filter(isUpcomingSlot).sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  const selected = data?.consultations.find((entry) => entry.id === editor || (editor === "nouveau" && entry.appointmentId && entry.appointmentId === appointmentId));
  const source = data?.appointments.find((entry) => entry.id === (selected?.appointmentId ?? appointmentId));
  const canOpen = selected || (editor === "nouveau" && (!patientId || data?.patients.some((entry) => entry.id === patientId)) && (!appointmentId || (source && isAppointmentScheduled(source.status))));

  async function validatePrescription(consultation: Consultation, prescription: NonNullable<Consultation["prescriptions"]>[number]) {
    if (!clinic || prescription.validatedAt) return;
    const updated = { ...prescription, validatedAt: new Date().toISOString() };
    const failure = clinic.save((current) => ({
      ...current,
      consultations: current.consultations.map((entry) => entry.id === consultation.id
        ? { ...entry, prescriptions: (entry.prescriptions ?? []).map((item) => item.id === prescription.id ? updated : item) }
        : entry),
    }));
    if (failure) { setPrescriptionMessage({ text: failure, error: true }); return; }
    try {
      await clinic.flush();
      setPrescriptionMessage({ text: "Ordonnance validée avec succès." });
    } catch {
      setPrescriptionMessage({ text: "La validation de l’ordonnance a échoué.", error: true });
    }
  }

  return (
    <>
      {!dossierId && <ModuleHeading title="Dossiers médicaux" description="Un dossier par patient. Les rendez-vous et les notes de ses médecins y sont regroupés." />}
      {clinic?.error && <p className="panel form-notice" role="alert">{clinic.error}</p>}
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

      {data && dossierPatient && !editor && <section className="panel dossier-page" aria-label={`${t("Dossier médical")} de ${dossierPatient.firstName} ${dossierPatient.lastName}`}><header className="dossier-page-heading"><div><p className="eyebrow">{t("Dossier médical")}</p><h2>{dossierPatient.firstName} {dossierPatient.lastName}</h2></div><Link className="secondary-button" href={href}>{t("Retour aux dossiers")}</Link></header>
        <div className="dossier-summary"><div><span>{t("Médecin(s)")}</span><strong>{dossierDoctors.length ? dossierDoctors.join(" · ") : t("Médecin à attribuer")}</strong></div><div><span>{t("Groupe sanguin")}</span><strong>{dossierPatient.bloodGroup || "—"}</strong></div><div><span>{t("Allergies")}</span><strong>{dossierPatient.allergies || t("Aucune allergie renseignée")}</strong></div><div><span>{t("Activité")}</span><strong>{dossierActiveAppointments.length} {t("RDV non terminés")} · {dossierNotes.length} {t("notes")}</strong></div><div><span>{t("Opérations")}</span><strong>{operationStateLabel(dossierPastOperations.length, dossierUpcomingOperations.length)}</strong></div></div>
        <div className="dossier-toolbar"><button type="button" className="primary-button" onClick={() => { setDossierEditorId("nouveau"); setDossierPrescriptionId(null); setDossierPrescriptionOnly(false); setDossierNewPrescription(false); }}>{t("Ajouter une note médicale")}</button></div>
        <nav className="dossier-tabs" aria-label={t("Sections du dossier médical")} role="tablist">{([{ value: "overview", label: "Vue d’ensemble" }, { value: "appointments", label: "Rendez-vous", count: dossierAppointments.length }, { value: "allergies", label: "Allergies" }, { value: "notes", label: "Notes médicales", count: dossierNotes.length }, { value: "prescriptions", label: "Ordonnances", count: dossierNotes.reduce((total, entry) => total + (entry.prescriptions?.length ?? 0), 0) }, { value: "operations", label: "Opérations", count: dossierOperations.length }, { value: "documents", label: "Documents", count: dossierDocuments.length }] as const).map((tab) => <button type="button" role="tab" aria-selected={dossierTab === tab.value} className={dossierTab === tab.value ? "active" : ""} key={tab.value} onClick={() => setDossierTab(tab.value)}>{t(tab.label)}{"count" in tab && <span className="dossier-tab-count">{tab.count}</span>}</button>)}</nav>
        {dossierTab !== "overview" && prescriptionMessage && <p className={prescriptionMessage.error ? "form-error" : "form-success"} role={prescriptionMessage.error ? "alert" : "status"}>{prescriptionMessage.text}</p>}
        {dossierTab !== "overview" && <div className={`dossier-grid dossier-tab-grid dossier-tab-${dossierTab}`}>
          {dossierTab === "appointments" && <><div className="dossier-appointments-filter"><SearchField label="Rechercher un rendez-vous" value={appointmentQuery} onChange={setAppointmentQuery} /><SelectMenu className="filter-select" ariaLabel="Filtrer les rendez-vous par statut" value={appointmentStatus} onChange={setAppointmentStatus} options={[{ value: "", label: "Tous les statuts" }, ...Object.entries(appointmentStatuses).map(([value, entry]) => ({ value, label: entry.label }))]} /></div><section className="dossier-section"><h3>Prochains rendez-vous</h3>{filteredUpcomingAppointments.map((entry) => <button type="button" className={`dossier-item dossier-item-button${entry.type === "URGENT" ? " dossier-item-urgent" : ""}`} onClick={() => setDossierAppointmentId(entry.id)} key={entry.id}><div className="dossier-appointment-heading"><strong>{formatDay(entry.date)} · {entry.startTime}</strong><StatusPill {...appointmentStatuses[entry.status]} /></div><span>{entry.reason || "Rendez-vous médical"}</span><small>{appointmentTypes[entry.type ?? "CONSULTATION"]} · {recordName(data.rooms, entry.roomId)}</small></button>)}{!filteredUpcomingAppointments.length && <p className="form-note">Aucun rendez-vous à venir ne correspond au filtre.</p>}</section><section className="dossier-section"><h3>Historique des rendez-vous</h3>{filteredPastAppointments.map((entry) => <button type="button" className="dossier-item dossier-item-button" onClick={() => setDossierAppointmentId(entry.id)} key={entry.id}><div className="dossier-appointment-heading"><strong>{formatDay(entry.date)} · {entry.startTime}</strong><StatusPill {...appointmentStatuses[entry.status]} /></div><span>{entry.reason || "Rendez-vous médical"}</span><small>{appointmentTypes[entry.type ?? "CONSULTATION"]} · {recordName(data.rooms, entry.roomId)}</small></button>)}{!filteredPastAppointments.length && <p className="form-note">Aucun rendez-vous passé ne correspond au filtre.</p>}</section></>}
          {dossierTab === "allergies" && <section className="dossier-section dossier-allergies-panel"><div className="dossier-section-heading"><div><h3>{t("Allergies et sécurité")}</h3><p className="section-description">{t("Informations à vérifier avant toute prise en charge.")}</p></div>{!session?.user.roles.includes("NURSE") && <button type="button" className="secondary-button" onClick={() => setPatientSafetyEditor(true)}>{dossierPatient.allergies ? t("Modifier les allergies") : t("Ajouter une allergie")}</button>}</div><div className={`dossier-allergy-card${dossierPatient.allergies ? " dossier-allergy-warning" : ""}`}><span>{t("Allergies connues")}</span><strong>{dossierPatient.allergies || t("Aucune allergie renseignée")}</strong></div></section>}
          {dossierTab === "notes" && <section className="dossier-section"><div className="dossier-section-heading"><h3>Notes médicales · récentes</h3><SearchField label="Rechercher une note médicale" value={noteQuery} onChange={setNoteQuery} /></div>{filteredDossierNotes.map((entry) => <button type="button" className="dossier-item dossier-item-button" onClick={() => { setDossierEditorId(entry.id); setDossierPrescriptionId(null); setDossierPrescriptionOnly(false); setDossierNewPrescription(false); }} key={entry.id}><strong>{formatRecordedDate(entry.createdAt)} · {entry.validatedAt ? "Validée" : "Brouillon"}</strong><span className="multiline-text">{entry.diagnosis || "Diagnostic non renseigné"}</span><small className="multiline-text">{entry.notes || "Aucune observation"}</small></button>)}{!filteredDossierNotes.length && <p className="form-note">Aucune note médicale ne correspond à la recherche.</p>}</section>}
          {dossierTab === "prescriptions" && <section className="dossier-section"><div className="dossier-section-heading"><h3>Ordonnances liées aux rendez-vous</h3><SearchField label="Rechercher une ordonnance" value={prescriptionQuery} onChange={setPrescriptionQuery} />{dossierNotes[0] && <button type="button" className="primary-button dossier-add-prescription" onClick={() => { setPrescriptionMessage(null); setDossierPrescriptionId(null); setDossierEditorId(dossierNotes[0].id); setDossierPrescriptionOnly(true); setDossierNewPrescription(true); }}>+ Ajouter une ordonnance</button>}</div>{dossierNotes.flatMap((entry) => (entry.prescriptions ?? []).filter((prescription) => matchesSearch(prescriptionQuery, ...(prescription.items ?? []).map((item) => `${item.medicationName} ${item.dosage} ${item.frequency}`))).map((prescription) => <article className="dossier-item dossier-prescription-item" key={prescription.id}><div className="dossier-prescription-heading"><strong className={prescription.validatedAt ? "prescription-status validated" : "prescription-status draft"}>{prescription.validatedAt ? "Validée" : "Brouillon"}</strong><div className="dossier-prescription-actions">{!prescription.validatedAt && <button type="button" className="prescription-validate-button" onClick={() => void validatePrescription(entry, prescription)}>Valider</button>}<button type="button" className="prescription-edit-button" onClick={() => { setPrescriptionMessage(null); setDossierPrescriptionId(prescription.id); setDossierEditorId(entry.id); setDossierPrescriptionOnly(true); setDossierNewPrescription(false); }}><Pencil size={13} /> Modifier</button></div></div><small>{entry.appointmentId ? "Liée au rendez-vous" : "Liée à la note médicale"}</small>{prescription.items.map((item) => <span key={item.id}>{item.medicationName || "Médicament ou examen"}{item.dosage ? ` · ${item.dosage}` : ""}{item.frequency ? ` · ${item.frequency}` : ""}{item.duration ? ` · ${item.duration}` : ""}</span>)}</article>))}{!dossierNotes.some((entry) => (entry.prescriptions ?? []).length) && <p className="form-note">Aucune ordonnance.</p>}</section>}
          {dossierTab === "operations" && <section className="dossier-section"><div className="dossier-section-heading"><h3>Opérations</h3><SearchField label="Rechercher une opération" value={operationQuery} onChange={setOperationQuery} /></div>{filteredDossierOperations.length ? <>{[...filteredDossierOperations].map((entry) => <Link className="dossier-item" href={`${href}/dossier?record=${dossier?.id ?? ""}&operation=${entry.id}`} key={entry.id}><div className="dossier-appointment-heading"><strong>{formatDay(entry.date)} · {entry.startTime}–{entry.endTime}</strong><StatusPill {...operationStatuses[entry.status]} /></div><span>{entry.title}</span><small>Opération · {recordName(data.rooms, entry.roomId)}</small></Link>)}</> : <p className="form-note">Aucune opération ne correspond à la recherche.</p>}</section>}
          {dossierTab === "documents" && <section className="dossier-section"><div className="dossier-section-heading"><div><h3>{t("Documents du patient")}</h3><p className="section-description">{t("Consultez et ajoutez les documents sans quitter le dossier médical.")}</p></div><button type="button" className="primary-button" onClick={() => setDossierDocumentEditor(true)}>+ {t("Ajouter un document médical")}</button></div>{dossierDocuments.length ? <div className="dossier-documents-list">{dossierDocuments.map((document) => <button type="button" className="dossier-document-card" onClick={() => setDossierDocumentId(document.id)} key={document.id}><span className="dossier-document-icon">{document.mimeType?.startsWith("image/") ? "IMG" : "PDF"}</span><span><strong>{document.title}</strong><small>{document.type} · {formatRecordedDate(document.createdAt)}{document.isPrivate ? ` · ${t("Document confidentiel")}` : ` · ${t("Document partagé")}`}</small></span><span className="dossier-document-open">{t("Consulter →")}</span></button>)}</div> : <p className="form-note">{t("Aucun document associé à ce dossier.")}</p>}</section>}
        </div>}
        <div className={`dossier-grid dossier-overview-grid${dossierTab === "overview" ? "" : " dossier-overview-hidden"}`}>
          <section className="dossier-section" data-tab-section="appointments"><h3>Prochains rendez-vous</h3>{dossierUpcomingAppointments.map((entry) => <button type="button" className={`dossier-item dossier-item-button${entry.type === "URGENT" ? " dossier-item-urgent" : ""}`} onClick={() => setDossierAppointmentId(entry.id)} key={entry.id}><div className="dossier-appointment-heading"><strong>{entry.type === "URGENT" && <AlertTriangle size={14} aria-label="Urgence" />} {formatDay(entry.date)} · {entry.startTime}{entry.type === "URGENT" && <span className="urgent-label">Urgence</span>}</strong><StatusPill {...appointmentStatuses[entry.status]} /></div><span>{entry.reason || "Rendez-vous médical"}</span><small>{appointmentTypes[entry.type ?? "CONSULTATION"]} · {recordName(data.rooms, entry.roomId)}</small></button>)}{!dossierUpcomingAppointments.length && <p className="form-note">Aucun prochain rendez-vous.</p>}</section>
          <section className="dossier-section"><h3>Rendez-vous passés</h3>{dossierPastAppointments.map((entry) => <button type="button" className="dossier-item dossier-item-button" onClick={() => setDossierAppointmentId(entry.id)} key={entry.id}><div className="dossier-appointment-heading"><strong>{formatDay(entry.date)} · {entry.startTime}</strong><StatusPill {...appointmentStatuses[entry.status]} /></div><span>{entry.reason || "Rendez-vous médical"}</span><small>{appointmentTypes[entry.type ?? "CONSULTATION"]} · {recordName(data.rooms, entry.roomId)}</small></button>)}{!dossierPastAppointments.length && <p className="form-note">Aucun rendez-vous passé.</p>}</section>
          <section className="dossier-section"><h3>Notes médicales · récentes</h3>{dossierNotes.map((entry) => <button type="button" className="dossier-item dossier-item-button" onClick={() => { setDossierEditorId(entry.id); setDossierPrescriptionOnly(false); setDossierNewPrescription(false); }} key={entry.id}><strong>{formatRecordedDate(entry.createdAt)} · {entry.validatedAt ? "Validée" : "Brouillon"}</strong><span className="multiline-text">{entry.diagnosis || "Diagnostic non renseigné"}</span><small className="multiline-text">{entry.notes || "Aucune observation"}</small></button>)}{!dossierNotes.length && <p className="form-note">Aucune note médicale.</p>}</section>
          <section className="dossier-section"><div className="dossier-section-heading"><h3>Ordonnances liées aux rendez-vous</h3>{dossierNotes[0] && <button type="button" className="primary-button dossier-add-prescription" onClick={() => { setPrescriptionMessage(null); setDossierPrescriptionId(null); setDossierEditorId(dossierNotes[0].id); setDossierPrescriptionOnly(true); setDossierNewPrescription(true); }}>+ Ajouter une ordonnance</button>}</div>{prescriptionMessage && <p className={prescriptionMessage.error ? "form-error" : "form-success"} role={prescriptionMessage.error ? "alert" : "status"}>{prescriptionMessage.text}</p>}{dossierNotes.flatMap((entry) => (entry.prescriptions ?? []).map((prescription) => <article className="dossier-item dossier-prescription-item" key={prescription.id}><div className="dossier-prescription-heading"><strong className={prescription.validatedAt ? "prescription-status validated" : "prescription-status draft"}>{prescription.validatedAt ? "Validée" : "Brouillon"}</strong><div className="dossier-prescription-actions">{!prescription.validatedAt && <button type="button" className="prescription-validate-button" onClick={() => void validatePrescription(entry, prescription)}>Valider</button>}<button type="button" className="prescription-edit-button" onClick={() => { setPrescriptionMessage(null); setDossierPrescriptionId(prescription.id); setDossierEditorId(entry.id); setDossierPrescriptionOnly(true); setDossierNewPrescription(false); }}><Pencil size={13} /> Modifier</button></div></div><small>{entry.appointmentId ? "Liée au rendez-vous" : "Liée à la note médicale"}</small>{prescription.items.map((item) => <span key={item.id}>{item.medicationName || "Médicament ou examen"}{item.dosage ? ` · ${item.dosage}` : ""}{item.frequency ? ` · ${item.frequency}` : ""}{item.duration ? ` · ${item.duration}` : ""}</span>)}</article>))}{!dossierNotes.some((entry) => (entry.prescriptions ?? []).length) && <p className="form-note">Aucune ordonnance. Utilisez « Ajouter une ordonnance » pour en créer une liée au rendez-vous.</p>}</section>
          <section className="dossier-section"><h3>Opérations</h3>{dossierOperations.length ? <><div className="dossier-operation-state">{operationStateLabel(dossierPastOperations.length, dossierUpcomingOperations.length)}</div>{[...dossierUpcomingOperations, ...dossierPastOperations].map((entry) => <Link className="dossier-item" href={`${href}/dossier?record=${dossier?.id ?? ""}&operation=${entry.id}`} key={entry.id}><div className="dossier-appointment-heading"><strong>{formatDay(entry.date)} · {entry.startTime}–{entry.endTime}</strong><StatusPill {...operationStatuses[entry.status]} /></div><span>{entry.title}</span><small>Opération · {recordName(data.rooms, entry.roomId)}</small></Link>)}</> : <p className="form-note">Aucune opération enregistrée.</p>}</section>
        </div>
      </section>}

      {data && operationId && <OperationEditor data={data} operation={data.operations.find((entry) => entry.id === operationId)} closeHref={`${href}/dossier?record=${dossier?.id ?? ""}`} />}
      {data && dossierAppointmentId && <AppointmentEditor key={dossierAppointmentId} data={data} appointment={data.appointments.find((entry) => entry.id === dossierAppointmentId)} date={clinicDay()} closeHref={`${href}/dossier?record=${dossier?.id ?? ""}`} onClose={() => setDossierAppointmentId(null)} />}
      {data && dossierDocumentEditor && dossier && <DocumentEditor data={data} patientId={dossier.patientId} closeHref={`${href}/dossier?record=${dossier.id}`} />}
      {data && dossierPatient && patientSafetyEditor && <PatientEditor patient={dossierPatient} closeHref={`${href}/dossier?record=${dossier?.id ?? ""}`} onClose={() => setPatientSafetyEditor(false)} />}
      {data && dossier && dossierDocumentId && (() => { const document = dossierDocuments.find((entry) => entry.id === dossierDocumentId); const typeOption = document && data.documentTypes.find((option) => option.code === document.type); return document ? <EditorDialog title={document.title} closeHref={`${href}/dossier?record=${dossier.id}`}><EditorForm closeHref={`${href}/dossier?record=${dossier.id}`}><div className="document-view-layout"><aside className="document-info-panel"><div className="document-info-eyebrow">{t("Informations du document")}</div><div className={`document-confidentiality ${document.isPrivate === false ? "is-public" : "is-private"}`}><span className="document-status-dot" /><div><strong>{document.isPrivate === false ? t("Document partagé") : t("Document confidentiel")}</strong><small>{document.isPrivate === false ? t("Visible par les médecins de l’établissement") : t("Accès limité au médecin propriétaire et à l’administrateur")}</small></div></div><dl className="record-details"><div><dt>{t("Type")}</dt><dd>{typeOption ? t(typeOption.label) : document.type}</dd></div><div><dt>{t("Ajouté le")}</dt><dd>{formatRecordedDate(document.createdAt)}</dd></div></dl></aside><section className="document-preview-panel"><DocumentPreview documentId={document.id} mimeType={document.mimeType} /></section></div></EditorForm></EditorDialog> : null; })()}
      {data && dossierEditorId && <ConsultationEditor key={`${dossierEditorId}-${dossierPrescriptionOnly}-${dossierNewPrescription}-${dossierPrescriptionId ?? ""}`} data={data} record={data.consultations.find((entry) => entry.id === dossierEditorId)} initialDossierId={dossierId} initialPrescriptionId={dossierPrescriptionId ?? undefined} prescriptionOnly={dossierPrescriptionOnly} newPrescription={dossierNewPrescription} />}

      {data && editor && (canOpen
        ? <ConsultationEditor key={selected?.id ?? source?.id ?? patientId ?? "nouveau"} data={data} record={selected} appointment={source} initialPatientId={patientId} initialDossierId={dossierId} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function DossierDocumentPreview({ documentId, mimeType }: { documentId: string; mimeType?: string }) {
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState(false);
  const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
  useEffect(() => {
    const controller = new AbortController(); let objectUrl: string | undefined;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    void authenticatedFetch(apiBase, `/clinic/documents/${documentId}/file`, { signal: controller.signal }).then(async (response) => { if (!response.ok) throw new Error("preview"); objectUrl = URL.createObjectURL(await response.blob()); setUrl(objectUrl); }).catch(() => setError(true)).finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [apiBase, documentId]);
  if (error) return <div className="dossier-inline-preview-loading">Impossible de charger le document sécurisé. Vérifiez que le serveur est démarré puis réessayez.</div>;
  if (!url) return <div className="dossier-inline-preview-loading">Chargement sécurisé du document…</div>;
  return <div className="dossier-inline-preview">{mimeType?.startsWith("image/") ? <img src={url} alt="Document médical du patient" /> : <iframe src={url} title="Document médical du patient" />}</div>;
}

function ConsultationEditor({ data, record, appointment, initialPatientId, initialDossierId, initialPrescriptionId, prescriptionOnly = false, newPrescription = false }: { data: ClinicData; record?: Consultation; appointment?: Appointment; initialPatientId?: string; initialDossierId?: string; initialPrescriptionId?: string; prescriptionOnly?: boolean; newPrescription?: boolean }) {
  const { t } = useLanguage();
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
  const [activePrescriptionId, setActivePrescriptionId] = useState(initialPrescriptionId ?? record?.prescriptions?.[0]?.id ?? "");
  const activePrescription = prescriptions.find((prescription) => prescription.id === activePrescriptionId);
  const [prescriptionId] = useState(() => crypto.randomUUID());
  const [prescriptionItems, setPrescriptionItems] = useState(prescriptionOnly && newPrescription ? [] : activePrescription?.items ?? []);
  const [prescriptionNote, setPrescriptionNote] = useState(activePrescription?.note ?? "");
  const editorCloseHref = initialDossierId ? `${href}/dossier?record=${initialDossierId}` : href;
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
    <EditorDialog title={t(prescriptionOnly ? "Ordonnance" : record ? "Dossier médical" : "Nouvelle note médicale")} closeHref={editorCloseHref} className="medical-note-dialog">
      <EditorForm
        closeHref={editorCloseHref}
        saveLabel={record?.validatedAt ? "Repasser en brouillon" : "Enregistrer le brouillon"}
        validateLabel="Valider la note médicale"
        onSave={(current, fields, validate) => saveConsultation(current, record?.id, {
          appointmentId: appointment?.id ?? record?.appointmentId ?? readField(fields, "appointmentId"), patientId: readField(fields, "patientId"), doctorId: readField(fields, "doctorId"),
          notes: prescriptionOnly ? (record?.notes ?? "") : readField(fields, "notes"), diagnosis: prescriptionOnly ? (record?.diagnosis ?? "") : readField(fields, "diagnosis"),
            prescriptions: JSON.parse(readField(fields, "prescriptions") || "[]").map((prescription: any) => ({ ...prescription, note: prescriptionNote })),
          }, validate)}
      >
        <div className="form-grid">
          {prescriptionOnly && <Field label="Note de l’ordonnance" wide><textarea value={prescriptionNote} onChange={(event) => setPrescriptionNote(event.target.value)} rows={3} placeholder="Consignes pour une radio, une analyse ou une préparation…" /></Field>}
          {appointment || initialPatientId ? <PatientField patients={data.patients} value={patientId} locked /> : <Field label={t("Patient")}><SelectMenu name="patientId" value={selectedPatientId} onChange={setSelectedPatientId} required ariaLabel="Patient" placeholder="Sélectionner un patient" options={data.patients.map((patient) => ({ value: patient.id, label: `${patient.firstName} ${patient.lastName}`, translateLabel: false }))} /></Field>}
          {!appointment && <Field label={t("Rendez-vous lié")}><SelectMenu name="appointmentId" defaultValue={record?.appointmentId ?? ""} disabled={!selectedPatientId} ariaLabel="Rendez-vous lié" placeholder="Aucun rendez-vous" options={[{ value: "", label: "Aucun rendez-vous" }, ...patientAppointments.map((entry) => ({ value: entry.id, label: `${t(appointmentTypes[entry.type ?? "CONSULTATION"])} · ${formatDay(entry.date)} ${t("à")} ${entry.startTime}`, translateLabel: false }))]} /></Field>}
          {isConnectedDoctor ? <input type="hidden" name="doctorId" value={session!.user.doctorId!} /> : appointment || (dossier && doctorId && data.doctors.some((entry) => entry.id === doctorId)) ? <Field label="Médecin"><input readOnly value={recordName(data.doctors, doctorId)} /><input type="hidden" name="doctorId" value={doctorId} /></Field> : <DoctorField doctors={data.doctors} value={doctorId} locked={false} />}
          {!prescriptionOnly && <Field label="Observations" wide><textarea name="notes" defaultValue={record?.notes} rows={4} maxLength={8000} readOnly={readOnly} /></Field>}
          {!prescriptionOnly && <Field label="Diagnostic" wide><textarea name="diagnosis" defaultValue={record?.diagnosis} rows={2} maxLength={2000} readOnly={readOnly} /></Field>}
          {prescriptionOnly && <Field label="Médicaments" wide><div className="prescription-editor"><input type="hidden" name="prescriptions" value={JSON.stringify(prescriptionItems.length ? [{ id: newPrescription ? prescriptionId : (activePrescriptionId || record?.prescriptions?.[0]?.id || prescriptionId), consultationId: record?.id ?? "", appointmentId: appointment?.id ?? record?.appointmentId ?? "", validatedAt: record?.prescriptions?.[0]?.validatedAt ?? null, items: prescriptionItems }] : [])} /><div className="prescription-heading"><div><strong>{record?.prescriptions?.[0] ? "Ordonnance existante" : "Nouvelle ordonnance"}</strong><small>Médicaments prescrits pour ce rendez-vous.</small></div><button type="button" className="secondary-button" onClick={() => setPrescriptionItems((items) => [...items, { id: crypto.randomUUID(), medicationId: "", medicationName: "", dosage: "", frequency: "", duration: "", instructions: "" }])}><Plus size={14} /> Ajouter un médicament</button></div>{prescriptionItems.map((item, index) => <div className={`prescription-row${item.medicationId === "__new__" && !data.medications.some((entry) => entry.name.trim().toLocaleLowerCase() === item.medicationName.trim().toLocaleLowerCase()) ? " is-new-medication" : ""}`} key={item.id}><SelectMenu value={item.medicationName} onChange={(value) => { const medication = data.medications.find((entry) => entry.name === value); setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, medicationId: value === "__new__" ? "__new__" : (medication?.id ?? ""), medicationName: value === "__new__" ? "" : value, dosage: value === "__new__" ? "" : ((medication?.form || "").toLowerCase() || row.dosage) } : row)); }} ariaLabel="Médicament" placeholder="Médicament" options={[{ value: "__new__", label: "+ Ajouter un médicament" }, { value: "", label: "Médicament" }, ...data.medications.map((medication) => ({ value: medication.name, label: medication.name }))]} />{item.medicationId === "__new__" && !data.medications.some((entry) => entry.name.trim().toLocaleLowerCase() === item.medicationName.trim().toLocaleLowerCase()) && <input className="medication-free-input" placeholder="Nom du nouveau médicament" value={item.medicationName} onChange={(event) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, medicationName: event.target.value } : row))} />}<SelectMenu value={item.dosage} onChange={(value) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, dosage: value } : row))} ariaLabel="Unité" placeholder="Unité" options={[{ value: "", label: "Unité" }, { value: "comprimé", label: "comprimé" }, { value: "gélule", label: "gélule" }, { value: "cuillère", label: "cuillère" }, { value: "ampoule", label: "ampoule" }, { value: "dose", label: "dose" }, { value: "—", label: "—" }]} /><SelectMenu value={item.frequency} onChange={(value) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, frequency: value } : row))} ariaLabel="Fréquence" placeholder="Fréquence" options={[{ value: "", label: "Fréquence" }, { value: "1 fois/jour", label: "1 fois/jour" }, { value: "2 fois/jour", label: "2 fois/jour" }, { value: "3 fois/jour", label: "3 fois/jour" }, { value: "Toutes les 8 h", label: "Toutes les 8 h" }, { value: "1 fois/15 jours", label: "1 fois/15 jours" }, { value: "1 fois/mois", label: "1 fois/mois" }, { value: "Si besoin", label: "Si besoin" }]} /><SelectMenu value={item.duration} onChange={(value) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, duration: value } : row))} ariaLabel="Durée" placeholder="Durée" options={[{ value: "", label: "Durée" }, { value: "1 jour", label: "1 jour" }, { value: "3 jours", label: "3 jours" }, { value: "5 jours", label: "5 jours" }, { value: "7 jours", label: "7 jours" }, { value: "15 jours", label: "15 jours" }, { value: "1 mois", label: "1 mois" }]} /><input type="number" min="0.5" step="0.5" placeholder="Qté" aria-label={`Quantité ligne ${index + 1}`} value={item.quantity ?? ""} onChange={(event) => setPrescriptionItems((items) => items.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value ? Number(event.target.value) : null } : row))} /><button type="button" className="table-action danger icon-action" title="Supprimer la ligne" aria-label="Supprimer la ligne" onClick={() => setPrescriptionItems((items) => items.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={14} /></button></div>)}<datalist id="medication-options">{data.medications.map((medication) => <option key={medication.id} value={medication.name}>{medication.form} {medication.strength}</option>)}</datalist>{!prescriptionItems.length && <p className="form-note">Aucun médicament ajouté.</p>}</div></Field>}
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
