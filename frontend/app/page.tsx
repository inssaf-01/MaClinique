"use client";

import { Activity, AlertTriangle, CalendarDays, CheckCircle2, ChevronRight, ClipboardList, Clock3, FileText, Plus, Stethoscope, UserRound, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { PlatformDashboard } from "./platform/dashboard";
import { EmptyState, StatusPill } from "./shared/components";
import { useClinic } from "./clinique/clinic-provider";
import { useLanguage } from "./i18n";
import { useState } from "react";
import { appointmentStatuses, bySchedule, clinicDay, formatDay, formatRecordedDate, patientName, recordName, type ClinicData } from "./clinique/model";
import { isAppointmentScheduled, isOperationScheduled } from "./clinique/rules";
import { getAuthSession } from "./auth-client";

export default function DashboardPage() {
  const clinic = useClinic();
  const { t } = useLanguage();
  const today = clinicDay();
  const session = getAuthSession();
  if (session?.user.isPlatformAdmin) return <PlatformDashboard />;
  if (session?.user.roles.includes("ORGANIZATION_ADMIN") || session?.user.roles.includes("CABINET_ADMIN")) return <OrganizationAdminDashboard data={clinic?.data ?? emptyClinicData} today={today} />;
  if (session?.user.roles.includes("NURSE")) return <NurseDashboard data={clinic?.data ?? emptyClinicData} today={today} />;
  if (session?.user.roles.includes("DOCTOR") && session.user.doctorId) return <DoctorDashboard data={clinic?.data ?? emptyClinicData} today={today} doctorId={session.user.doctorId} doctorName={session.user.name} />;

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

function NurseDashboard({ data, today }: { data: ClinicData; today: string }) {
  const { t } = useLanguage();
  const todayAppointments = data.appointments.filter((entry) => entry.date === today && isAppointmentScheduled(entry.status) && entry.status !== "COMPLETED");
  const todayOperations = data.operations.filter((entry) => entry.date === today && isOperationScheduled(entry.status) && entry.status !== "COMPLETED");
  const patientsToPrepare = new Set([...todayAppointments.map((entry) => entry.patientId), ...todayOperations.map((entry) => entry.patientId)]).size;
  return <>
    <div className="welcome-row"><div><p className="eyebrow">{formatDay(today, { weekday: "long", day: "numeric", month: "long" })}</p><h1>{t("Tableau de bord infirmier")}</h1><p className="dashboard-subtitle">{t("Les patients et opérations à préparer aujourd’hui.")}</p></div></div>
    <div className="metric-grid organization-metrics"><MetricCard Icon={CalendarDays} label={t("Rendez-vous à préparer")} context={t("Aujourd’hui") } value={todayAppointments.length} tone="blue" href="/agenda" /><MetricCard Icon={Stethoscope} label={t("Opérations du jour")} context={t("Coordination des équipes") } value={todayOperations.length} tone="violet" href="/operations" /><MetricCard Icon={Users} label={t("Patients à préparer")} context={t("Rendez-vous et opérations") } value={patientsToPrepare} tone="teal" href="/patients" /></div>
    <div className="dashboard-grid organization-dashboard-grid"><section className="panel"><div className="panel-heading"><div><h2>{t("Opérations du jour")}</h2><small className="panel-caption">{t("Préparation, salle et équipe")}</small></div><Stethoscope size={17} className="panel-heading-icon" /></div>{todayOperations.length ? <ul className="management-list">{todayOperations.map((entry) => <li key={entry.id}><span className="list-icon blue"><ClipboardList size={15} /></span><span><strong>{entry.title}</strong><small>{patientName(data.patients, entry.patientId)} · {entry.startTime} – {entry.endTime}</small></span></li>)}</ul> : <EmptyState>{t("Aucune opération prévue aujourd’hui.")}</EmptyState>}</section><section className="panel"><div className="panel-heading"><div><h2>{t("Rendez-vous à préparer")}</h2><small className="panel-caption">{t("Accès rapide à l’agenda")}</small></div><CalendarDays size={17} className="panel-heading-icon" /></div>{todayAppointments.length ? <ul className="management-list">{todayAppointments.slice(0, 6).map((entry) => <li key={entry.id}><span className="list-icon blue"><Clock3 size={15} /></span><span><strong>{patientName(data.patients, entry.patientId)}</strong><small>{entry.startTime} – {entry.endTime} · {t(appointmentStatuses[entry.status].label)}</small></span></li>)}</ul> : <EmptyState>{t("Aucun rendez-vous à préparer aujourd’hui.")}</EmptyState>}</section></div>
  </>;
}

const emptyClinicData: ClinicData = {
  organization: { name: "", city: "", type: "CABINET", countryIds: [] },
  countries: [],
  medications: [],
    documentTypes: [], patientIdentifierTypes: [],
  prescriptionParameters: [],
  bloodGroups: [],
  doctors: [], nurses: [], departments: [], rooms: [], patients: [], medicalRecords: [], appointments: [],
  consultations: [], operations: [], inventory: [], stockMovements: [], documents: [],
};

function OrganizationAdminDashboard({ data, today }: { data: ClinicData; today: string }) {
  const { t } = useLanguage();
  const [appointmentPeriod, setAppointmentPeriod] = useState<7 | 30 | 60>(7);
  const horizon = new Date(`${today}T23:59:59Z`); horizon.setUTCDate(horizon.getUTCDate() + 7);
  const upcoming = data.appointments.filter(entry => entry.date >= today && entry.date <= horizon.toISOString().slice(0, 10) && isAppointmentScheduled(entry.status));
  const todayAppointments = upcoming.filter(entry => entry.date === today);
  const activePatients = data.patients.filter(patient => !patient.isArchived).length;
  const openOperations = data.operations.filter(entry => entry.date >= today && isOperationScheduled(entry.status) && entry.status !== "COMPLETED");
  const drafts = data.consultations.filter(entry => entry.status === "DRAFT").length;
  const unfinishedAppointment = (entry: ClinicData["appointments"][number]) => entry.status !== "COMPLETED" && entry.status !== "CANCELLED" && entry.status !== "ARCHIVED";
  const remainingToday = data.appointments.filter(entry => entry.date === today && unfinishedAppointment(entry)).length;
  const urgentToday = data.appointments.filter(entry => entry.date === today && entry.type === "URGENT" && unfinishedAppointment(entry)).length;
  const overdueAppointments = data.appointments.filter(entry => entry.date < today && unfinishedAppointment(entry)).length;
  const appointmentTypes = ["CONSULTATION", "CONTROL", "FOLLOW_UP", "URGENT", "REMOTE", "OTHER"] as const;
  const typeLabels: Record<string, string> = { CONSULTATION: t("Consultation"), CONTROL: t("Contrôle"), FOLLOW_UP: t("Suivi"), URGENT: t("Urgence"), REMOTE: t("À distance"), OTHER: t("Autre") };
  const typeColors = ["#087f7b", "#4f8ecb", "#8064b8", "#d86666", "#d69b43", "#91a4ad"];
  const periodEnd = new Date(`${today}T23:59:59Z`); periodEnd.setUTCDate(periodEnd.getUTCDate() + appointmentPeriod - 1);
  const periodAppointments = data.appointments.filter(entry => entry.date >= today && entry.date <= periodEnd.toISOString().slice(0, 10) && isAppointmentScheduled(entry.status));
  const appointmentTypeCounts = appointmentTypes.map(type => ({ type, count: periodAppointments.filter(entry => entry.type === type).length })).filter(entry => entry.count > 0);
  const appointmentTotal = appointmentTypeCounts.reduce((sum, entry) => sum + entry.count, 0);
  const pieStops = appointmentTypeCounts.reduce<{ stops: string[]; offset: number }>((result, entry, index) => { const end = result.offset + entry.count / appointmentTotal * 100; result.stops.push(`${typeColors[index]} ${result.offset}% ${end}%`); result.offset = end; return result; }, { stops: [], offset: 0 }).stops.join(", ");
  const recentConsultations = [...data.consultations].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const alerts = [
    overdueAppointments ? { tone: "red", icon: AlertTriangle, label: `${overdueAppointments} ${t("rendez-vous antérieur(s) non terminé(s)")}`, hint: t("À régulariser dans l’agenda"), href: "/agenda" } : null,
    urgentToday ? { tone: "red", icon: AlertTriangle, label: `${urgentToday} ${t("urgence(s) aujourd’hui")}`, hint: t("Rendez-vous urgents encore ouverts"), href: "/agenda" } : null,
    remainingToday ? { tone: "amber", icon: Clock3, label: `${remainingToday} ${t("rendez-vous restant(s) aujourd’hui")}`, hint: t("Rendez-vous du jour non terminés"), href: "/agenda" } : null,
    drafts ? { tone: "amber", icon: AlertTriangle, label: `${drafts} ${t("consultation(s) en brouillon")}`, hint: t("Notes à valider par l’équipe médicale"), href: "/consultations" } : null,
    openOperations.length ? { tone: "violet", icon: Stethoscope, label: `${openOperations.length} ${t("opération(s) planifiée(s)")}`, hint: t("Vérifier les salles et les équipes"), href: "/operations" } : null,
  ].filter(Boolean) as { tone: string; icon: LucideIcon; label: string; hint: string; href: string }[];
  return <>
    <div className="welcome-row">
      <div><p className="eyebrow">{data.organization.name} · {today}</p><h1>{t("Pilotage de l’établissement")}</h1><p className="dashboard-subtitle">{t("Une vue opérationnelle sur les équipes, les flux et la capacité de l’établissement.")}</p></div>
      <Link className="primary-button" href="/admin"><Users size={17} /> {t("Gérer l’équipe")}</Link>
    </div>
    <div className="metric-grid organization-metrics">
      <MetricCard Icon={Users} label={t("Patients actifs")} context={t("Fiches accessibles")} value={activePatients} tone="teal" href="/patients" />
      <MetricCard Icon={CalendarDays} label={t("Rendez-vous · 7 jours")} context={`${todayAppointments.length} ${t("aujourd’hui")}`} value={upcoming.length} tone="blue" href="/agenda" />
      <MetricCard Icon={Stethoscope} label={t("Opérations planifiées")} context={t("Capacité à coordonner")} value={openOperations.length} tone="violet" href="/operations" />
      <MetricCard Icon={ClipboardList} label={t("Brouillons médicaux")} context={t("À valider")} value={drafts} tone="amber" href="/consultations" />
    </div>
    <div className="dashboard-grid organization-dashboard-grid">
      <section className="panel items-review-panel">
        <div className="panel-heading"><h2>{t("Points d’attention")}</h2><AlertTriangle size={17} className="panel-heading-icon" /></div>
        {alerts.length ? <div className="dashboard-alerts">{alerts.map(({ tone, icon: Icon, label, hint, href }) => <Link className={`dashboard-alert ${tone}`} href={href} key={label}><Icon size={17} /><span><strong>{label}</strong><small>{hint}</small></span><ChevronRight size={16} /></Link>)}</div> : <div className="dashboard-success"><CheckCircle2 size={20} /><span><strong>{t("Aucun point critique")}</strong><small>{t("L’activité de l’établissement est à jour.")}</small></span></div>}
      </section>
      <section className="panel today-overview-panel"><div className="panel-heading"><div><h2>{t("Vue d’ensemble du jour")}</h2><small className="panel-caption">{t("Prochains rendez-vous et activité")}</small></div><Link className="quiet-button" href="/agenda">{t("Ouvrir l’agenda")} <ChevronRight size={15} /></Link></div>{todayAppointments.length ? <div className="today-appointments">{todayAppointments.slice(0, 4).map(entry => <Link className="today-appointment-row" href={`/agenda?patient=${entry.patientId}`} key={entry.id}><strong>{entry.startTime}</strong><span><b>{patientName(data.patients, entry.patientId)}</b><small>{recordName(data.doctors, entry.doctorId)} · {entry.reason || t("Rendez-vous")}</small></span><span className={`status-dot ${entry.status === "CONFIRMED" ? "success" : "warning"}`} /></Link>)}</div> : <div className="dashboard-success"><CalendarDays size={20} /><span><strong>{t("Aucun rendez-vous aujourd’hui")}</strong><small>{t("La journée est libre pour le moment.")}</small></span></div>}</section>
    </div>
    <div className="bottom-grid">
      <section className="panel appointment-types-panel"><div className="panel-heading"><div><h2>{t("Répartition des rendez-vous")}</h2><small className="panel-caption">{t("Par type de rendez-vous")}</small></div><select className="dashboard-period-select" value={appointmentPeriod} onChange={event => setAppointmentPeriod(Number(event.target.value) as 7 | 30 | 60)}><option value="7">{t("7 jours")}</option><option value="30">{t("30 jours")}</option><option value="60">{t("2 mois")}</option></select></div>{appointmentTotal ? <div className="appointment-pie-layout"><div className="appointment-pie" style={{ background: `conic-gradient(${pieStops})` }}><div><strong>{appointmentTotal}</strong><small>{t("RDV")}</small></div></div><div className="appointment-pie-legend">{appointmentTypeCounts.map((entry, index) => <Link href={`/agenda?type=${entry.type}`} key={entry.type}><i style={{ background: typeColors[index] }} /><span>{typeLabels[entry.type]}</span><b>{entry.count}</b></Link>)}</div></div> : <EmptyState>{t("Aucun rendez-vous sur la période.")}</EmptyState>}</section>
      <section className="panel"><div className="panel-heading"><h2>{t("Actions de gestion")}</h2></div><div className="quick-actions"><QuickAction Icon={Users} label={t("Ajouter un patient")} href="/patients?nouveau=1" /><QuickAction Icon={UserRound} label={t("Ajouter un professionnel")} href="/admin" /><QuickAction Icon={Activity} label={t("Voir l’activité")} href="/historiqueRdv" /></div></section>
    </div>
  </>;
}

function DoctorDashboard({ data, today, doctorId, doctorName }: { data: ClinicData; today: string; doctorId: string; doctorName: string }) {
  const { t } = useLanguage();
  const ownAppointments = data.appointments.filter(entry => entry.doctorId === doctorId);
  const todayAppointments = ownAppointments.filter(entry => entry.date === today && isAppointmentScheduled(entry.status)).sort(bySchedule);
  const upcoming = ownAppointments.filter(entry => entry.date >= today && isAppointmentScheduled(entry.status)).sort(bySchedule);
  const ownConsultations = data.consultations.filter(entry => entry.doctorId === doctorId);
  const drafts = ownConsultations.filter(entry => entry.status === "DRAFT");
  const ownOperations = data.operations.filter(entry => entry.responsibleDoctorId === doctorId && entry.date >= today && isOperationScheduled(entry.status));
  const patientsSeen = new Set(ownAppointments.map(entry => entry.patientId)).size;
  return <>
    <div className="welcome-row">
      <div><p className="eyebrow">{formatDay(today, { weekday: "long", day: "numeric", month: "long" })}</p><h1>{t("Bonjour")}, {doctorName}</h1><p className="dashboard-subtitle">{t("Votre activité clinique, vos patients et vos priorités du jour.")}</p></div>
      <Link className="primary-button" href="/consultations?nouveau=1"><Plus size={18} /> {t("Nouvelle consultation")}</Link>
    </div>
    <div className="metric-grid doctor-metrics">
      <MetricCard Icon={CalendarDays} label={t("Rendez-vous aujourd’hui")} context={`${upcoming.length} ${t("à venir")}`} value={todayAppointments.length} tone="teal" href={`/agenda?jour=${today}`} />
      <MetricCard Icon={Users} label={t("Patients suivis")} context={t("Dans votre activité")} value={patientsSeen} tone="blue" href="/patients" />
      <MetricCard Icon={ClipboardList} label={t("Notes à finaliser")} context={t("Brouillons médicaux")} value={drafts.length} tone="amber" href="/consultations" />
      <MetricCard Icon={Stethoscope} label={t("Opérations à venir")} context={t("Votre planning opératoire")} value={ownOperations.length} tone="violet" href="/operations" />
    </div>
    <div className="dashboard-grid doctor-dashboard-grid">
      <section className="panel agenda-panel"><div className="panel-heading"><div><h2>{t("Ma journée")}</h2><small className="panel-caption">{t("Les rendez-vous qui nécessitent votre attention")}</small></div><Link className="quiet-button" href={`/agenda?jour=${today}`}>{t("Agenda complet")} <ChevronRight size={16} /></Link></div>{todayAppointments.length ? <div className="appointment-list">{todayAppointments.slice(0, 8).map(entry => <Link className="appointment-row" href={`/agenda?fiche=${entry.id}`} key={entry.id}><span className="time-block"><Clock3 size={14} /><b>{entry.startTime}</b></span><span className="patient-initials">{patientName(data.patients, entry.patientId).split(" ").slice(0, 2).map(part => part[0]).join("")}</span><span className="appointment-info"><strong>{patientName(data.patients, entry.patientId)}</strong><span>{entry.reason || t("Consultation")} · {appointmentStatuses[entry.status].label}</span></span><StatusPill {...appointmentStatuses[entry.status]} /><ChevronRight size={17} className="card-chevron" /></Link>)}</div> : <EmptyState>{t("Aucun rendez-vous planifié aujourd’hui.")}</EmptyState>}</section>
      <section className="panel"><div className="panel-heading"><h2>{t("À traiter")}</h2><AlertTriangle size={17} className="panel-heading-icon" /></div>{drafts.length || ownOperations.length ? <div className="dashboard-alerts">{drafts.length > 0 && <Link className="dashboard-alert amber" href="/consultations"><ClipboardList size={17} /><span><strong>{drafts.length} {t("note(s) à finaliser")}</strong><small>{t("Valider les observations cliniques")}</small></span><ChevronRight size={16} /></Link>}{ownOperations.length > 0 && <Link className="dashboard-alert violet" href="/operations"><Stethoscope size={17} /><span><strong>{ownOperations.length} {t("opération(s) à venir")}</strong><small>{t("Vérifier le planning et les comptes rendus")}</small></span><ChevronRight size={16} /></Link>}</div> : <div className="dashboard-success"><CheckCircle2 size={20} /><span><strong>{t("Tout est à jour")}</strong><small>{t("Aucune action prioritaire détectée.")}</small></span></div>}</section>
    </div>
    <div className="bottom-grid"><section className="panel"><div className="panel-heading"><h2>{t("Prochains rendez-vous")}</h2><Link className="quiet-button" href="/agenda">{t("Voir l’agenda")} <ChevronRight size={16} /></Link></div>{upcoming.length ? <ul className="management-list">{upcoming.slice(0, 5).map(entry => <li key={entry.id}><span className="list-icon teal"><CalendarDays size={15} /></span><span><strong>{patientName(data.patients, entry.patientId)}</strong><small>{formatDay(entry.date, { day: "numeric", month: "short" })} · {entry.startTime} · {entry.reason || t("Rendez-vous")}</small></span></li>)}</ul> : <EmptyState>{t("Aucun rendez-vous à venir.")}</EmptyState>}</section><section className="panel"><div className="panel-heading"><h2>{t("Accès cliniques")}</h2></div><div className="quick-actions"><QuickAction Icon={ClipboardList} label={t("Mes consultations")} href="/consultations" /><QuickAction Icon={Users} label={t("Mes patients")} href="/patients" /><QuickAction Icon={FileText} label={t("Mes documents")} href="/documents" /></div></section></div>
  </>;
}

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
