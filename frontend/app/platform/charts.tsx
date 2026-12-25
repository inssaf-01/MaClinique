import { useId, useState, type KeyboardEvent } from "react";
import { Info } from "lucide-react";
import { activity, kinds, sum, useLabels, valueFor, type Metric, type Overview } from "./model";
import { SelectMenu } from "../shared/components";
import s from "./dashboard.module.css";

export const colors = ["#0aa69c", "#5486e8", "#996bdc", "#f4ac48", "#df7289"];

function scale(max: number) {
  const step = Math.pow(10, Math.floor(Math.log10(Math.max(1, max / 4))));
  const tick = step > 1 ? step / 2 : 1;
  return Math.max(1, Math.ceil(max / 4 / tick) * tick);
}

export function Trend({ data, metric, select, onRangeChange }: { data: Overview; metric: Metric; select: (key: Metric) => void; onRangeChange?: (start: string, end: string) => void }) {
  const { text, labels, number, locale, date } = useLabels();
  const [hover, setHover] = useState<number | null>(null);
  const [rangeStart, setRangeStart] = useState(data.start.slice(0, 10));
  const [rangeEnd, setRangeEnd] = useState(data.asOf.slice(0, 10));
  const id = useId();
  const firstCurrentIndex = data.days;
  const lastCurrentIndex = data.history.length - 1;
  const requestedStart = data.history.findIndex(day => day.date === rangeStart);
  const requestedEnd = data.history.findIndex(day => day.date === rangeEnd);
  const startIndex = requestedStart >= firstCurrentIndex ? requestedStart : firstCurrentIndex;
  const endIndex = requestedEnd >= startIndex ? Math.min(requestedEnd, lastCurrentIndex) : lastCurrentIndex;
  const selectedDays = Math.max(1, endIndex - startIndex + 1);
  const now = data.history.slice(startIndex, endIndex + 1);
  const current = now.map(day => valueFor(day, metric));
  const total = sum(now, metric);
  const unit = scale(Math.max(...current));
  const x = (i: number) => current.length < 2 ? 50 : i / (current.length - 1) * 100;
  const y = (n: number) => 100 - 25 * n / unit;
  const line = (points: number[]) => points.map((n, i) => (i ? "L" : "M") + x(i) + "," + y(n)).join(" ");
  const index = Math.min(hover ?? current.length - 1, current.length - 1);
  const spoken = (i: number) => date(now[i].date) + " · " + number(current[i]);
  function navigate(e: KeyboardEvent) {
    const next: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: current.length - 1 };
    if (e.key in next) {
      e.preventDefault();
      setHover(Math.max(0, Math.min(current.length - 1, next[e.key])));
    } else if (e.key === "Escape") setHover(null);
  }
  const metrics: Metric[] = ["activity", "organizations", "users", "patients", ...kinds];
  const hasGaps = metric === "activity" || metric === "appointments" || metric === "operations" || metric === "prescriptions";
  return <section id="platform-trend" className={s.panel} aria-labelledby={id + "title"}>
    <div className={s.panelHeading}>
      <div className={s.trendHeading}><h2 id={id + "title"}>{text("Évolution de l’activité", "Activity trends")}</h2><small>{text("Créations quotidiennes", "Daily additions")}</small></div>
      <SelectMenu className={s.selectMenu} ariaLabel={text("Indicateur du graphique", "Chart metric")} value={metric}
        onChange={value => select(value as Metric)} options={metrics.map(key => ({ value: key, label: labels[key], translateLabel: false,
          disabled: key === "documents" && data.volumes.documents === null }))} />
    </div>
    <div className={s.trendDates}>
      <label><span>{text("Date de début", "Start date")}</span><input type="date" value={rangeStart} min={data.start.slice(0, 10)} max={rangeEnd}
        onChange={event => { setRangeStart(event.target.value); onRangeChange?.(event.target.value, rangeEnd); }} /></label>
      <span className={s.dateSeparator}>→</span>
      <label><span>{text("Date de fin", "End date")}</span><input type="date" value={rangeEnd} min={rangeStart}
        onChange={event => { setRangeEnd(event.target.value); onRangeChange?.(rangeStart, event.target.value); }} /></label>
      <small>{selectedDays} {text(selectedDays > 1 ? "jours sélectionnés" : "jour sélectionné", selectedDays > 1 ? "days selected" : "day selected")}</small>
    </div>
    <div className={s.legend}>
      <span><i /><small className={s.legendLabel}>{text("Période sélectionnée", "Selected period")}</small> {date(now[0].date)} – {date(now[now.length - 1].date)} <b>{number(total)}</b></span>
    </div>
    <div className={s.plot}>
      {[0, 1, 2, 3, 4].map(i => <div key={i} className={s.axis} style={{ bottom: i * 25 + "%" }}>
        <span>{(i * unit).toLocaleString(locale, { notation: "compact" })}</span>
      </div>)}
      <div className={s.canvas} tabIndex={0} role="slider" aria-label={labels[metric] + " · " + text("Créations par jour", "Daily additions")}
          aria-valuemin={1} aria-valuemax={current.length} aria-valuenow={index + 1} aria-valuetext={spoken(index)}
        onKeyDown={navigate} onBlur={() => setHover(null)} onFocus={() => setHover(index)}
        onPointerMove={e => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover(Math.max(0, Math.min(current.length - 1, Math.round((e.clientX - box.left) / box.width * (current.length - 1)))));
        }} onPointerLeave={() => setHover(null)}>
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#09b7a5" stopOpacity=".24" /><stop offset="1" stopColor="#09b7a5" stopOpacity=".02" />
          </linearGradient></defs>
          <path d={line(current) + " L100,100 L0,100 Z"} fill={"url(#" + id + ")"} />
          <path d={line(current)} fill="none" vectorEffect="non-scaling-stroke" stroke="var(--chart)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        {total > 0 ? <b className={s.marker} style={{ top: y(current[index]) + "%", left: x(index) + "%" }} />
          : <span className={s.noActivity}>{text("Aucune création sur la période sélectionnée", "No additions in the selected period")}</span>}
        {hover !== null && <div className={s.crosshair} style={{ left: x(index) + "%" }}>
          <div className={s.tooltip} data-left={x(index) > 55}>
            <span>{date(now[index].date, true)} <b>{number(current[index])}</b></span>
          </div>
        </div>}
      </div>
      <div className={s.ticks}>
        {Array.from({ length: 7 }, (_, i) => <span key={i}>{date(now[Math.round(i * (current.length - 1) / 6)].date)}</span>)}
      </div>
    </div>
    <div className={s.chartNote}><Info size={13} />
      <span>{text("Créations par jour sur la période sélectionnée (UTC).", "Daily additions for the selected period (UTC).")}
        {hasGaps && data.undated > 0 && <b> {metric === "activity"
          ? number(data.undated) + text(" sans date hors graphique.", " undated entries excluded.")
          : text("Historique partiel.", "Partial history.")}</b>}
      </span>
    </div>
  </section>;
}

