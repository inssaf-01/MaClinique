import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowUpRight, Building2, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { activity, kinds, useLabels, type Organization, type Overview } from "./model";
import { colors } from "./charts";
import s from "./dashboard.module.css";

export type Scope = "all" | "inactive" | "quiet" | "noAdmin" | "recent";

export function matches(org: Organization, scope: Scope, start: string) {
  switch (scope) {
    case "inactive": return !org.active;
    case "quiet": return org.active && org.createdAt < start && !activity(org.recent) && !org.undated;
    case "noAdmin": return org.active && org.admins === 0;
    case "recent": return org.createdAt >= start;
    default: return true;
  }
}

function OrganizationList({ data, scope, compact }: { data: Overview; scope: Scope; compact?: boolean }) {
  const { text, number, labels, change, date } = useLabels();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [allTime, setAllTime] = useState(false);
  const volume = (org: Organization) => allTime ? org.total : activity(org.recent);
  const [expanded, setExpanded] = useState<string | null>(null);
  const size = compact ? 5 : 8;
  const list = data.organizations.filter(org => matches(org, scope, data.start)
    && org.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => scope === "recent" ? b.createdAt.localeCompare(a.createdAt)
      : volume(b) - volume(a) || b.total - a.total || a.name.localeCompare(b.name));
  const max = list.reduce((highest, org) => Math.max(highest, volume(org)), 0);
  const pages = Math.ceil(list.length / size);
  const start = page * size;
  return <>
    {!compact && <label className={s.search}><Search size={16} />
      <input type="search" placeholder={text("Rechercher un établissement", "Search organizations")} aria-label={text("Rechercher", "Search")}
        value={query} onChange={e => { setPage(0); setQuery(e.target.value); }} />
    </label>}
    {list.length ? <>
      <div className={s.columns}><span>{text("Établissement", "Organization")}</span>
        <span>{allTime ? text("Volume", "Volume") : text("Activité", "Activity")}</span>
        {[true, false].map(total => {
          const label = total ? "Total" : data.days + text(" jours", " days");
          return scope === "recent" ? <span key={label}>{label}</span> :
            <button key={label} aria-pressed={total === allTime} aria-label={text("Classer par ", "Rank by ") + label}
              onClick={() => { setAllTime(total); setPage(0); }}>
              {total === allTime && <ArrowDown size={12} />}{label}
            </button>;
        })}
      </div>
      {list.slice(start, start + size).map(org => {
        const count = activity(org.recent);
        const open = expanded === org.id;
        const values = allTime ? org.volumes : org.recent;
        return <div className={s.org} key={org.id}>
          <button type="button" onClick={() => setExpanded(open ? null : org.id)} aria-expanded={open} className={s.orgRow}>
            <span className={s.orgName}><span className={s.avatar} aria-hidden data-disabled={!org.active}>{org.name.trim().slice(0, 1).toLocaleUpperCase()}</span>
              <span><b title={org.name}>{org.name}</b>
                <small>{!org.active ? text("Inactif", "Inactive") : org.admins === 0 ? text("Sans administrateur", "No administrator")
                  : text("Utilisateurs", "Users") + " · " + number(org.users)}</small></span>
            </span>
            <span className={s.bar} aria-hidden>{kinds.map((key, i) => <i key={key} style={{ background: colors[i], width: (max ? values[key] / max * 100 : 0) + "%" }} />)}</span>
            <span className={s.volume} data-sorted={allTime}><span className={s.srOnly}>Total </span>{number(org.total)}</span>
            <span className={s.volume} data-sorted={!allTime}><span className={s.srOnly}>{text("Sur la période ", "During period ")}</span>{number(count)}</span>
            <ChevronRight size={15} className={s.arrow} />
          </button>
          {open && <div className={s.orgDetails}>
            <div>{text("Créé le ", "Created ")}{date(org.createdAt, true)} · {text("Administrateurs", "Administrators")} {number(org.admins)}</div>
            <div>{text("Créations sur la période", "Entries this period")} {number(count)} · {text("Période précédente", "Previous period")} {number(org.previous)} · <b>{change(count, org.previous)}</b></div>
            <b>{allTime ? text("Répartition du total", "All-time breakdown") : text("Répartition sur la période", "Period breakdown")}</b>
            <ul>{kinds.map((key, i) => <li key={key}><i style={{ background: colors[i] }} />{labels[key]} <b>{data.volumes[key] === null ? "—" : number(values[key])}</b></li>)}</ul>
            {org.undated > 0 && <div>{text("Sans date de création", "Undated entries")} · {number(org.undated)}</div>}
            {org.latest && <div>{text("Dernière création datée", "Latest dated entry")} · {date(org.latest, true)}</div>}
            <div className={s.orgLinks}>
              <Link href={"/admin?section=users&organizationId=" + org.id}>{text("Gérer les accès", "Manage access")} <ArrowUpRight size={14} /></Link>
              <Link href={"/admin?section=organizations&search=" + encodeURIComponent(org.name)}>{text("Gérer l’établissement", "Manage organization")} <ArrowUpRight size={14} /></Link>
            </div>
          </div>}
        </div>;
      })}
    </> : <p className={s.empty}>{text("Aucun établissement à afficher.", "No organizations to display.")}</p>}
    {!compact && pages > 1 && <div className={s.pagination}>
      <button disabled={page === 0} onClick={() => setPage(page - 1)} aria-label={text("Précédent", "Previous")}><ChevronLeft size={17} /></button>
      {page + 1} / {pages}
      <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} aria-label={text("Suivant", "Next")}><ChevronRight size={17} /></button>
    </div>}
  </>;
}

