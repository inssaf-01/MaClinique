"use client";

import { AlertTriangle, Archive, ArrowRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3, List, MapPin, Pencil, RotateCcw, UserRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DoctorField, EditorDialog, EditorForm, EditorUnavailable, EmptyState, Field, LoadingPanel, ModuleHeading, PaginatedTable,
  PatientField, ScheduleFields, SearchField, SelectMenu, StatusPill, readField, readSchedule,
} from "../shared/components";
import { useClinic } from "./clinic-provider";
import { fetchAppointments } from "./api-client";
import { getAuthSession, switchAuthOrganization } from "../auth-client";
import {
  appointmentStatuses, appointmentTypes, bySchedule, clinicDay, formatDay, isClinicDay, matchesSearch, patientName, recordName, shiftDay,
  type Appointment, type AppointmentStatus, type ClinicData,
} from "./model";
import { appointmentStatusChoices, canEditAppointmentSlot, isAppointmentScheduled, saveAppointment, ClinicRuleError } from "./rules";
import { useLanguage } from "../i18n";

const href = "/agenda";
const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api").replace(/\/$/, "");
const activeRoomAppointmentStatuses = new Set(["PLANNED", "CONFIRMED", "ARRIVED", "IN_CONSULTATION"]);
const activeRoomOperationStatuses = new Set(["PLANNED", "CONFIRMED", "PREPARATION", "IN_PROGRESS"]);
const agendaPeriods = [
  { value: "upcoming", label: "À venir" },
  { value: "past", label: "Passés" },
  { value: "all", label: "Tous" },
] as const;
type AgendaPeriod = typeof agendaPeriods[number]["value"];

function mergeClinicContexts(contexts: ClinicData[]): ClinicData {
  const first = contexts[0];
  if (!first || contexts.length === 1) return first;
  const unique = <T extends { id: string }>(rows: T[]) => [...new Map(rows.map((row) => [row.id, row])).values()];
  return {
    ...first,
    organization: { ...first.organization, id: "all", name: "Tous les établissements" },
    countries: unique(contexts.flatMap((entry) => entry.countries)),
    doctors: unique(contexts.flatMap((entry) => entry.doctors)),
    nurses: unique(contexts.flatMap((entry) => entry.nurses)),
    medications: unique(contexts.flatMap((entry) => entry.medications)),
    prescriptionParameters: contexts.flatMap((entry) => entry.prescriptionParameters),
    bloodGroups: contexts.flatMap((entry) => entry.bloodGroups),
    documentTypes: contexts.flatMap((entry) => entry.documentTypes),
    patientIdentifierTypes: contexts.flatMap((entry) => entry.patientIdentifierTypes),
    departments: unique(contexts.flatMap((entry) => entry.departments)),
    rooms: unique(contexts.flatMap((entry) => entry.rooms)),
    patients: unique(contexts.flatMap((entry) => entry.patients)),
    archivedPatients: unique(contexts.flatMap((entry) => entry.archivedPatients ?? [])),
    medicalRecords: unique(contexts.flatMap((entry) => entry.medicalRecords)),
    appointments: contexts.flatMap((entry) => entry.appointments.map((appointment) => ({ ...appointment, organizationId: entry.organization.id, organizationName: entry.organization.name }))),
    consultations: unique(contexts.flatMap((entry) => entry.consultations)),
    operations: unique(contexts.flatMap((entry) => entry.operations)),
    inventory: unique(contexts.flatMap((entry) => entry.inventory)),
    stockMovements: unique(contexts.flatMap((entry) => entry.stockMovements)),
    documents: unique(contexts.flatMap((entry) => entry.documents)),
  };
}

