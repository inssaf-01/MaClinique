"use client";

import Link from "next/link";
import { Archive, CalendarDays, ClipboardList, FileText, Pencil, Users } from "lucide-react";
import { useEffect, useState } from "react";
import {
  CurrentDoctorField, DoctorField, EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading, PaginatedTable,
  PatientField, ScheduleFields, SearchField, SelectMenu, StatusPill, readField, readSchedule,
} from "../shared/components";
import { useClinic } from "./clinic-provider";
import { getAuthSession } from "../auth-client";
import { bySchedule, clinicDay, formatDay, matchesSearch, operationStatuses, patientName, recordName, type ClinicData, type Operation, type OperationStatus } from "./model";
import { canEditOperationSlot, operationStatusChoices, saveOperation } from "./rules";
import { useLanguage } from "../i18n";

const href = "/operations";

export function OperationsView({ editor }: { editor?: string }) {
  const clinic = useClinic();
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("OPEN");
  const [message, setMessage] = useState<string | null>(null);
  const data = clinic?.data;
  const session = getAuthSession();
  const nurseOnly = Boolean(session?.user.roles.includes("NURSE") && !session.user.roles.includes("ADMIN") && !session.user.isPlatformAdmin);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const scopedDoctor = hydrated && Boolean(session?.user.roles.includes("DOCTOR") && !session.user.isPlatformAdmin && !session.user.roles.includes("ADMIN"));
  const results = data?.operations
    .filter((entry) => (status === "OPEN" ? entry.status !== "COMPLETED" : (!status || entry.status === status)) && matchesSearch(query, entry.title, patientName(data.patients, entry.patientId), recordName(data.rooms, entry.roomId)))
    .sort(bySchedule) ?? [];
  const selected = nurseOnly ? undefined : data?.operations.find((entry) => entry.id === editor);

  return (
    <>
      <ModuleHeading title="Dossiers opératoires" description="Interventions, équipes, blocs et comptes rendus opératoires." action={nurseOnly ? undefined : { href: `${href}?nouveau=1`, label: "Planifier une opération" }} />
      {clinic?.error && <p className="form-error" role="alert">{clinic.error}</p>}
      {data ? (
        <section className={`panel module-panel${nurseOnly ? " nurse-readonly-panel" : ""}`} aria-label="Planning opératoire">
          <div className="module-toolbar">
            <SearchField label="Rechercher une intervention" value={query} onChange={setQuery} />
            <SelectMenu className="filter-select" ariaLabel="Filtrer les opérations" value={status} onChange={setStatus} options={[{ value: "OPEN", label: t("Non terminées") }, { value: "", label: t("Tous les statuts") }, ...Object.entries(operationStatuses).map(([value, entry]) => ({ value, label: t(entry.label) }))]} />
          </div>
          {message && <p className="form-notice" role="status">{message}</p>}
          <PaginatedTable headers={["Intervention", "Date et horaire", scopedDoctor ? "Bloc" : "Bloc et équipe", "Statut", ...(!nurseOnly ? ["Actions"] : [])]} items={results} getKey={(entry) => entry.id} emptyLabel="Aucune intervention ne correspond à ces critères." renderRow={(entry) => <tr key={entry.id}>
            <th scope="row" className="cell-lines"><Link className="record-link" href={`${href}?fiche=${entry.id}`} scroll={false}>{entry.title}</Link><small>{patientName(data.patients, entry.patientId)}</small></th>
            <td className="cell-lines nowrap"><span>{formatDay(entry.date)}</span><small>{entry.startTime} – {entry.endTime}</small></td>
            <td className="cell-lines"><span>{recordName(data.rooms, entry.roomId)}</span>{!scopedDoctor && <small>{recordName(data.doctors, entry.responsibleDoctorId)}</small>}<small className="operation-team-preview">{entry.teamIds.length ? `${entry.teamIds.length} ${t(entry.teamIds.length > 1 ? "membres" : "membre")} · ${entry.teamIds.map((id) => recordName([...data.doctors, ...data.nurses], id)).filter((name) => name !== "—").join(", ")}` : t("Équipe à définir")}</small></td>
            <td><StatusPill {...operationStatuses[entry.status]} /></td>
            {!nurseOnly && <td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${entry.id}`} scroll={false} title="Modifier" aria-label={`Modifier ${entry.title}`}><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title="Archiver" aria-label={`Archiver ${entry.title}`} onClick={() => setMessage("L’archivage des opérations sera disponible avec le statut d’archivage.")}><Archive size={15} /></button></td>}
          </tr>} />
        </section>
      ) : <LoadingPanel />}

      {data && editor && (editor === "nouveau" || selected
        ? <OperationEditor key={editor} data={data} operation={selected} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

export function OperationEditor({ data, operation, closeHref = href }: { data: ClinicData; operation?: Operation; closeHref?: string }) {
  const { t } = useLanguage();
  const session = getAuthSession();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const scopedDoctor = hydrated && Boolean(session?.user.roles.includes("DOCTOR") && !session.user.isPlatformAdmin && !session.user.roles.includes("ADMIN"));
  const slot = operation ?? { date: clinicDay(), startTime: "09:00", endTime: "10:00", roomId: "" };
  const choices = operation ? operationStatusChoices(operation.status) : [];
  const readOnly = Boolean(operation && choices.length === 1);
  const slotLocked = Boolean(operation && !canEditOperationSlot(operation.status));
  const [status, setStatus] = useState<OperationStatus>(operation?.status ?? "PLANNED");
  const [patientId, setPatientId] = useState(operation?.patientId ?? "");
  const [appointmentId, setAppointmentId] = useState(operation?.appointmentId ?? "");
  const patientAppointments = data.appointments.filter((entry) => entry.patientId === patientId && entry.date >= clinicDay() && String(entry.type ?? "").toUpperCase() === "OPERATION" && entry.status !== "CANCELLED" && entry.status !== "NO_SHOW" && entry.status !== "ARCHIVED" && !data.operations.some((candidate) => candidate.id !== operation?.id && candidate.appointmentId === entry.id));
  const linkedAppointment = data.appointments.find((entry) => entry.id === appointmentId);
  // En modification, l'opération possède son propre créneau : le rendez-vous lié
  // sert de référence mais ne doit pas écraser une heure ajustée dans la fiche.
  const appointmentChanged = Boolean(operation && appointmentId !== operation.appointmentId);
  const effectiveSlot = linkedAppointment && (!operation || appointmentChanged)
    ? { date: linkedAppointment.date, startTime: linkedAppointment.startTime, endTime: linkedAppointment.endTime, roomId: linkedAppointment.roomId }
    : slot;

  return (
    <EditorDialog title={operation ? "Modifier une opération" : "Planifier une opération"} closeHref={closeHref} className="operation-dialog">
      <div className="operation-editor-intro">
        <div className="operation-editor-icon" aria-hidden="true"><ClipboardList size={20} /></div>
        <div>
          <strong className="operation-title">{operation?.title || t("Nouvelle intervention")}</strong>
          <span>{operation ? `${patientName(data.patients, operation.patientId)} · ${t("Dossier opératoire")}` : t("Préparez l’intervention et son équipe en quelques étapes.")}</span>
        </div>
        {operation && <StatusPill {...operationStatuses[operation.status]} />}
      </div>
      <EditorForm closeHref={closeHref} onSave={readOnly ? undefined : (current, fields) => saveOperation(current, operation?.id, {
        ...readSchedule(fields), title: readField(fields, "title"), patientId: readField(fields, "patientId"),
        appointmentId: readField(fields, "appointmentId"),
        responsibleDoctorId: readField(fields, "responsibleDoctorId"), departmentId: readField(fields, "departmentId"),
        teamIds: fields.getAll("teamIds").filter((value): value is string => typeof value === "string"),
        report: readField(fields, "report"),
      }, status)}>
        <fieldset className="form-grid operation-form-grid" disabled={slotLocked}>
          <Field label="Nom de l’intervention" wide><input name="title" defaultValue={operation?.title ?? ""} placeholder="Ex. Ablation de la vésicule" maxLength={160} required /></Field>
          {operation ? <input type="hidden" name="patientId" value={patientId} /> : <PatientField patients={data.patients} value={patientId} onChange={(value) => { setPatientId(value); setAppointmentId(""); }} />}
          <Field label="Rendez-vous opératoire" wide>
            <SelectMenu name="appointmentId" value={appointmentId} onChange={setAppointmentId} ariaLabel="Rendez-vous existant" disabled={!patientId || !patientAppointments.length} placeholder={!patientId ? "Sélectionnez d’abord un patient" : patientAppointments.length ? "Sélectionner un rendez-vous" : "Aucun rendez-vous pour ce patient"} options={patientAppointments.map((entry) => ({ value: entry.id, label: `${entry.date} · ${entry.startTime}–${entry.endTime} · ${entry.reason || "Rendez-vous"}${entry.type === "OPERATION" ? " · Opération" : ""}` }))} />
            {linkedAppointment && <small className="field-help">Le créneau reste modifiable ci-dessous.</small>}
          </Field>
          {linkedAppointment ? <Field label="Médecin du rendez-vous"><input readOnly value={recordName(data.doctors, linkedAppointment.doctorId)} /><input type="hidden" name="responsibleDoctorId" value={linkedAppointment.doctorId} /></Field> : scopedDoctor ? <CurrentDoctorField doctors={data.doctors} value={operation?.responsibleDoctorId || (session?.user.doctorId ?? undefined)} name="responsibleDoctorId" label="Médecin connecté" /> : <DoctorField doctors={data.doctors} value={operation?.responsibleDoctorId} name="responsibleDoctorId" label="Médecin responsable" />}
          <Field label="Service">
            <SelectMenu name="departmentId" defaultValue={operation?.departmentId ?? ""} required ariaLabel="Service" placeholder="Sélectionner un service" options={data.departments.map((department) => ({ value: department.id, label: department.name }))} />
          </Field>
          <><div className="operation-section-heading field-wide"><CalendarDays size={16} /><span>{linkedAppointment ? t("Créneau de l’intervention") : t("Planification")}</span><small>{linkedAppointment ? t("Ajustez la date, les horaires ou le bloc si nécessaire.") : t("Choisissez le bloc et le créneau de l’intervention.")}</small></div><ScheduleFields key={`${linkedAppointment?.id ?? "direct-slot"}-${effectiveSlot.date}-${effectiveSlot.startTime}-${effectiveSlot.endTime}-${effectiveSlot.roomId}`} slot={effectiveSlot} rooms={data.rooms.filter((room) => room.type === "OPERATION" || room.isOperatingRoom)} requiredRoom /></>
          <fieldset className="checkbox-group operation-team field-wide">
            <legend><Users size={16} /> {t("Équipe de l’opération")}</legend>
            <div className="operation-team-group"><strong>{t("Médecins")}</strong>{data.doctors.map((person) => <label key={person.id}><input type="checkbox" name="teamIds" value={person.id} defaultChecked={operation?.teamIds.includes(person.id)} />{person.name}</label>)}</div>
            <div className="operation-team-group"><strong>{t("Infirmiers")}</strong>{data.nurses.map((person) => <label key={person.id}><input type="checkbox" name="teamIds" value={person.id} defaultChecked={operation?.teamIds.includes(person.id)} />{person.name}</label>)}</div>
          </fieldset>
        </fieldset>

        {operation && <div className="operation-section operation-section-secondary">
          <div className="operation-section-heading"><FileText size={16} /><span>{t("Suivi de l’intervention")}</span><small>{t("Actualisez le statut et consignez le compte rendu.")}</small></div>
          {readOnly ? <div className="operation-readonly-status"><span>Statut actuel</span><StatusPill {...operationStatuses[operation.status]} /></div> : (
            <Field label="Statut">
              <SelectMenu name="status" value={status} onChange={(value) => setStatus(value as OperationStatus)} ariaLabel="Statut de l’opération" options={choices.map((choice) => ({ value: choice, label: operationStatuses[choice].label }))} />
            </Field>
          )}
          <Field label="Compte rendu"><textarea name="report" rows={5} defaultValue={operation?.report} maxLength={8000} readOnly={readOnly} required={status === "COMPLETED"} placeholder="Décrivez le déroulement, les observations et les suites…" /></Field>
        </div>}
      </EditorForm>
    </EditorDialog>
  );
}
