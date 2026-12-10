"use client";

import { AlertTriangle, Archive, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Pencil, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DoctorField, EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading, PaginatedTable,
  PatientField, ScheduleFields, SearchField, SelectMenu, StatusPill, readField, readSchedule,
} from "../shared/components";
import { useClinic } from "./clinic-provider";
import { getAuthSession } from "../auth-client";
import {
  appointmentStatuses, appointmentTypes, bySchedule, clinicDay, formatDay, isClinicDay, matchesSearch, patientName, recordName, shiftDay,
  type Appointment, type AppointmentStatus, type ClinicData,
} from "./model";
import { appointmentStatusChoices, canEditAppointmentSlot, isAppointmentScheduled, saveAppointment } from "./rules";

const href = "/agenda";

export function AgendaView({ editor, initialStatus, initialDate, history = false }: { editor?: string; initialStatus?: string; initialDate?: string; history?: boolean }) {
  const clinic = useClinic();
  const [day, setDay] = useState<string | undefined>(initialDate && isClinicDay(initialDate) ? initialDate : undefined);
  const [doctor, setDoctor] = useState("");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState(initialStatus && Object.hasOwn(appointmentStatuses, initialStatus) ? initialStatus : "");
  const [view, setView] = useState<"list" | "calendar">("list");
  const [monthCursor, setMonthCursor] = useState(`${clinicDay().slice(0, 7)}-01`);
  const [message, setMessage] = useState<string>();
  const session = getAuthSession();
  const canFilterDoctors = Boolean(session?.user.isPlatformAdmin || session?.user.roles.includes("ADMIN"));
  const scopedDoctor = Boolean(session?.user.roles.includes("DOCTOR") && !canFilterDoctors);
  const data = clinic?.data;
  const soleDoctorAdmin = Boolean(data?.doctors.length === 1 && session?.user.roles.includes("DOCTOR") && session?.user.roles.includes("ADMIN") && !session?.user.isPlatformAdmin);
  const selected = data?.appointments.find((appointment) => appointment.id === editor);
  const date = day ?? selected?.date ?? clinicDay();
  const historyStatuses = new Set(["COMPLETED", "NO_SHOW", "CANCELLED", "ARCHIVED"]);
  const appointments = data?.appointments
    .filter((entry) => history ? historyStatuses.has(entry.status) : !historyStatuses.has(entry.status))
    .filter((entry) => (!day || entry.date === day) && (!status || entry.status === status) && (!doctor || entry.doctorId === doctor) && (!type || entry.type === type) && matchesSearch(query, patientName(data?.patients ?? [], entry.patientId), entry.reason ?? ""))
    .sort(bySchedule) ?? [];
  const [year, month] = monthCursor.split("-").map(Number);
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(year, month, 0).getDate();
  const leadingDays = (monthStart.getDay() + 6) % 7;
  const calendarDays = Array.from({ length: leadingDays + daysInMonth }, (_, index) => index < leadingDays ? null : index - leadingDays + 1);
  const countForDay = (number: number) => {
    const dateValue = `${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`;
    return data?.appointments.filter((entry) => (history ? historyStatuses.has(entry.status) : !historyStatuses.has(entry.status)) && entry.date === dateValue && (!status || entry.status === status) && (!doctor || entry.doctorId === doctor) && (!type || entry.type === type) && matchesSearch(query, patientName(data?.patients ?? [], entry.patientId), entry.reason ?? "")).length ?? 0;
  };
  const typesForDay = (number: number) => {
    const dateValue = `${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`;
    const counts = new Map<string, number>();
    data?.appointments.filter((entry) => (history ? historyStatuses.has(entry.status) : !historyStatuses.has(entry.status)) && entry.date === dateValue && (!status || entry.status === status) && (!doctor || entry.doctorId === doctor) && (!type || entry.type === type) && matchesSearch(query, patientName(data?.patients ?? [], entry.patientId), entry.reason ?? "")).forEach((entry) => {
      const label = appointmentTypes[entry.type ?? "CONSULTATION"] ?? "Rendez-vous";
      counts.set(label, (counts.get(label) ?? 0) + 1);
    });
    const abbreviations: Record<string, string> = { Consultation: "Consult.", Opération: "Opér.", Suivi: "Suivi", Contrôle: "Contr.", Urgence: "Urg.", Téléconsultation: "Téléconsult." };
    return [...counts.entries()].map(([label, count]) => ({ label, shortLabel: abbreviations[label] ?? label, count, urgent: label === "Urgence" }));
  };
  const shiftMonth = (offset: number) => {
    const next = new Date(Date.UTC(year, month - 1 + offset, 1));
    setMonthCursor(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`);
    setDay(undefined);
  };
  function changeStatus(appointment: Appointment, nextStatus: string) {
    if (!clinic || !Object.hasOwn(appointmentStatuses, nextStatus)) return;
    const failure = clinic.save((current) => saveAppointment(current, appointment.id, {
      date: appointment.date, startTime: appointment.startTime, endTime: appointment.endTime, roomId: appointment.roomId,
      patientId: appointment.patientId, doctorId: appointment.doctorId, reason: appointment.reason, type: appointment.type,
    }, nextStatus as AppointmentStatus));
    if (failure) setMessage(failure);
  }

  return (
    <>
      <ModuleHeading title={history ? "Historique des rendez-vous" : "Agenda"} description={history ? "Rendez-vous terminés, annulés ou absences." : "Rendez-vous et suivi des arrivées."} action={history ? undefined : { href: `${href}?nouveau=1`, label: "Nouveau rendez-vous" }} />
      {data ? (
        <section className="panel module-panel" aria-label="Rendez-vous du jour sélectionné">
          <div className="module-toolbar agenda-toolbar">
            {view === "list" && <div className="date-control">
              <button type="button" className="round-button" aria-label="Jour précédent" onClick={() => setDay(shiftDay(date, -1))}><ChevronLeft size={18} /></button>
              <input type="date" aria-label="Filtrer par date" value={day ?? ""} onChange={(event) => {
                const value = event.target.value;
                if (!value || isClinicDay(value)) setDay(value || clinicDay());
              }} />
              <button type="button" className="round-button" aria-label="Jour suivant" onClick={() => setDay(shiftDay(date, 1))}><ChevronRight size={18} /></button>
            </div>}
            {canFilterDoctors && !soleDoctorAdmin && <SelectMenu className="filter-select" ariaLabel="Filtrer par médecin" value={doctor} onChange={setDoctor} options={[{ value: "", label: "Tous les médecins" }, ...data.doctors.map((entry) => ({ value: entry.id, label: entry.name }))]} />}
            <SelectMenu className="filter-select" ariaLabel="Filtrer par type de rendez-vous" value={type} onChange={setType} options={[{ value: "", label: "Tous les types" }, ...Object.entries(appointmentTypes).map(([value, label]) => ({ value, label }))]} />
            <SelectMenu className="filter-select" ariaLabel="Filtrer par statut" value={status} onChange={setStatus} options={[{ value: "", label: "Tous les statuts" }, ...Object.entries(appointmentStatuses).map(([value, entry]) => ({ value, label: entry.label }))]} />
            <SearchField label="Rechercher un patient" value={query} onChange={setQuery} />
            <button type="button" className="secondary-button agenda-reset-button" onClick={() => { setDay(undefined); setDoctor(""); setQuery(""); setType(""); setStatus(""); setView("list"); }}><RotateCcw size={15} /> Réinitialiser</button>
            {view === "calendar" && <div className="view-toggle month-navigation" role="group" aria-label="Navigation du mois"><button type="button" aria-label="Mois précédent" onClick={() => shiftMonth(-1)}><ChevronLeft size={15} /></button><button type="button" aria-label="Mois suivant" onClick={() => shiftMonth(1)}><ChevronRight size={15} /></button></div>}
            <div className="view-toggle" role="group" aria-label="Affichage de l’agenda"><button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")}>Liste</button><button type="button" className={view === "calendar" ? "active" : ""} onClick={() => { setMonthCursor(`${date.slice(0, 7)}-01`); setView("calendar"); }}><CalendarDays size={15} /> Calendrier</button></div>
          </div>
          {message && <p className="form-notice" role="status">{message}</p>}
          {view === "calendar" && <div className="calendar-month-nav-inline"><button type="button" className="round-button" aria-label="Mois précédent" onClick={() => shiftMonth(-1)}><ChevronLeft size={17} /></button><strong>{monthStart.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })}</strong><button type="button" className="round-button" aria-label="Mois suivant" onClick={() => shiftMonth(1)}><ChevronRight size={17} /></button></div>}

          {view === "calendar" ? <section className="agenda-calendar" aria-label="Calendrier des rendez-vous"><div className="calendar-heading"><strong>{monthStart.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</strong></div><div className="calendar-weekdays">{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((label) => <span key={label}>{label}</span>)}</div><div className="calendar-grid">{calendarDays.map((number, index) => number === null ? <span className="calendar-empty" key={`empty-${index}`} /> : (() => { const dayTypes = typesForDay(number); const dayValue = `${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`; const hasUrgency = dayTypes.some((entry) => entry.urgent); return <button type="button" className={`calendar-day${day === dayValue ? " selected" : ""}${hasUrgency ? " calendar-day-urgent" : ""}`} key={number} onClick={() => { setDay(dayValue); setView("list"); }}><b>{number}</b><span className="calendar-type-summary">{dayTypes.map(({ label, shortLabel, count, urgent }) => <small className={urgent ? "calendar-type-urgent" : ""} key={label} title={`${count} ${label}`}>{urgent && <AlertTriangle size={11} aria-hidden="true" />}{count} {shortLabel}</small>)}</span></button>; })())}</div></section> : <PaginatedTable
            headers={["Date et horaire", "Patient", "Type de rendez-vous", (scopedDoctor || soleDoctorAdmin) ? "Salle" : "Médecin et salle", "Statut", "Actions"]}
            items={appointments}
            getKey={(appointment) => appointment.id}
            emptyLabel={day ? "Aucun rendez-vous pour cette date et ces filtres." : "Aucun rendez-vous ne correspond à ces filtres."}
            renderRow={(appointment) => <tr key={appointment.id} className={appointment.type === "URGENT" ? "appointment-row-urgent" : undefined}>
              <td className="cell-lines nowrap"><span>{formatDay(appointment.date)}</span><small>{appointment.startTime} – {appointment.endTime}</small></td>
              <th scope="row" className="cell-lines"><Link className="record-link" href={`${href}?fiche=${appointment.id}`} scroll={false}>{patientName(data.patients, appointment.patientId)}</Link>{appointment.type === "URGENT" && <span className="urgent-badge"><AlertTriangle size={13} aria-hidden="true" />Urgence</span>}{appointment.reason && <small>{appointment.reason}</small>}</th>
              <td>{appointmentTypes[appointment.type ?? "CONSULTATION"] ?? "Rendez-vous"}</td>
              <td className="cell-lines">{!(scopedDoctor || soleDoctorAdmin) && <span>{recordName(data.doctors, appointment.doctorId)}</span>}{appointment.roomId && <small>{recordName(data.rooms, appointment.roomId)}</small>}</td>
              <td><StatusMenu appointment={appointment} onChange={(value) => changeStatus(appointment, value)} /></td>
              <td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${appointment.id}`} scroll={false} title="Modifier" aria-label="Modifier le rendez-vous"><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title="Archiver" aria-label="Archiver le rendez-vous" onClick={() => setMessage("L’archivage des rendez-vous sera disponible avec le statut d’archivage.")}><Archive size={15} /></button></td>
            </tr>}
          />}
        </section>
      ) : <LoadingPanel />}

      {data && editor && (editor === "nouveau" || selected
        ? <AppointmentEditor key={editor} appointment={selected} data={data} date={date} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function StatusMenu({ appointment, onChange }: { appointment: Appointment; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const choices = appointmentStatusChoices(appointment.status);
  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const menuHeight = Math.min(choices.length * 36 + 10, 220);
      const top = rect.bottom + 6 + menuHeight > window.innerHeight ? Math.max(8, rect.top - menuHeight - 6) : rect.bottom + 6;
      setPosition({ top, left: Math.min(rect.left, window.innerWidth - Math.max(rect.width, 142) - 8), width: Math.max(rect.width, 142) });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => { window.removeEventListener("resize", updatePosition); window.removeEventListener("scroll", updatePosition, true); };
  }, [open, choices.length]);
  return <div className="status-menu">
    <button ref={triggerRef} type="button" className={`status-menu-trigger status-${appointment.status.toLowerCase()}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{appointmentStatuses[appointment.status].label}<ChevronDown size={14} /></button>
    {open && position && createPortal(<div className="status-menu-list status-menu-list-portal" role="listbox" aria-label="Choisir le statut" style={{ top: position.top, left: position.left, minWidth: position.width }}>{choices.map((value) => <button type="button" role="option" aria-selected={value === appointment.status} className={value === appointment.status ? "active" : ""} key={value} onClick={() => { onChange(value); setOpen(false); }}>{appointmentStatuses[value].label}</button>)}</div>, document.body)}
  </div>;
}

export function AppointmentEditor({ appointment, data, date, closeHref = href }: { appointment?: Appointment; data: ClinicData; date: string; closeHref?: string }) {
  const slot = appointment ?? { date, startTime: "09:00", endTime: "09:30", roomId: "" };
  const choices = appointment ? appointmentStatusChoices(appointment.status) : [];
  const readOnly = Boolean(appointment && choices.length === 1);
  const slotLocked = Boolean(appointment && !canEditAppointmentSlot(appointment.status));
  const linked = data.consultations.find((entry) => entry.appointmentId === appointment?.id);
  const participantsLocked = slotLocked || Boolean(linked);
  const session = getAuthSession();
  const isConnectedDoctor = Boolean(session?.user.roles.includes("DOCTOR") && !session.user.roles.includes("ADMIN") && !session.user.isPlatformAdmin && session.user.doctorId);
  const selectedDoctorId = appointment?.doctorId ?? (isConnectedDoctor ? session!.user.doctorId! : data.doctors.length === 1 ? data.doctors[0].id : "");
  const doctorLocked = participantsLocked || isConnectedDoctor || data.doctors.length === 1;

  return (
    <EditorDialog title={appointment ? "Rendez-vous" : "Nouveau rendez-vous"} closeHref={closeHref}>
      <EditorForm closeHref={closeHref} onSave={readOnly ? undefined : (current, fields) => saveAppointment(current, appointment?.id, {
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
                <select className="status-select" name="status" defaultValue={appointment.status}>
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
