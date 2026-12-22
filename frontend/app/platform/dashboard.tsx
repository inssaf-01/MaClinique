"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight, Building2, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, CircleAlert,
  Clock3, Files, Info, MailWarning, RefreshCw, ShieldAlert, UserRound, Users, UserRoundX, type LucideIcon,
} from "lucide-react";
import { authenticatedFetch } from "../auth-client";
import { SelectMenu } from "../shared/components";
import { activity, sum, useLabels, type Metric, type Overview } from "./model";
import { matches, OrganizationRanking, OrganizationsDialog, type Scope } from "./organizations";
import { ServiceDetails } from "./service-details";
import { Breakdown, Trend } from "./charts";
import s from "./dashboard.module.css";

const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

function status({ health, runtime }: Overview) {
  if (runtime.archive.status === "failed" || runtime.requests.serverErrors || runtime.requests.interrupted ||
    health.blocked || health.migrations?.unfinished || health.migrations?.pending ||
    (health.maxConnections && health.connections !== null && health.connections >= health.maxConnections)) return "warning";
  if (health.latencyMs === null || health.migrations?.pending == null || health.sizeBytes === null ||
    health.blocked === null || health.maxConnections === null || health.connections === null || runtime.archive.status === "pending") return "unknown";
  return "ok";
}

type Review = { icon: LucideIcon; label: string; hint: string; count?: number; open?: () => void; link?: string; urgent?: boolean };

function FollowUp({ data, open, details }: { data: Overview; open: (scope: Scope) => void; details: () => void }) {
  const { text, number } = useLabels();
  const checks: Review[] = [];
  if (status(data) !== "ok") checks.push({
    icon: CircleAlert, label: status(data) === "warning" ? text("Service à vérifier", "Service needs review") : text("État des services incomplet", "Incomplete service status"),
    hint: text("Consulter le dernier contrôle", "View the latest check"), open: details, urgent: true,
  });
  if (data.failedEmails) checks.push({
    icon: MailWarning, label: text("Échecs d’envoi", "Failed emails"), hint: text("Réinitialisation du mot de passe sur la période", "Password resets in this period"),
    count: data.failedEmails, urgent: true,
  });
  const count = (scope: Scope) => data.organizations.filter(org => matches(org, scope, data.start)).length;
  checks.push(
    { icon: ShieldAlert, label: text("Sans administrateur", "No administrator"), hint: text("Établissements actifs", "Active organizations"),
      count: count("noAdmin"), open: () => open("noAdmin"), urgent: true },
    { icon: UserRoundX, label: text("Comptes sans accès", "Accounts without access"), hint: text("Aucun rattachement actif", "No enabled membership"),
      count: data.accounts.inactive, link: "/admin?section=users&access=inactive" },
    { icon: Clock3, label: text("Sans activité", "No activity"), hint: text("Établissements sans création sur la période", "Organizations with no new entries"),
      count: count("quiet"), open: () => open("quiet") },
    { icon: Building2, label: text("Établissements inactifs", "Inactive organizations"), hint: text("Accès désactivé", "Access disabled"),
      count: count("inactive"), open: () => open("inactive") },
  );
  checks.sort((a, b) => Number(b.count !== 0) - Number(a.count !== 0));
  const issues = checks.filter(check => check.count !== 0).length;
  const compact = data.organizations.length < 4 && !issues;
  return <section className={s.panel} id="platform-review" data-alert={issues > 0}>
    <div className={s.panelHeading}>
      <h2>{text("Points d’attention", "Items to review")}</h2>
      {issues ? <span className={s.count}>{issues}</span> : <CheckCircle2 className={s.success} size={19} />}
    </div>
    <div className={s.checks} data-compact={compact}>
      {checks.map(({ icon: Icon, label, hint, count, open, link, urgent }) => {
        const content = <><Icon size={17} /><span><b>{label}</b><small>{hint}</small></span>
          {count !== undefined && <strong>{number(count)}</strong>}{link ? <ArrowUpRight size={15} /> : open ? <ChevronRight size={15} /> : null}</>;
        const state = count === 0 ? "ok" : urgent ? "urgent" : "review";
        if (link) return <Link key={label} href={link} data-state={state}>{content}</Link>;
        return open ? <button key={label} data-state={state} onClick={open}>{content}</button>
          : <div key={label} data-state={state}>{content}</div>;
      })}
    </div>
  </section>;
}

