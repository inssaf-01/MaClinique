"use client";

import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  DoctorField, EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading,
  PatientField, ScheduleFields, StatusPill, readField, readSchedule,
} from "../shared/components";
import { useClinic } from "./clinic-provider";
import { getAuthSession } from "../auth-client";
import {
  appointmentStatuses, appointmentTypes, bySchedule, clinicDay, isClinicDay, patientName, recordName, shiftDay,
  type Appointment, type AppointmentStatus, type ClinicData,
} from "./model";
import { appointmentStatusChoices, canEditAppointmentSlot, isAppointmentScheduled, saveAppointment } from "./rules";

const href = "/agenda";

export function AgendaView({ editor, initialStatus }: { editor?: string; initialStatus?: string }) {
  const clinic = useClinic();
  const [day, setDay] = useState<string>();
  const [doctor, setDoctor] = useState("");
  const [status, setStatus] = useState(initialStatus && Object.hasOwn(appointmentStatuses, initialStatus) ? initialStatus : "");
  const [view, setView] = useState<"list" | "calendar">("list");
  const data = clinic?.data;
  const selected = data?.appointments.find((appointment) => appointment.id === editor);
  const date = day ?? selected?.date ?? clinicDay();
  const appointments = data?.appointments
    .filter((entry) => (!day || entry.date === day) && (!status || entry.status === status) && (!doctor || entry.doctorId === doctor))
    .sort(bySchedule) ?? [];
  const calendarBase = day ?? clinicDay();
  const [year, month] = calendarBase.split("-").map(Number);
  const monthStart = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const leadingDays = (monthStart.getDay() + 6) % 7;
  const calendarDays = Array.from({ length: leadingDays + daysInMonth }, (_, index) => index < leadingDays ? null : index - leadingDays + 1);
  const countForDay = (number: number) => {
    const dateValue = `${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`;
    return data?.appointments.filter((entry) => entry.date === dateValue && (!status || entry.status === status) && (!doctor || entry.doctorId === doctor)).length ?? 0;
  };

  return (
    <>
      <ModuleHeading title="Agenda" description="Rendez-vous et suivi des arrivées." action={{ href: `${href}?nouveau=1`, label: "Nouveau rendez-vous" }} />
      {data ? (
        <section className="panel module-panel" aria-label="Rendez-vous du jour sélectionné">
          <div className="module-toolbar">
            <div className="date-control">
              <button type="button" className="round-button" aria-label="Jour précédent" onClick={() => setDay(shiftDay(date, -1))}><ChevronLeft size={18} /></button>
              <input type="date" aria-label="Filtrer par date" value={day ?? ""} onChange={(event) => {
                const value = event.target.value;
                if (!value || isClinicDay(value)) setDay(value || clinicDay());
              }} />
              <button type="button" className="round-button" aria-label="Jour suivant" onClick={() => setDay(shiftDay(date, 1))}><ChevronRight size={18} /></button>
            </div>
            <select className="filter-select" aria-label="Filtrer par médecin" value={doctor} onChange={(event) => setDoctor(event.target.value)}>
              <option value="">Tous les médecins</option>
              {data.doctors.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
            <select className="filter-select" aria-label="Filtrer par statut" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Tous les statuts</option>
              {Object.entries(appointmentStatuses).map(([value, entry]) => <option key={value} value={value}>{entry.label}</option>)}
            </select>
            <div className="view-toggle" role="group" aria-label="Affichage de l’agenda"><button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")}>Liste</button><button type="button" className={view === "calendar" ? "active" : ""} onClick={() => setView("calendar")}><CalendarDays size={15} /> Calendrier</button></div>
          </div>

          {view === "calendar" ? <section className="agenda-calendar" aria-label="Calendrier des rendez-vous"><div className="calendar-heading"><strong>{monthStart.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</strong></div><div className="calendar-weekdays">{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((label) => <span key={label}>{label}</span>)}</div><div className="calendar-grid">{calendarDays.map((number, index) => number === null ? <span className="calendar-empty" key={`empty-${index}`} /> : <button type="button" className={day === `${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}` ? "calendar-day selected" : "calendar-day"} key={number} onClick={() => { setDay(`${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`); setView("list"); }}><b>{number}</b>{countForDay(number) > 0 && <small>{countForDay(number)} RDV</small>}</button>)}</div></section> : appointments.length ? (
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Liste des rendez-vous">
              <table className="module-table">
                <thead><tr><th scope="col">Horaire</th><th scope="col">Patient</th><th scope="col">Médecin et salle</th><th scope="col">Statut</th></tr></thead>
                <tbody>
                  {appointments.map((appointment) => (
                    <tr key={appointment.id}>
                      <td className="nowrap">{appointment.startTime} – {appointment.endTime}</td>
                      <th scope="row" className="cell-lines">
                        <Link className="record-link" href={`${href}?fiche=${appointment.id}`} scroll={false}>{patientName(data.patients, appointment.patientId)}</Link>
                        {appointment.reason && <small>{appointment.reason}</small>}
                      </th>
                      <td className="cell-lines"><span>{recordName(data.doctors, appointment.doctorId)}</span>{appointment.roomId && <small>{recordName(data.rooms, appointment.roomId)}</small>}</td>
                      <td><StatusPill {...appointmentStatuses[appointment.status]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState>{day ? "Aucun rendez-vous pour cette date et ces filtres." : "Aucun rendez-vous ne correspond à ces filtres."}</EmptyState>}
        </section>
      ) : <LoadingPanel />}

      {data && editor && (editor === "nouveau" || selected
        ? <AppointmentEditor key={editor} appointment={selected} data={data} date={date} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function AppointmentEditor({ appointment, data, date }: { appointment?: Appointment; data: ClinicData; date: string }) {
  const slot = appointment ?? { date, startTime: "09:00", endTime: "09:30", roomId: "" };
  const choices = appointment ? appointmentStatusChoices(appointment.status) : [];
  const readOnly = Boolean(appointment && choices.length === 1);
  const slotLocked = Boolean(appointment && !canEditAppointmentSlot(appointment.status));
  const linked = data.consultations.find((entry) => entry.appointmentId === appointment?.id);
  const participantsLocked = slotLocked || Boolean(linked);
  const session = getAuthSession();
  const isConnectedDoctor = Boolean(session?.user.roles.includes("DOCTOR") && session.user.doctorId);
  const selectedDoctorId = appointment?.doctorId ?? (isConnectedDoctor ? session!.user.doctorId! : data.doctors.length === 1 ? data.doctors[0].id : "");
  const doctorLocked = participantsLocked || isConnectedDoctor || data.doctors.length === 1;

  return (
    <EditorDialog title={appointment ? "Rendez-vous" : "Nouveau rendez-vous"} closeHref={href}>
      <EditorForm closeHref={href} onSave={readOnly ? undefined : (current, fields) => saveAppointment(current, appointment?.id, {
        ...readSchedule(fields),
        patientId: participantsLocked ? appointment?.patientId ?? "" : readField(fields, "patientId"),
        doctorId: participantsLocked ? appointment?.doctorId ?? "" : readField(fields, "doctorId"),
        reason: readField(fields, "reason"), type: readField(fields, "type") as Appointment["type"],
      }, appointment ? readField(fields, "status") as AppointmentStatus : "PLANNED")}>
        <fieldset className="form-grid" disabled={slotLocked}>
          <PatientField patients={data.patients} value={appointment?.patientId} locked={participantsLocked} />
          {doctorLocked ? <Field label={isConnectedDoctor ? "Médecin connecté" : "Médecin"}><input readOnly value={recordName(data.doctors, selectedDoctorId)} /><input type="hidden" name="doctorId" value={selectedDoctorId} /></Field> : <DoctorField doctors={data.doctors} value={selectedDoctorId} />}
          <ScheduleFields slot={slot} rooms={data.rooms.filter((room) => room.isActive !== false)} />
          <Field label="Type de rendez-vous"><select name="type" defaultValue={appointment?.type ?? "CONSULTATION"}>{Object.entries(appointmentTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
          <Field label="Motif" wide><input name="reason" defaultValue={appointment?.reason} maxLength={160} /></Field>
        </fieldset>
        {appointment && (
          <div className="form-context">
            {readOnly ? <StatusPill {...appointmentStatuses[appointment.status]} /> : (
              <Field label="Statut">
                <select name="status" defaultValue={appointment.status}>
                  {choices.map((status) => <option key={status} value={status}>{appointmentStatuses[status].label}</option>)}
                </select>
              </Field>
            )}
            {linked ? <Link className="record-link" href={`/consultations?fiche=${linked.id}`}>Ouvrir la consultation</Link>
              : isAppointmentScheduled(appointment.status) && <Link className="record-link" href={`/consultations?nouveau=1&rendezVous=${appointment.id}`}>Créer la consultation</Link>}
          </div>
        )}
      </EditorForm>
    </EditorDialog>
  );
}