export function AgendaView({ editor, initialStatus, initialDate, initialStartTime, initialEndTime, initialDoctor, initialOrganization, history = false }: { editor?: string; initialStatus?: string; initialDate?: string; initialStartTime?: string; initialEndTime?: string; initialDoctor?: string; initialOrganization?: string; history?: boolean }) {
  const clinic = useClinic();
  const { t, language } = useLanguage();
  const [today, setToday] = useState(() => clinicDay());
  const [day, setDay] = useState<string | undefined>(initialDate && isClinicDay(initialDate) ? initialDate : undefined);
  const defaultPeriod: AgendaPeriod = history ? "all" : "upcoming";
  const [period, setPeriod] = useState<AgendaPeriod>(defaultPeriod);
  const [doctor, setDoctor] = useState(initialDoctor ?? "");
  const [doctorSearch, setDoctorSearch] = useState("");
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState(initialStatus && Object.hasOwn(appointmentStatuses, initialStatus) ? initialStatus : "");
  const [view, setView] = useState<"list" | "calendar" | "available">("list");
  const [remoteAppointments, setRemoteAppointments] = useState<ClinicData["appointments"] | null>(null);
  const [monthCursor, setMonthCursor] = useState(`${(day ?? today).slice(0, 7)}-01`);
  const [message, setMessage] = useState<string>();
  useEffect(() => {
    const refreshToday = () => setToday(clinicDay());
    refreshToday();
    const interval = window.setInterval(refreshToday, 30_000);
    window.addEventListener("focus", refreshToday);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshToday);
    };
  }, []);
  const session = getAuthSession();
  const nurseOnly = Boolean(session?.user.roles.includes("NURSE") && !session.user.roles.includes("ADMIN") && !session.user.isPlatformAdmin);
  const canFilterDoctors = Boolean(session?.user.isPlatformAdmin || session?.user.roles.includes("ADMIN"));
  const canCreateAppointments = Boolean(!session?.user.roles.includes("NURSE") && (session?.user.isPlatformAdmin || session?.user.roles.includes("ADMIN") || session?.user.permissions.includes("appointments:write")));
  const scopedDoctor = Boolean(session?.user.roles.includes("DOCTOR") && !canFilterDoctors);
  const data = clinic?.data;
  const contexts = clinic?.contexts?.filter((entry) => entry.organization.id) ?? (data ? [data] : []);
  const [selectedOrganization, setSelectedOrganization] = useState(initialOrganization ?? "");
  const organizationScope = selectedOrganization || (initialOrganization === "all" ? "all" : session?.user.organizationId ?? "");
  const visibleContexts = organizationScope && organizationScope !== "all" ? contexts.filter((entry) => entry.organization.id === organizationScope) : contexts;
  const displayData = visibleContexts.length > 1 ? mergeClinicContexts(visibleContexts) : visibleContexts[0] ?? data;
  // An explicitly selected date determines the period it belongs to.
  const activePeriod = view === "calendar" ? "all" : day && period !== "all" ? (day < today ? "past" : "upcoming") : period;
  useEffect(() => {
    if (!displayData || visibleContexts.length !== 1 || view === "available") {
      setRemoteAppointments(null);
      return;
    }
    const from = activePeriod === "past" ? shiftDay(today, -365) : activePeriod === "all" ? shiftDay(today, -365) : today;
    const to = activePeriod === "past" ? today : activePeriod === "all" ? shiftDay(today, 365) : shiftDay(today, 365);
    let cancelled = false;
    void fetchAppointments({ from, to, doctorId: doctor || undefined, status: status || undefined, type: type || undefined })
      .then((result) => { if (!cancelled) setRemoteAppointments(result.items); })
      .catch(() => { if (!cancelled) setRemoteAppointments(null); });
    return () => { cancelled = true; };
  }, [activePeriod, doctor, status, type, today, view, visibleContexts.length, displayData?.organization.id]);
  const soleDoctorAdmin = Boolean(displayData?.doctors.length === 1 && session?.user.roles.includes("DOCTOR") && session?.user.roles.includes("ADMIN") && !session?.user.isPlatformAdmin);
  const singleDoctorOrganization = Boolean(displayData?.doctors.length === 1);
  const agendaAppointments = remoteAppointments ?? displayData?.appointments ?? [];
  const selected = agendaAppointments.find((appointment) => appointment.id === editor);
  const editorData = selected?.organizationId ? contexts.find((entry) => entry.organization.id === selected.organizationId) ?? data : (initialOrganization && initialOrganization !== "all" ? contexts.find((entry) => entry.organization.id === initialOrganization) ?? data : data);
  const selectedDoctorName = displayData?.doctors.find((entry) => entry.id === doctor)?.name;
  const date = day ?? selected?.date ?? today;
  const filteredAppointments = agendaAppointments
    .filter((entry) => activePeriod === "all" || (activePeriod === "past" ? entry.date < today : entry.date >= today))
    .filter((entry) => (!status || entry.status === status) && (!doctor || entry.doctorId === doctor) && (!type || entry.type === type) && matchesSearch(query, patientName(displayData?.patients ?? [], entry.patientId), entry.reason ?? "")) ?? [];
  const appointments = Array.from(new Map(
    filteredAppointments
      .filter((entry) => !day || entry.date === day)
      .map((entry) => [`${entry.organizationId ?? "default"}-${entry.id}`, entry] as const),
  ).values()).sort(activePeriod === "past" ? (first, second) => bySchedule(second, first) : bySchedule);
  const queueNumbers = new Map<string, number>();
  const queueCounters = new Map<string, number>();
  [...agendaAppointments]
    .filter((entry) => !["CANCELLED", "ARCHIVED"].includes(entry.status))
    .sort((first, second) => bySchedule(first, second) || first.id.localeCompare(second.id))
    .forEach((entry) => {
      const next = (queueCounters.get(entry.date) ?? 0) + 1;
      queueCounters.set(entry.date, next);
      queueNumbers.set(entry.id, next);
    });
  const [year, month] = monthCursor.split("-").map(Number);
  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(year, month, 0).getDate();
  const leadingDays = (monthStart.getDay() + 6) % 7;
  const calendarDays = Array.from({ length: leadingDays + daysInMonth }, (_, index) => index < leadingDays ? null : index - leadingDays + 1);
  const typesForDay = (number: number) => {
    const dateValue = `${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`;
    const counts = new Map<string, number>();
    filteredAppointments.filter((entry) => entry.date === dateValue).forEach((entry) => {
      const label = t(appointmentTypes[entry.type ?? "CONSULTATION"] ?? "Rendez-vous");
      counts.set(label, (counts.get(label) ?? 0) + 1);
    });
    const abbreviations: Record<string, string> = { Consultation: t("Consult."), Opération: t("Opér."), Suivi: t("Suivi"), Contrôle: t("Contr."), Urgence: t("Urg."), Téléconsultation: t("Téléconsult.") };
    return [...counts.entries()].map(([label, count]) => ({ label, shortLabel: abbreviations[label] ?? label, count, urgent: label === "Urgence" }));
  };
  function selectDay(value: string | undefined) {
    setDay(value);
    if (activePeriod !== "all") {
      setPeriod(value ? (value < today ? "past" : "upcoming") : activePeriod);
    }
  }
  function selectPeriod(value: AgendaPeriod) {
    setPeriod(value);
    setDay(undefined);
    const anchor = value === "past" ? shiftDay(today, -1) : today;
    setMonthCursor(`${anchor.slice(0, 7)}-01`);
  }
  const shiftMonth = (offset: number) => {
    const next = new Date(Date.UTC(year, month - 1 + offset, 1));
    setMonthCursor(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`);
    selectDay(undefined);
  };
  function changeStatus(appointment: Appointment, nextStatus: string) {
    if (!clinic || !Object.hasOwn(appointmentStatuses, nextStatus)) return;
    if (appointment.organizationId && appointment.organizationId !== session?.user.organizationId) {
      setSelectedOrganization(appointment.organizationId);
      void switchAuthOrganization(apiBase, appointment.organizationId).catch(() => setMessage("Impossible de changer d’établissement."));
      return;
    }
    const failure = clinic.save((current) => saveAppointment(current, appointment.id, {
      date: appointment.date, startTime: appointment.startTime, endTime: appointment.endTime, roomId: appointment.roomId,
      patientId: appointment.patientId, doctorId: appointment.doctorId, reason: appointment.reason, type: appointment.type,
    }, nextStatus as AppointmentStatus));
    if (failure) setMessage(failure);
  }

  return (
    <>
      <ModuleHeading title="Agenda" description="Rendez-vous à venir, passés et suivi des arrivées." action={!canCreateAppointments ? undefined : { href: `${href}?nouveau=1`, label: "Nouveau rendez-vous" }} />
      {clinic?.error && <p className="form-error" role="alert">{t(clinic.error)}</p>}
      {data ? (
        <section className="panel module-panel" aria-label={t("Rendez-vous")}>
          <div className={`module-toolbar agenda-toolbar agenda-toolbar-${view}`}>
            {view !== "calendar" && <div className="agenda-filter-section agenda-period-section">
              <div className="agenda-filter-row">
                {view === "list" && <label className="agenda-filter-field"><span>{t("Quand ?")}</span><SelectMenu className="period-select" ariaLabel={t("Quand ?")} value={activePeriod} onChange={(value) => selectPeriod(value as AgendaPeriod)} options={agendaPeriods.map(({ value, label }) => ({ value, label }))} /></label>}
                <div className="agenda-filter-field"><span>{t("Date précise")}</span><div className="date-control">
                  <button type="button" className="round-button" aria-label="Jour précédent" onClick={() => selectDay(shiftDay(date, -1))}><ChevronLeft size={18} /></button>
                  <input type="date" aria-label="Filtrer par date" value={day ?? ""} onChange={(event) => { const value = event.target.value; if (!value || isClinicDay(value)) selectDay(value || undefined); }} />
                  <button type="button" className="round-button" aria-label="Jour suivant" onClick={() => selectDay(shiftDay(date, 1))}><ChevronRight size={18} /></button>
                </div></div>
              </div>
            </div>}
            <div className="agenda-filter-section agenda-criteria-section">
              <div className="agenda-section-heading">
                <div>
                  <span className="agenda-filter-section-title">{t("Affiner les résultats")}</span>
                  <small>{t("Filtrez rapidement les créneaux et les patients")}</small>
                </div>
                <span className="agenda-filter-context">{filteredAppointments.length} résultat{filteredAppointments.length > 1 ? "s" : ""}</span>
              </div>
              <div className="agenda-filter-row agenda-filter-primary">
                <label className="agenda-filter-field"><span>{t("Type de rendez-vous")}</span><SelectMenu className="filter-select" ariaLabel={t("Filtrer par type de rendez-vous")} value={type} onChange={setType} options={[{ value: "", label: t("Tous les types") }, ...Object.entries(appointmentTypes).map(([value, label]) => ({ value, label: t(label) }))]} /></label>
                <label className="agenda-filter-field"><span>{t("Statut")}</span><SelectMenu className="filter-select" ariaLabel={t("Filtrer par statut")} value={status} onChange={setStatus} options={[{ value: "", label: t("Tous les statuts") }, ...Object.entries(appointmentStatuses).map(([value, entry]) => ({ value, label: t(entry.label) }))]} /></label>
                <div className="agenda-filter-field agenda-search-field"><span>{t("Patient ou motif")}</span><SearchField label={t("Rechercher un patient ou un motif")} value={query} onChange={setQuery} /></div>
                <button type="button" className="secondary-button agenda-reset-button" onClick={() => { selectPeriod(defaultPeriod); setDoctor(""); setDoctorSearch(""); setQuery(""); setType(""); setStatus(""); setSelectedOrganization(initialOrganization === "all" ? "all" : session?.user.organizationId ?? ""); setView("list"); }}><RotateCcw size={15} /> {t("Réinitialiser")}</button>
              </div>
            </div>
            {view === "calendar" && <div className="view-toggle month-navigation" role="group" aria-label="Navigation du mois"><button type="button" aria-label="Mois précédent" onClick={() => shiftMonth(-1)}><ChevronLeft size={15} /></button><button type="button" aria-label="Mois suivant" onClick={() => shiftMonth(1)}><ChevronRight size={15} /></button></div>}
            <div className="view-toggle" role="group" aria-label="Affichage de l’agenda"><button type="button" title="Liste" aria-label="Afficher la liste" className={view === "list" ? "active" : ""} onClick={() => setView("list")}><List size={17} /></button><button type="button" title="Calendrier" aria-label="Afficher le calendrier" className={view === "calendar" ? "active" : ""} onClick={() => { const calendarDate = day ?? (activePeriod === "past" ? shiftDay(today, -1) : date); setMonthCursor(`${calendarDate.slice(0, 7)}-01`); setView("calendar"); }}><CalendarDays size={16} /></button><button type="button" title="Créneaux disponibles" aria-label="Afficher les créneaux disponibles" className={view === "available" ? "active" : ""} onClick={() => setView("available")}><Clock3 size={17} /></button></div>
          </div>
          {canFilterDoctors && !singleDoctorOrganization && view !== "available" && <div className="agenda-doctor-search" role="search">
            <div className="agenda-doctor-search-copy"><UserRound size={17} aria-hidden="true" /><div><strong>{t("Rechercher un médecin")}</strong><small>{t("Choisissez un médecin pour filtrer son agenda")}</small></div></div>
            <div className="agenda-doctor-search-control"><SelectMenu className="agenda-doctor-select" ariaLabel={t("Rechercher un médecin")} value={doctor} onChange={(value) => { setDoctor(value); setDoctorSearch(value ? (displayData?.doctors.find((entry) => entry.id === value)?.name ?? "") : ""); }} options={[{ value: "", label: t("Tous les médecins") }, ...(displayData?.doctors ?? []).map((entry) => ({ value: entry.id, label: entry.name, translateLabel: false }))]} /></div>
            {selectedDoctorName && !doctorSearch && <span className="agenda-doctor-selected">{t("Médecin sélectionné")}: <b>{selectedDoctorName}</b></span>}
          </div>}
          {message && <p className="form-notice" role="status">{message}</p>}
          {view === "calendar" && <div className="calendar-month-nav-inline"><button type="button" className="round-button" aria-label={t("Mois précédent")} onClick={() => shiftMonth(-1)}><ChevronLeft size={17} /></button><strong>{monthStart.toLocaleDateString(language === "en" ? "en-US" : "fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })}</strong><button type="button" className="round-button" aria-label={t("Mois suivant")} onClick={() => shiftMonth(1)}><ChevronRight size={17} /></button></div>}

          {view === "available" ? <AvailableSlotsView data={data} doctor={doctor} initialDate={date} /> : view === "calendar" ? <section className="agenda-calendar" aria-label={t("Calendrier des rendez-vous")}>
            <div className="calendar-heading"><strong>{monthStart.toLocaleDateString(language === "en" ? "en-US" : "fr-FR", { month: "long", year: "numeric" })}</strong></div>
            <div className="calendar-weekdays">{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((label) => <span key={label}>{t(label)}</span>)}</div>
            <div className="calendar-grid">{calendarDays.map((number, index) => {
              if (number === null) return <span className="calendar-empty" key={`empty-${index}`} />;
              const dayValue = `${year}-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`;
              const dayTypes = typesForDay(number);
              const hasUrgency = dayTypes.some((entry) => entry.urgent);
              return <button type="button" className={`calendar-day${day === dayValue ? " selected" : ""}${dayValue < today ? " calendar-day-past" : ""}${dayValue === today ? " calendar-day-today" : ""}${hasUrgency ? " calendar-day-urgent" : ""}`} key={number} aria-current={dayValue === today ? "date" : undefined} onClick={() => { selectDay(dayValue); setView("list"); }}>
                <b>{number}</b>
                <span className="calendar-type-summary">{dayTypes.map(({ label, shortLabel, count, urgent }) => <small className={urgent ? "calendar-type-urgent" : ""} key={label} title={`${count} ${label}`}>{urgent && <AlertTriangle size={11} aria-hidden="true" />}{count} {shortLabel}</small>)}</span>
              </button>;
            })}</div>
          </section> : <PaginatedTable
            key={`${activePeriod}-${day ?? ""}`}
            headers={["N°", "Date et horaire", "Patient", ...(contexts.length > 1 ? ["Établissement"] : []), "Type de rendez-vous", (scopedDoctor || soleDoctorAdmin) ? "Salle" : "Médecin et salle", "Statut", ...(!nurseOnly ? ["Actions"] : [])]}
            items={appointments}
            getKey={(appointment) => `${appointment.organizationId ?? "default"}-${appointment.id}`}
            emptyLabel={day ? "Aucun rendez-vous pour cette date et ces filtres." : "Aucun rendez-vous ne correspond à ces filtres."}
            renderRow={(appointment) => <tr key={`${appointment.organizationId ?? "default"}-${appointment.id}`} className={appointment.type === "URGENT" ? "appointment-row-urgent" : undefined}>
              <td><span className="queue-number" title={t("Numéro de passage")}>#{queueNumbers.get(appointment.id) ?? "—"}</span></td>
              <td className="cell-lines nowrap"><span>{formatDay(appointment.date)}</span><small>{appointment.startTime} – {appointment.endTime}</small><span className={`agenda-date-label ${appointment.date < today ? "past" : appointment.date === today ? "today" : "upcoming"}`}>{t(appointment.date < today ? "Passé" : appointment.date === today ? "Aujourd’hui" : "À venir")}</span></td>
              <th scope="row" className="cell-lines"><Link className="record-link" href={`${href}?fiche=${appointment.id}`} scroll={false} onClick={(event) => { if (appointment.organizationId && appointment.organizationId !== session?.user.organizationId) { event.preventDefault(); setSelectedOrganization(appointment.organizationId); void switchAuthOrganization(apiBase, appointment.organizationId); } }}>{patientName(displayData.patients, appointment.patientId)}</Link>{appointment.organizationName && contexts.length > 1 && <small className="agenda-organization-label">{appointment.organizationName}</small>}{appointment.type === "URGENT" && <span className="urgent-badge"><AlertTriangle size={13} aria-hidden="true" />{t("Urgence")}</span>}{appointment.reason && <small>{appointment.reason}</small>}</th>
              {contexts.length > 1 && <td className="cell-lines"><span>{appointment.organizationName ?? "—"}</span></td>}
              <td>{t(appointmentTypes[appointment.type ?? "CONSULTATION"] ?? "Rendez-vous")}</td>
              <td className="cell-lines">{!(scopedDoctor || soleDoctorAdmin) && <span>{recordName(displayData.doctors, appointment.doctorId)}</span>}{appointment.roomId && <small>{recordName(displayData.rooms, appointment.roomId)}</small>}</td>
              <td>{nurseOnly ? <StatusPill {...appointmentStatuses[appointment.status]} /> : <StatusMenu appointment={appointment} onChange={(value) => changeStatus(appointment, value)} />}</td>
              {!nurseOnly && <td className="table-actions actions-column"><Link className="table-action icon-action" href={`${href}?fiche=${appointment.id}`} scroll={false} title="Modifier" aria-label="Modifier le rendez-vous"><Pencil size={15} /></Link><button type="button" className="table-action icon-action" title="Archiver" aria-label="Archiver le rendez-vous" onClick={() => setMessage("L’archivage des rendez-vous sera disponible avec le statut d’archivage.")}><Archive size={15} /></button></td>}
            </tr>}
          />}
        </section>
      ) : <LoadingPanel />}

      {data && editor && (editor === "nouveau" || selected
        ? <AppointmentEditor key={editor} appointment={selected} data={editorData ?? data} organizations={contexts} initialOrganization={initialOrganization} date={date} initialStartTime={initialStartTime} initialEndTime={initialEndTime} initialDoctor={initialDoctor} />
        : <EditorUnavailable closeHref={href} />)}
    </>
  );
}

function AvailableSlotsView({ data, doctor, initialDate }: { data: ClinicData; doctor: string; initialDate: string }) {
  const { t } = useLanguage();
  const clinic = useClinic();
  const contexts = clinic?.contexts ?? [data];
  const [days, setDays] = useState(14);
  const [duration, setDuration] = useState("30");
  const [selectedDoctor, setSelectedDoctor] = useState(doctor);
  const [selectedOrganization, setSelectedOrganization] = useState("");
  useEffect(() => setSelectedDoctor(doctor), [doctor]);
  const start = 8 * 60;
  const end = 18 * 60;
  const activeStatuses = new Set(["PLANNED", "CONFIRMED", "ARRIVED", "IN_CONSULTATION"]);
  const overlaps = (date: string, from: number, to: number, slot: { date: string; startTime: string; endTime: string }) => slot.date === date && from < toMinutes(slot.endTime) && toMinutes(slot.startTime) < to;
  const availableContexts = contexts.filter((entry) => !selectedOrganization || entry.organization.id === selectedOrganization);
  const availableDoctors = [...new Map(availableContexts.flatMap((entry) => entry.doctors).map((entry) => [entry.id, entry])).values()];
  const slots: { date: string; start: string; end: string; doctorId: string; roomId: string; doctorName: string; roomName: string; additionalRooms: string[]; organizationId: string; organizationName: string; state: "available" | "appointment" | "operation"; stateLabel?: string }[] = [];
  for (const context of availableContexts) {
    const activeAppointments = context.appointments.filter((entry) => activeStatuses.has(entry.status));
    const activeOperations = context.operations.filter((entry) => ["PLANNED", "CONFIRMED", "PREPARATION", "IN_PROGRESS"].includes(entry.status));
    const doctors = selectedDoctor ? context.doctors.filter((entry) => entry.id === selectedDoctor) : context.doctors;
    for (let offset = 0; offset < days; offset += 1) {
    const date = shiftDay(initialDate, offset);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    for (const person of doctors) for (let from = start; from + Number(duration) <= end; from += Number(duration)) {
      const to = from + Number(duration);
      const appointments = activeAppointments.filter((entry) => entry.doctorId === person.id);
      const operations = activeOperations.filter((entry) => [entry.responsibleDoctorId, ...entry.teamIds].includes(person.id));
      const blockingAppointment = appointments.find((entry) => overlaps(date, from, to, entry));
      const blockingOperation = operations.find((entry) => overlaps(date, from, to, entry));
      if (blockingAppointment || blockingOperation) {
        slots.push({ date, start: minutesToTime(from), end: minutesToTime(to), doctorId: person.id, doctorName: person.name, roomId: "", roomName: "—", additionalRooms: [], organizationId: context.organization.id ?? "", organizationName: context.organization.name, state: blockingOperation ? "operation" : "appointment", stateLabel: blockingOperation ? "Opération" : "Rendez-vous" });
        continue;
      }
      const freeRooms = context.rooms.filter((roomEntry) => roomEntry.isActive !== false && !activeAppointments.some((appointment) => appointment.roomId === roomEntry.id && overlaps(date, from, to, appointment)) && !activeOperations.some((operation) => operation.roomId === roomEntry.id && overlaps(date, from, to, operation)));
      if (freeRooms.length) slots.push({ date, start: minutesToTime(from), end: minutesToTime(to), doctorId: person.id, doctorName: person.name, roomId: freeRooms[0].id, roomName: freeRooms[0].name, additionalRooms: freeRooms.slice(1).map((room) => room.name), organizationId: context.organization.id ?? "", organizationName: context.organization.name, state: "available" });
    }
    }
  }
  const uniqueSlots = [...new Map(slots.map((slot) => [`${slot.organizationId}-${slot.date}-${slot.start}-${slot.doctorId}`, slot])).values()];
  const grouped = [...new Map(uniqueSlots.map((slot) => [slot.date, uniqueSlots.filter((entry) => entry.date === slot.date)])).entries()];
  return <section className="available-slots" aria-label={t("Créneaux disponibles")}>
    <div className="available-slots-hero">
      <div className="available-slots-hero-icon"><CalendarDays size={22} aria-hidden="true" /></div>
      <div><span className="available-slots-kicker">{t("PLANIFICATION INTELLIGENTE")}</span><h2>{t("Réservez au meilleur moment")}</h2><p>{t("Une vue claire des disponibilités, calculées selon les rendez-vous, les opérations et les salles réellement libres.")}</p></div>
      <div className="available-slots-total"><strong>{slots.length}</strong><span>{t("créneaux trouvés")}</span></div>
    </div>
    <div className="available-slots-toolbar"><div><strong>{t("Vos critères de recherche")}</strong><p className="form-note">{t("Les rendez-vous actifs et les opérations impliquant le médecin sont automatiquement exclus.")}</p></div><div className="available-slots-controls">{contexts.length > 1 && <div className="available-filter available-filter-doctor"><span>{t("Établissement")}</span><SelectMenu className="available-filter-menu" ariaLabel={t("Établissement du créneau")} value={selectedOrganization} onChange={setSelectedOrganization} options={[{ value: "", label: t("Tous les établissements"), translateLabel: false }, ...contexts.map((entry) => ({ value: entry.organization.id ?? "", label: entry.organization.name, translateLabel: false }))]} /></div>}{data.doctors.length > 1 && <div className="available-filter available-filter-doctor"><span>{t("Médecin")}</span><SelectMenu className="available-filter-menu" ariaLabel={t("Médecin du créneau")} value={selectedDoctor} onChange={setSelectedDoctor} options={[{ value: "", label: t("Tous les médecins"), translateLabel: false }, ...availableDoctors.map((entry) => ({ value: entry.id, label: entry.name, translateLabel: false }))]} /></div>}<div className="available-filter"><span>{t("Durée")}</span><SelectMenu className="available-filter-menu" ariaLabel={t("Durée du créneau")} value={duration} onChange={setDuration} options={[{ value: "30", label: "30 min", translateLabel: false }, { value: "45", label: "45 min", translateLabel: false }, { value: "60", label: "1 h", translateLabel: false }, { value: "90", label: "1 h 30", translateLabel: false }]} /></div><div className="available-filter"><span>{t("Horizon")}</span><SelectMenu className="available-filter-menu" ariaLabel={t("Horizon de recherche")} value={String(days)} onChange={(value) => setDays(Number(value))} options={[{ value: "7", label: t("7 jours"), translateLabel: false }, { value: "14", label: t("14 jours"), translateLabel: false }, { value: "30", label: t("30 jours"), translateLabel: false }]} /></div></div></div>
    {!grouped.length ? <EmptyState>{t("Aucun créneau disponible sur cet horizon.")}</EmptyState> : <div className="available-slots-days">{grouped.map(([date, daySlots], index) => <details className="available-day" key={date} open={index === 0}><summary className="available-day-heading"><div className="available-day-date"><span>{formatDay(date, { weekday: "short" })}</span><strong>{formatDay(date, { day: "numeric", month: "long" })}</strong></div><span className="available-day-count">{daySlots.length} {t(daySlots.length > 1 ? "créneaux" : "créneau")}</span><ChevronDown size={17} aria-hidden="true" /></summary><div className="available-slot-grid">{daySlots.map((slot) => <article className={`available-slot-card slot-${slot.state}`} key={`${slot.organizationId}-${slot.date}-${slot.start}-${slot.doctorId}`}><div className="available-slot-time"><Clock3 size={16} aria-hidden="true" /><strong>{slot.start}</strong><span>– {slot.end}</span></div><div className="available-slot-details">{availableDoctors.length > 1 && <span><UserRound size={14} aria-hidden="true" />{slot.doctorName}</span>}{contexts.length > 1 && <span><MapPin size={14} aria-hidden="true" />{slot.organizationName}</span>}<span><MapPin size={14} aria-hidden="true" />{slot.roomName}{slot.additionalRooms.length > 0 && <small className="available-room-count">+{slot.additionalRooms.length} {t(slot.additionalRooms.length === 1 ? "salle disponible" : "salles disponibles")}</small>}</span></div>{slot.state === "available" ? <Link className="available-slot-action" href={`${href}?nouveau=1&jour=${slot.date}&debut=${slot.start}&fin=${slot.end}&medecin=${slot.doctorId}&etablissement=${slot.organizationId}`} onClick={(event) => { if (slot.organizationId !== getAuthSession()?.user.organizationId) { event.preventDefault(); void switchAuthOrganization(apiBase, slot.organizationId).then(() => window.location.assign(event.currentTarget.href)); } }}>{t("Réserver")} <ArrowRight size={14} aria-hidden="true" /></Link> : <span className="available-slot-status">{t(slot.stateLabel ?? "Indisponible")}</span>}</article>)}</div></details>)}</div>}
  </section>;
}

function toMinutes(value: string) { const [hours, minutes] = value.split(":").map(Number); return hours * 60 + minutes; }
function minutesToTime(value: number) { return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`; }
function roomBusyForAppointment(roomId: string, date: string, startTime: string, endTime: string, data: ClinicData, excludedAppointmentId?: string) {
  const from = toMinutes(startTime);
  const to = toMinutes(endTime);
  if (!date || !Number.isFinite(from) || !Number.isFinite(to) || from >= to) return false;
  const overlaps = (entry: { date: string; startTime: string; endTime: string }) => entry.date === date && from < toMinutes(entry.endTime) && toMinutes(entry.startTime) < to;
  return data.appointments.some((entry) => entry.id !== excludedAppointmentId && activeRoomAppointmentStatuses.has(entry.status) && entry.roomId === roomId && overlaps(entry))
    || data.operations.some((entry) => entry.appointmentId !== excludedAppointmentId && activeRoomOperationStatuses.has(entry.status) && entry.roomId === roomId && overlaps(entry));
}

function StatusMenu({ appointment, onChange }: { appointment: Appointment; onChange: (value: string) => void }) {
  const { t } = useLanguage();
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
    <button ref={triggerRef} type="button" className={`status-menu-trigger status-${appointment.status.toLowerCase()}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{t(appointmentStatuses[appointment.status].label)}<ChevronDown size={14} /></button>
    {open && position && createPortal(<div className="status-menu-list status-menu-list-portal" role="listbox" aria-label={t("Choisir le statut")} style={{ top: position.top, left: position.left, minWidth: position.width }}>{choices.map((value) => <button type="button" role="option" aria-selected={value === appointment.status} className={value === appointment.status ? "active" : ""} key={value} onClick={() => { onChange(value); setOpen(false); }}>{t(appointmentStatuses[value].label)}</button>)}</div>, document.body)}
  </div>;
}

export function AppointmentEditor({ appointment, data, organizations = [], initialOrganization, date, initialStartTime, initialEndTime, initialDoctor, closeHref = href, onClose }: { appointment?: Appointment; data: ClinicData; organizations?: ClinicData[]; initialOrganization?: string; date: string; initialStartTime?: string; initialEndTime?: string; initialDoctor?: string; closeHref?: string; onClose?: () => void }) {
  const { t } = useLanguage();
  const slot = appointment ?? { date, startTime: initialStartTime || "09:00", endTime: initialEndTime || "09:30", roomId: "" };
  const choices = appointment ? appointmentStatusChoices(appointment.status) : [];
  const session = getAuthSession();
  const normalizedRoles = (session?.user.roles ?? []).map((role) => role.toUpperCase());
  const nurseOnly = Boolean(normalizedRoles.includes("NURSE") && !normalizedRoles.includes("ADMIN") && !session?.user.isPlatformAdmin);
  const appointmentReadOnly = Boolean(session && !session.user.permissions.some((permission) => permission.toLowerCase() === "appointments:write"));
  const readOnly = Boolean(appointment && (choices.length === 1 || nurseOnly || appointmentReadOnly));
  const slotLocked = Boolean(appointment && (!canEditAppointmentSlot(appointment.status) || nurseOnly || appointmentReadOnly));
  const linked = data.consultations.find((entry) => entry.appointmentId === appointment?.id);
  const participantsLocked = slotLocked || Boolean(linked);
  const isConnectedDoctor = Boolean(session?.user.roles.includes("DOCTOR") && !session.user.roles.includes("ADMIN") && !session.user.isPlatformAdmin && session.user.doctorId);
  const canChooseOrganization = Boolean(session?.user.roles.includes("DOCTOR") && !session.user.isPlatformAdmin && organizations.length > 1);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState(appointment?.organizationId ?? (initialOrganization && initialOrganization !== "all" ? initialOrganization : session?.user.organizationId ?? ""));
  const [organizationSwitching, setOrganizationSwitching] = useState(false);
  const [organizationSwitchError, setOrganizationSwitchError] = useState("");
  const selectedDoctorId = appointment?.doctorId ?? initialDoctor ?? (isConnectedDoctor ? session!.user.doctorId! : data.doctors.length === 1 ? data.doctors[0].id : "");
  const doctorLocked = participantsLocked || isConnectedDoctor || data.doctors.length === 1;
  const availableRooms = data.rooms.filter((room) => room.isActive !== false && !roomBusyForAppointment(room.id, slot.date, slot.startTime, slot.endTime, data, appointment?.id));

  return (
    <EditorDialog title={appointment ? "Rendez-vous" : "Nouveau rendez-vous"} closeHref={closeHref} onClose={onClose}>
      <EditorForm closeHref={closeHref} onSave={readOnly ? undefined : (current, fields) => {
        if (canChooseOrganization && getAuthSession()?.user.organizationId !== selectedOrganizationId) {
          throw new ClinicRuleError(t("Confirmez l’établissement sélectionné avant d’enregistrer."));
        }
        return saveAppointment(current, appointment?.id, {
        ...readSchedule(fields),
        patientId: participantsLocked ? appointment?.patientId ?? "" : readField(fields, "patientId"),
        doctorId: participantsLocked ? appointment?.doctorId ?? "" : readField(fields, "doctorId"),
        reason: readField(fields, "reason"), type: readField(fields, "type") as Appointment["type"],
      }, appointment ? readField(fields, "status") as AppointmentStatus : "PLANNED");
      }}>
        <fieldset className="form-grid" disabled={slotLocked || organizationSwitching}>
          <PatientField patients={data.patients} value={appointment?.patientId} locked={participantsLocked} />
          {doctorLocked ? <Field label={isConnectedDoctor ? "Médecin connecté" : "Médecin"}><input readOnly value={recordName(data.doctors, selectedDoctorId)} /><input type="hidden" name="doctorId" value={selectedDoctorId} /></Field> : <DoctorField doctors={data.doctors} value={selectedDoctorId} />}
          {canChooseOrganization && <Field label="Établissement"><SelectMenu name="organizationId" value={selectedOrganizationId} disabled={organizationSwitching} ariaLabel="Établissement" options={organizations.map((entry) => ({ value: entry.organization.id ?? "", label: entry.organization.name, translateLabel: false }))} onChange={(value) => { if (value === selectedOrganizationId) return; setSelectedOrganizationId(value); setOrganizationSwitchError(""); if (value !== session?.user.organizationId) { setOrganizationSwitching(true); void switchAuthOrganization(apiBase, value).then((switched) => { setOrganizationSwitching(false); if (!switched) setOrganizationSwitchError(t("Impossible de changer d’établissement.")); }).catch((error) => { setOrganizationSwitching(false); setOrganizationSwitchError(error instanceof Error ? error.message : t("Impossible de changer d’établissement.")); }); } }} /></Field>}
          <ScheduleFields slot={slot} rooms={availableRooms} />
          <Field label="Type de rendez-vous"><SelectMenu name="type" defaultValue={appointment?.type ?? "CONSULTATION"} ariaLabel="Type de rendez-vous" options={Object.entries(appointmentTypes).map(([value, label]) => ({ value, label }))} /></Field>
          {appointment && <Field label="Statut">{readOnly ? <StatusPill {...appointmentStatuses[appointment.status]} /> : <SelectMenu className="status-select" name="status" defaultValue={appointment.status} ariaLabel="Statut" options={choices.map((status) => ({ value: status, label: appointmentStatuses[status].label }))} />}</Field>}
          <Field label="Motif" wide><input name="reason" defaultValue={appointment?.reason} maxLength={160} /></Field>
        </fieldset>
        {organizationSwitching && <p role="status" className="form-note">{t("Confirmation de l’établissement…")}</p>}
        {organizationSwitchError && <p role="alert" className="form-error">{t(organizationSwitchError)}</p>}
        {appointment && (
          <div className="form-context">
            {!nurseOnly && appointment.type !== "OPERATION" && (linked ? <Link className="record-link" href={`/consultations?fiche=${linked.id}`}>Ouvrir la consultation</Link>
              : isAppointmentScheduled(appointment.status) && <Link className="record-link" href={`/consultations?nouveau=1&rendezVous=${appointment.id}`}>Créer la consultation</Link>)}
          </div>
        )}
      </EditorForm>
    </EditorDialog>
  );
}

