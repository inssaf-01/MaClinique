"use client";

import { Archive, ChevronDown, Database, RefreshCw, Server, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useLanguage } from "../i18n";
import styles from "./service-details.module.css";

export type DatabaseHealth = {
  sizeBytes: number | null;
  latencyMs: number | null;
  connections: number | null;
  maxConnections: number | null;
  blocked: number | null;
  cacheHitRate: number | null;
  rollbacks: number | null;
  deadlocks: number | null;
  statsResetAt: string | null;
  largestTables: { name: string; sizeBytes: number }[] | null;
  migrations: { applied: number; pending: number | null; unfinished: number; latestAt: string | null } | null;
};

export type Runtime = {
  startedAt: string;
  uptimeSeconds: number;
  requests: {
    since: string;
    total: number;
    clientErrors: number;
    serverErrors: number;
    interrupted: number;
    averageMs: number | null;
    lastServerErrorAt: string | null;
  };
  archive: {
    status: "pending" | "running" | "succeeded" | "failed";
    startedAt: string | null;
    finishedAt: string | null;
    durationMs: number | null;
    archived: number | null;
  };
};

function Metric({ label, children, tone }: { label: string; children: ReactNode; tone?: string }) {
  return <div><dt>{label}</dt><dd data-tone={tone}>{children}</dd></div>;
}

type Props = { health: DatabaseHealth; runtime: Runtime; onClose: () => void };