function Summary({ data, open, select }: { data: Overview; open: (scope: Scope) => void; select: (key: Metric) => void }) {
  const { text, number, labels, change } = useLabels();
  const { organizations, accounts } = data;
  const active = organizations.filter(org => org.active).length;
  const inactive = organizations.length - active;
  const recent = data.history.slice(data.days);
  const before = data.history.slice(0, data.days);
  const comparison = (key: Metric) => {
    const previous = sum(before, key);
    return previous ? change(sum(recent, key), previous) + text(" vs période précédente", " vs previous period")
      : text("Période précédente", "Previous period") + " · " + number(previous);
  };
  const cards = [
    { key: "organizations", label: labels.organizations, icon: Building2, total: organizations.length,
      sub: number(active) + text(active === 1 ? " actif · " : " actifs · ", " active · ") + number(inactive) + text(inactive === 1 ? " inactif" : " inactifs", " inactive"), run: () => open("all") },
    { key: "users", label: labels.users, icon: Users, total: accounts.total,
      sub: number(accounts.doctors) + text(accounts.doctors === 1 ? " médecin · " : " médecins · ", accounts.doctors === 1 ? " doctor · " : " doctors · ") + number(accounts.admins) + text(accounts.admins === 1 ? " administrateur" : " administrateurs", accounts.admins === 1 ? " admin" : " admins"), run: () => select("users") },
    { key: "patients", label: labels.patients, icon: UserRound, total: data.patients, sub: comparison("patients"), run: () => select("patients") },
    { key: "activity", label: text("Enregistrements", "Data entries"), icon: Files, total: activity(data.volumes), sub: comparison("activity"), run: () => select("activity") },
  ] as const;
  return <div className={s.summary}>{cards.map(({ key, label, icon: Icon, total, sub, run }) => {
    const added = sum(recent, key);
    return <button key={key} type="button" className={s.kpi} data-kind={key} onClick={run}>
      <span><i><Icon size={17} /></i>{label}<ChevronRight size={15} /></span>
      <span><strong>{number(total)}</strong><em title={text("Créations sur la période", "New in the period")}>
        +{number(added)} {text("en ", "in ")}{data.days}{text(" j", "d")}
      </em></span>
      <small>{sub}</small>
    </button>;
  })}</div>;
}