export function Breakdown({ data }: { data: Overview }) {
  const { text, labels, number, locale } = useLabels();
  const [recent, setRecent] = useState(false);
  const [highlight, setHighlight] = useState<number | null>(null);
  const item = (key: typeof kinds[number]) => recent && data.volumes[key] !== null ? sum(data.history.slice(data.days), key) : data.volumes[key];
  const values = kinds.map(item);
  const total = recent ? sum(data.history.slice(data.days), "activity") : activity(data.volumes);
  const fraction = (i: number) => total ? (values[i] ?? 0) / total : 0;
  const segments = kinds.map((_, i) => {
    const from = kinds.slice(0, i).reduce((amount, _, j) => amount + fraction(j), 0);
    return { from: from * 100, width: fraction(i) * 100 };
  });
  const typeLabels: Record<string, string> = { CONSULTATION: text("Consultations", "Consultations"), OPERATION: text("Opérations", "Procedures"), FOLLOW_UP: text("Suivis", "Follow-ups"), CONTROL: text("Contrôles", "Check-ups"), URGENT: text("Urgences", "Urgent"), REMOTE: text("À distance", "Remote"), OTHER: text("Autres", "Other") };
  const grouped = new Map<string, { doctor: string; organization: string; total: number; recent: number; types: Map<string, number> }>();
  for (const row of data.reservationBreakdown ?? []) {
    const key = row.organizationId + ":" + row.doctorId;
    const item = grouped.get(key) ?? { doctor: row.doctorName || text("Médecin non renseigné", "Unnamed doctor"), organization: row.organizationName, total: 0, recent: 0, types: new Map() };
    item.total += row.total; item.recent += row.recent; item.types.set(row.type, (item.types.get(row.type) ?? 0) + row.total); grouped.set(key, item);
  }
  const rows = [...grouped.values()].sort((a, b) => b.total - a.total).slice(0, 6);
  return <section className={s.panel}>
    <div className={s.panelHeading}>
      <h2>{text("Répartition des données", "Data breakdown")}</h2>
      <SelectMenu className={s.selectMenu} ariaLabel={text("Périmètre des données", "Data scope")} value={recent ? "recent" : "all"}
        onChange={value => setRecent(value === "recent")} options={[{ value: "all", label: text("Total", "All time"), translateLabel: false },
          { value: "recent", label: `${data.days} ${text("jours", "days")}`, translateLabel: false }]} />
    </div>
    <div className={s.breakdown}>
      <div className={s.donut} aria-hidden>
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="50" fill="none" stroke="var(--rule)" strokeWidth="15" />
          {segments.map(({ from, width }, i) => width > 0 && <circle key={i} cx="60" cy="60" r="50" fill="none" stroke={colors[i]}
            opacity={highlight === null || highlight === i ? 1 : .33} strokeWidth={highlight === i ? 18 : 15} pathLength="100"
            transform="rotate(-90 60 60)" strokeDasharray={width + " " + (100 - width)} strokeDashoffset={-from} />)}
        </svg>
        <div><strong>{highlight === null ? number(total) : fraction(highlight).toLocaleString(locale, { style: "percent", maximumFractionDigits: 1 })}</strong>
          <small>{highlight === null ? text("au total", "total") : labels[kinds[highlight]]}</small></div>
      </div>
      <ul>{kinds.map((key, i) => <li key={key} onMouseEnter={() => setHighlight(values[i] === null || !total ? null : i)} onMouseLeave={() => setHighlight(null)}>
        <i style={{ background: colors[i] }} />{labels[key]} <b>{values[i] === null ? "—" : number(values[i])}</b>
      </li>)}</ul>
    </div>
    <p className={s.note}>{data.volumes.documents === null ? text("Suivi des documents indisponible.", "Document tracking unavailable.") : recent ? text("Nouveaux enregistrements sur la période.", "New entries in this period.") : text("Enregistrements conservés, hors archives.", "Stored entries, excluding archives.")}</p>
    <div className={s.distributionHeading}><h3>{text("Répartition des rendez-vous", "Reservation distribution")}</h3><small>{text("Par médecin, établissement et type", "By doctor, organization and type")}</small></div>
    {rows.length ? <div className={s.distributionTable}>{rows.map(row => <div className={s.distributionRow} key={row.organization + row.doctor}>
      <span><b>{row.doctor}</b><small>{row.organization}</small></span><strong>{number(recent ? row.recent : row.total)}</strong>
      <em>{[...row.types.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([type, count]) => `${typeLabels[type] ?? type} ${number(count)}`).join(" · ")}</em>
    </div>)}</div> : <p className={s.note}>{text("Aucun rendez-vous sur la période.", "No reservations in this period.")}</p>}
  </section>;
}