export function ServiceDetails({ health, runtime, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const { language } = useLanguage();
  const { requests, archive } = runtime;
  const { migrations, largestTables } = health;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  const text = (fr: string, en: string) => language === "fr" ? fr : en;
  const locale = text("fr-FR", "en-GB");
  const unavailable = text("Indisponible", "Unavailable");
  const digits = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const date = (value: string | null) => value ? dates.format(new Date(value)) : unavailable;
  const number = (value: number | null, suffix = "") => value === null ? unavailable : digits.format(value) + suffix;
  const bytes = (value: number | null) => {
    if (value === null) return unavailable;
    const units = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte", "petabyte"];
    let index = 0;
    while (value >= 1000 && index < units.length - 1) { value /= 1000; index++; }
    return value.toLocaleString(locale, { style: "unit", unit: units[index], maximumFractionDigits: 2 });
  };
  const duration = (seconds: number) => {
    if (seconds >= 86400) return `${number(Math.floor(seconds / 86400))} ${text("j", "d")} ${Math.floor(seconds / 3600) % 24} h`;
    if (seconds >= 3600) return `${Math.floor(seconds / 3600)} h ${Math.floor(seconds / 60) % 60} min`;
    if (seconds >= 60) return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
    return number(seconds, " s");
  };
  const archiveStatus = {
    pending: text("En attente", "Waiting"),
    running: text("En cours", "Running"),
    succeeded: text("Terminé", "Completed"),
    failed: text("Échec", "Failed"),
  };

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={title}
      onClose={event => { if (!event.currentTarget.open) onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
    >
      <header className={styles.header}>
        <h2 id={title}>{text("État des services", "Service status")}</h2>
        <button type="button" aria-label={text("Fermer", "Close")} onClick={() => dialog.current?.close()}><X aria-hidden size={19} /></button>
      </header>
      <div className={styles.grid}>
        <section>
          <h3><Server aria-hidden size={17} />{text("Serveur de l’application", "Application server")}</h3>
          <dl>
            <Metric label={text("En ligne depuis", "Uptime")}><time dateTime={`PT${runtime.uptimeSeconds}S`} title={date(runtime.startedAt)}>{duration(runtime.uptimeSeconds)}</time></Metric>
            <Metric label={text("Requêtes", "Requests")}>{number(requests.total)}</Metric>
            <Metric label={text("Réponse moyenne", "Average response time")}>{number(requests.averageMs, " ms")}</Metric>
            <Metric label={text("Erreurs du serveur", "Server errors")} tone={requests.serverErrors ? "failed" : undefined}>{number(requests.serverErrors)}</Metric>
            {requests.serverErrors > 0 && <Metric label={text("Dernière erreur", "Last server error")}>{date(requests.lastServerErrorAt)}</Metric>}
          </dl>
          <p>{text("Requêtes sur ce serveur depuis le ", "Requests on this server since ")}{date(requests.since)}</p>
        </section>
        <section>
          <h3><Database aria-hidden size={17} />{text("Base de données", "Database")}</h3>
          <dl>
            <Metric label={text("Stockage utilisé", "Storage used")}>{bytes(health.sizeBytes)}</Metric>
            <Metric label={text("Temps de réponse", "Response time")}>{number(health.latencyMs, " ms")}</Metric>
            <Metric label={text("Connexions au serveur", "Server connections")}>{number(health.connections)}</Metric>
            <Metric label={text("Limite de connexions", "Connection limit")}>{number(health.maxConnections)}</Metric>
            <Metric label={text("Connexions bloquées", "Blocked connections")} tone={health.blocked ? "warning" : undefined}>{number(health.blocked)}</Metric>
          </dl>
        </section>
        <section>
          <h3><RefreshCw aria-hidden size={17} />{text("Mises à jour de la base", "Database updates")}</h3>
          {migrations ? <dl>
            <Metric label={text("Appliquées", "Applied")}>{number(migrations.applied)}</Metric>
            <Metric label={text("En attente", "Pending")} tone={migrations.pending ? "warning" : undefined}>{number(migrations.pending)}</Metric>
            <Metric label={text("Non terminées", "Unfinished")} tone={migrations.unfinished ? "warning" : undefined}>{number(migrations.unfinished)}</Metric>
            {migrations.applied > 0 && <Metric label={text("Dernière mise à jour", "Last update")}>{date(migrations.latestAt)}</Metric>}
          </dl> : <p>{text("Historique des mises à jour indisponible.", "Update history unavailable.")}</p>}
        </section>
        <section>
          <h3><Archive aria-hidden size={17} />{text("Archivage automatique", "Automatic archiving")}</h3>
          <dl>
            <Metric label={text("État", "Status")} tone={archive.status}>{archiveStatus[archive.status]}</Metric>
            {archive.startedAt && <Metric label={text("Début", "Started")}>{date(archive.startedAt)}</Metric>}
            {archive.finishedAt && <Metric label={text("Fin", "Finished")}>{date(archive.finishedAt)}</Metric>}
            {archive.durationMs !== null && <Metric label={text("Durée", "Duration")}>{archive.durationMs < 1000 ? number(archive.durationMs, " ms") : duration(Math.floor(archive.durationMs / 1000))}</Metric>}
            {archive.status === "succeeded" && <Metric label={text("Dossiers archivés", "Records archived")}>{number(archive.archived)}</Metric>}
          </dl>
        </section>
      </div>
      <details className={styles.details}>
        <summary>{text("Détails techniques", "Technical details")}<ChevronDown aria-hidden size={17} /></summary>
        <div className={styles.grid}>
          <section>
            <h3>{text("Requêtes sur ce serveur", "Requests on this server")}</h3>
            <dl>
              <Metric label={text("Erreurs client (4xx)", "Client errors (4xx)")}>{number(requests.clientErrors)}</Metric>
              <Metric label={text("Requêtes interrompues", "Interrupted requests")}>{number(requests.interrupted)}</Metric>
            </dl>
            <h3>{text("Statistiques PostgreSQL", "PostgreSQL statistics")}</h3>
            <dl>
              <Metric label={text("Lectures en cache", "Cache hit rate")}>{number(health.cacheHitRate, text(" %", "%"))}</Metric>
              <Metric label={text("Transactions annulées", "Rolled back transactions")}>{number(health.rollbacks)}</Metric>
              <Metric label={text("Interblocages", "Deadlocks")}>{number(health.deadlocks)}</Metric>
            </dl>
            <p>{health.statsResetAt ? text("Cumul depuis le ", "Totals since ") + date(health.statsResetAt) : text("Début du cumul inconnu.", "Start of reporting period unknown.")}</p>
          </section>
          <section>
            <h3>{text("Tables les plus volumineuses", "Largest tables")}</h3>
            {largestTables?.length ? <>
              <dl>{largestTables.map(table => <Metric key={table.name} label={table.name}>{bytes(table.sizeBytes)}</Metric>)}</dl>
              <p>{text("Les tailles incluent les index.", "Sizes include indexes.")}</p>
            </> : <p>{largestTables ? text("Aucune table.", "No tables.") : unavailable}</p>}
          </section>
        </div>
      </details>
    </dialog>
  );
}