export function PlatformDashboard() {
  const { text, locale, number, date } = useLabels();
  const [data, setData] = useState<Overview | null>(null);
  const [days, setDays] = useState(30);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [metric, setMetric] = useState<Metric>("activity");
  const [scope, setScope] = useState<Scope | null>(null);
  const [details, setDetails] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setPending(true);
    setFailed(false);
    const timeout = window.setTimeout(() => {
      controller.abort();
      setPending(false);
      setFailed(true);
    }, 35_000);
    const query = new URLSearchParams({ days: String(days) });
    if (range) { query.set("start", range.start); query.set("end", range.end); }
    void authenticatedFetch(api, "/admin/platform-overview?" + query.toString(), { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const result: Overview = await response.json();
        if (!result.days || result.history?.length !== result.days * 2 || !result.health || !result.runtime) throw new Error();
        if (!controller.signal.aborted) setData(result);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { window.clearTimeout(timeout); if (!controller.signal.aborted) setPending(false); });
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [days, range, refresh]);
  const current = data;
  const state = !current || failed ? "unknown" : status(current);
  const title = text("Vue d’ensemble", "Platform overview");
  useEffect(() => {
    const previous = document.title;
    document.title = "MaClinique · " + title;
    return () => { document.title = previous; };
  }, [title]);

  return <div className={s.home} aria-busy={pending}>
    <header className={s.heading}>
      <div>
        <h1>{title}</h1>
        {current && <button className={s.health} data-state={state} onClick={() => setDetails(true)} aria-haspopup="dialog">
          <i />{failed ? text("État indisponible", "Status unavailable") : state === "ok" ? text("Services opérationnels", "Services operational") :
            state === "warning" ? text("Services à vérifier", "Review services") : text("État partiel", "Partial status")}<ChevronRight size={13} />
        </button>}
      </div>
      <div className={s.controls}>
        <span aria-live="polite">{pending ? text("Actualisation…", "Updating…") : current ?
          text("Mis à jour à ", "Updated at ") + new Date(current.asOf).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }) : null}</span>
        <label className={s.select}>
          <CalendarDays size={16} />
          <SelectMenu className={s.selectMenu} ariaLabel={text("Période", "Period")} value={String(days)}
            onChange={value => { setRange(null); setDays(Number(value)); }} options={[7, 30, 90].map(n => ({ value: String(n),
              label: text(n + " derniers jours", "Last " + n + " days"), translateLabel: false }))} />
        </label>
        <button className={s.iconButton} onClick={() => setRefresh(n => n + 1)} disabled={pending}
          title={text("Actualiser", "Refresh")} aria-label={text("Actualiser", "Refresh")}><RefreshCw size={16} /></button>
      </div>
    </header>
    {failed && <div className={s.failure} role="alert">
      <CircleAlert size={18} />
      {current ? text("Actualisation impossible. Les dernières données reçues restent affichées.", "Refresh failed. Showing the last available data.")
        : text("Impossible de charger la vue d’ensemble.", "Unable to load the overview.")}
      <button onClick={() => setRefresh(n => n + 1)}>{text("Réessayer", "Retry")}</button>
    </div>}
    {!current && pending && <div className={s.loading} aria-hidden><div /><div /><div /><div /></div>}
    {current && <>
      <Summary data={current} open={setScope} select={key => {
        setMetric(key);
        document.getElementById("platform-trend")?.scrollIntoView({ block: "nearest" });
      }} />
      <div className={s.grid}>
        <Trend key={current.start + current.asOf} data={current} metric={metric} select={setMetric}
          onRangeChange={(start, end) => setRange({ start, end })} />
        <Breakdown data={current} />
        <OrganizationRanking data={current} view={setScope} />
        <FollowUp data={current} open={setScope} details={() => setDetails(true)} />
      </div>
      <details className={s.notes}>
        <summary><Info size={15} />{text("Périmètre et méthode de calcul", "Scope and definitions")}<ChevronDown size={14} /></summary>
        <p>{text("Les ajouts (+) couvrent la période du ", "Additions (+) cover ")}{date(current.start, true)} – {date(current.asOf, true)}.
          {" "}{text("Les pourcentages comparent les créations avec la période précédente. Les totaux incluent les établissements inactifs et les enregistrements sans date. Les tendances utilisent uniquement les dates de création connues.", "Percentages compare additions with the previous period. Totals include inactive organizations and undated entries. Trends use known creation dates only.")}</p>
        <p>{text("Chaque compte et chaque patient sont comptés une fois. Un utilisateur peut cumuler des rôles, y compris des rattachements archivés. Administrateurs de plateforme", "Accounts and patients are counted once each. Users can hold multiple roles, including archived memberships. Platform administrators")} · {number(current.accounts.platformAdmins)}.</p>
        <p>{text("L’activité regroupe les créations de rendez-vous, consultations, opérations, ordonnances et références de documents, hors archives. Les documents sont suivis depuis l’activation de leur enregistrement.", "Activity includes newly created appointments, consultations, procedures, prescriptions and document references, excluding archives. Document tracking starts when reference storage is enabled.")}</p>
      </details>

      {scope && <OrganizationsDialog data={current} scope={scope} close={() => setScope(null)} />}
      {details && <ServiceDetails health={current.health} runtime={current.runtime} onClose={() => setDetails(false)} />}
    </>}
  </div>;
}