export function OrganizationRanking({ data, view }: { data: Overview; view: (scope: Scope) => void }) {
  const { text } = useLabels();
  return <section className={s.panel}>
    <div className={s.panelHeading}>
      <h2>{text("Activité par établissement", "Activity by organization")}</h2>
      <button type="button" className={s.viewAll} onClick={() => view("all")}>{text("Tout voir", "View all")} <ChevronRight size={14} /></button>
    </div>
    <OrganizationList data={data} scope="all" compact />
    <p className={s.note}>{text("Comparez les volumes totaux ou les créations sur la période.", "Compare total volumes or new entries in the period.")}</p>
  </section>;
}

export function OrganizationsDialog({ data, scope, close }: { data: Overview; scope: Scope; close: () => void }) {
  const { text } = useLabels();
  const [filter, setFilter] = useState(scope);
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const modal = ref.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  const filters = {
    all: text("Tous", "All"), recent: text("Nouveaux", "New"), noAdmin: text("Sans administrateur", "No administrator"),
    quiet: text("Sans activité", "No activity"), inactive: text("Inactifs", "Inactive"),
  };
  return <dialog className={s.modal} ref={ref} aria-labelledby={heading}
    onClose={e => { if (!e.currentTarget.open) close(); }} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
    <div className={s.modalBody}>
      <div className={s.panelHeading}><h2 id={heading}><Building2 size={18} />{text("Établissements", "Organizations")} · {data.days} {text("jours", "days")}</h2>
        <button className={s.iconButton} aria-label={text("Fermer", "Close")} onClick={() => ref.current?.close()}><X size={18} /></button>
      </div>
      <div className={s.filters}>{(Object.keys(filters) as Scope[]).map(key => <button key={key} onClick={() => setFilter(key)} aria-pressed={filter === key}>
        {filters[key]} <b>{data.organizations.filter(org => matches(org, key, data.start)).length}</b>
      </button>)}</div>
      {filter === "quiet" && <p className={s.note}>{text("Établissements actifs avant la période, sans création sur celle-ci. Les historiques incomplets sont exclus.", "Active organizations created before the period with no new entries. Incomplete histories are excluded.")}</p>}
      <OrganizationList key={filter} data={data} scope={filter} />
    </div>
  </dialog>;
}
