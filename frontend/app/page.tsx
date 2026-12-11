"use client";

import { CalendarDays, ChevronRight, ClipboardList, Clock3, FileText, Plus, Stethoscope, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState, StatusPill } from "./shared/components";
import { useClinic } from "./clinique/clinic-provider";
import { useLanguage } from "./i18n";
import { appointmentStatuses, bySchedule, clinicDay, formatDay, patientName, recordName, type ClinicData } from "./clinique/model";
import { isAppointmentScheduled, isOperationScheduled } from "./clinique/rules";

export default function DashboardPage() {
  const clinic = useClinic();
  const { t } = useLanguage();
  const today = clinicDay();

  return (
    <>
      <div className="welcome-row">
        <div>
          <p className="eyebrow">{formatDay(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
          <h1>{t("Tableau de bord")}</h1>
        </div>
        <Link className="primary-button" href="/agenda?nouveau=1"><Plus size={18} /> {t("Nouveau rendez-vous")}</Link>
      </div>
      <DashboardActivity data={clinic?.data ?? emptyClinicData} today={today} />
    </>
  );
}

const emptyClinicData: ClinicData = {
  organization: { name: "", city: "", type: "CABINET", countryIds: [] },
  countries: [],
  medications: [],
  prescriptionParameters: [],
  doctors: [], nurses: [], departments: [], rooms: [], patients: [], medicalRecords: [], appointments: [],
  consultations: [], operations: [], inventory: [], stockMovements: [], documents: [],
};

function DashboardActivity({ data, today }: { data: ClinicData; today: string }) {
  const { t } = useLanguage();
  const appointments = data.appointments.filter((entry) => entry.date === today && isAppointmentScheduled(entry.status)).sort(bySchedule);
  const upcomingAppointments = data.appointments.filter((entry) => entry.date >= today && isAppointmentScheduled(entry.status) && entry.status !== "COMPLETED").sort(bySchedule);
  const waiting = appointments.filter((entry) => entry.status === "ARRIVED");
  const upcomingControls = data.appointments.filter((entry) => entry.date >= today && entry.type === "CONTROL" && isAppointmentScheduled(entry.status) && entry.status !== "COMPLETED").sort(bySchedule);
  const validated = data.consultations.filter((entry) => entry.validatedAt && clinicDay(new Date(entry.validatedAt)) === today);
  const operations = data.operations.filter((entry) => entry.date >= today && isOperationScheduled(entry.status) && entry.status !== "COMPLETED").sort(bySchedule);

  return (
    <>
      <div className="metric-grid">
        <MetricCard Icon={CalendarDays} label={t("Rendez-vous aujourd’hui")} context={t("Sur la journée")} value={appointments.length} tone="teal" href={`/agenda?jour=${today}`} />
        <MetricCard Icon={Users} label={t("Patients en attente")} context={t("À prendre en charge")} value={waiting.length} tone="amber" href={`/agenda?jour=${today}&statut=ARRIVED`} />
        <MetricCard Icon={ClipboardList} label={t("Consultations validées")} context={t("Aujourd’hui")} value={validated.length} tone="blue" href="/consultations" />
        <MetricCard Icon={Stethoscope} label={t("Opérations à venir")} context={t("Planning futur")} value={operations.length} tone="violet" href="/operations" />
      </div>

      <div className="dashboard-grid">
        <section className="panel agenda-panel">
          <div className="panel-heading"><h2>{t("Prochains rendez-vous")}</h2><Link className="quiet-button" href={`/agenda?jour=${today}`}>{t("Voir l’agenda")} <ChevronRight size={16} /></Link></div>
          {upcomingAppointments.length ? (
            <div className="appointment-list">
              {upcomingAppointments.slice(0, 4).map((entry) => {
                const name = patientName(data.patients, entry.patientId);
                return (
                  <Link className="appointment-row" href={`/agenda?fiche=${entry.id}`} key={entry.id}>
                    <span className="time-block"><Clock3 size={14} /><small>{formatDay(entry.date, { day: "numeric", month: "short" })}</small><b>{entry.startTime}</b></span>
                    <span className="patient-initials" aria-hidden="true">{name.split(" ").slice(0, 2).map((part) => part[0]).join("")}</span>
                    <span className="appointment-info"><strong>{name}</strong><span>{[entry.reason, recordName(data.doctors, entry.doctorId)].filter(Boolean).join(" · ")}</span></span>
                    <StatusPill {...appointmentStatuses[entry.status]} />
                    <ChevronRight size={17} className="card-chevron" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          ) : <EmptyState>{t("Aucun prochain rendez-vous.")}</EmptyState>}
        </section>

        <section className="panel operations-panel">
          <div className="panel-heading">
            <h2>{t("Prochaines opérations")}</h2>
            <Link href="/operations?nouveau=1" className="round-button" aria-label={t("Planifier une opération")}><Plus size={17} /></Link>
          </div>
          {operations.length ? (
            <div className="operation-list">
              {operations.slice(0, 3).map((entry) => (
                <Link className="operation-card" href={`/operations?fiche=${entry.id}`} key={entry.id}>
                  <span className="date-tile violet"><strong>{Number(entry.date.slice(-2))}</strong><span>{formatDay(entry.date, { month: "short" })}</span></span>
                  <span className="operation-info"><strong>{entry.title}</strong><span>{patientName(data.patients, entry.patientId)}</span><small>{recordName(data.rooms, entry.roomId)} · {entry.startTime}</small></span>
                  <ChevronRight size={17} className="card-chevron" aria-hidden="true" />
                </Link>
              ))}
            </div>
          ) : <EmptyState>{t("Aucune opération à venir.")}</EmptyState>}
          <Link className="outline-button" href="/operations">{t("Voir le planning opératoire")} <ChevronRight size={16} /></Link>
        </section>
      </div>

      <div className="bottom-grid">
        <section className="panel waiting-panel">
          <div className="panel-heading"><h2>{t("Contrôles à venir")}</h2><Link className="quiet-button" href="/agenda">{t("Voir l’agenda")} <ChevronRight size={16} /></Link></div>
          {upcomingControls.length ? (
            <ul className="waiting-list">
              {upcomingControls.slice(0, 4).map((entry) => (
                <li key={entry.id}><Link className="record-link" href={`/agenda?fiche=${entry.id}`}>{patientName(data.patients, entry.patientId)}</Link><span>{formatDay(entry.date, { day: "numeric", month: "short" })} · {entry.startTime}</span></li>
              ))}
            </ul>
          ) : <EmptyState>{t("Aucun contrôle à venir.")}</EmptyState>}
        </section>

        <section className="panel quick-panel">
          <div className="panel-heading"><h2>{t("Accès rapides")}</h2></div>
          <div className="quick-actions">
            <QuickAction Icon={Users} label={t("Ajouter un patient")} href="/patients?nouveau=1" />
            <QuickAction Icon={ClipboardList} label={t("Créer une consultation")} href="/consultations?nouveau=1" />
            <QuickAction Icon={FileText} label={t("Référencer un document")} href="/documents?nouveau=1" />
          </div>
        </section>
      </div>
    </>
  );
}

function MetricCard({ Icon, label, context, value, tone, href }: { Icon: LucideIcon; label: string; context: string; value: number; tone: string; href: string }) {
  return (
    <Link href={href} className="metric-card">
      <span className="metric-card-top"><span className="metric-card-heading"><span className={`metric-icon ${tone}`}><Icon size={19} /></span><p className="metric-label">{label}</p></span><ChevronRight size={16} className="metric-card-chevron" aria-hidden="true" /></span>
      <div className="metric-card-bottom"><strong className="metric-value">{value}</strong><span className={`metric-context ${tone}`}>{context}</span></div>
    </Link>
  );
}

function QuickAction({ Icon, label, href }: { Icon: LucideIcon; label: string; href: string }) {
  return <Link href={href} className="quick-action"><span><Icon size={18} /></span><b>{label}</b><ChevronRight size={16} /></Link>;
}
