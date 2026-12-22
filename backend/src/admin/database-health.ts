import { readdir } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import type { PrismaService } from "../prisma/prisma.service";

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

async function localMigrationNames() {
  // This module runs from src/admin in development and dist/src/admin after nest build.
  const base = resolve(__dirname, "../..");
  const directory = join(basename(base) === "dist" ? dirname(base) : base, "prisma", "migrations");
  const files = await readdir(directory, { recursive: true });
  const names = files.filter(file => basename(file) === "migration.sql").map(file => dirname(file));
  return names.length ? names : null;
}

async function readMigrations(prisma: PrismaService) {
  const [rows, local] = await Promise.all([
    prisma.$queryRaw<{ name: string; finishedAt: Date | null }[]>`
      SELECT migration_name AS name, finished_at AS "finishedAt"
      FROM "_prisma_migrations"
      WHERE rolled_back_at IS NULL
      ORDER BY finished_at DESC NULLS LAST`,
    localMigrationNames().catch(() => null),
  ]);
  const started = new Set(rows.map(row => row.name));
  return {
    applied: rows.filter(row => row.finishedAt !== null).length,
    pending: local ? local.filter(name => !started.has(name)).length : null,
    unfinished: rows.filter(row => row.finishedAt === null).length,
    latestAt: rows[0]?.finishedAt?.toISOString() ?? null,
  };
}

type Connections = Pick<DatabaseHealth, "connections" | "maxConnections" | "blocked">;
type Counters = Pick<DatabaseHealth, "cacheHitRate" | "rollbacks" | "deadlocks"> & { statsResetAt: Date | null };

export async function readDatabaseHealth(prisma: PrismaService): Promise<DatabaseHealth> {
  // Measure the API-to-DB round trip (including pool wait) separately from catalog queries.
  const start = performance.now();
  const latencyMs = await prisma.$queryRaw`SELECT 1`.then(() => performance.now() - start).catch(() => null);

  // Hosted databases may restrict individual probes. Missing data must never look like zero.
  const [size, sessions, stats, largestTables, migrations] = await Promise.all([
    prisma.$queryRaw<{ bytes: number }[]>`SELECT pg_database_size(current_database())::float8 AS bytes`.catch(() => null),
    prisma.$queryRaw<Connections[]>`
      SELECT CASE WHEN bool_and(backend_type IS NOT NULL)
               THEN (count(*) FILTER (WHERE backend_type = 'client backend'))::int
             END AS connections,
             current_setting('max_connections')::int AS "maxConnections",
             (count(*) FILTER (WHERE datname = current_database()
               AND pid IN (SELECT pid FROM pg_locks WHERE NOT granted)))::int AS blocked
      FROM pg_stat_activity`.catch(() => null),
    prisma.$queryRaw<Counters[]>`
      SELECT 100 * blks_hit::float8 / nullif(blks_hit::float8 + blks_read, 0) AS "cacheHitRate",
             xact_rollback::float8 AS rollbacks, deadlocks::float8 AS deadlocks,
             stats_reset AS "statsResetAt"
      FROM pg_stat_database
      WHERE datname = current_database() AND current_setting('track_counts')::boolean`.catch(() => null),
    prisma.$queryRaw<DatabaseHealth["largestTables"]>`
      SELECT relname::text AS name, pg_total_relation_size(relid)::float8 AS "sizeBytes"
      FROM pg_stat_user_tables
      WHERE schemaname = current_schema()
      ORDER BY "sizeBytes" DESC NULLS LAST, name
      LIMIT 5`.catch(() => null),
    readMigrations(prisma).catch(() => null),
  ]);

  return {
    sizeBytes: size?.[0]?.bytes ?? null,
    latencyMs,
    connections: sessions?.[0]?.connections ?? null,
    maxConnections: sessions?.[0]?.maxConnections ?? null,
    blocked: sessions?.[0]?.blocked ?? null,
    cacheHitRate: stats?.[0]?.cacheHitRate ?? null,
    rollbacks: stats?.[0]?.rollbacks ?? null,
    deadlocks: stats?.[0]?.deadlocks ?? null,
    statsResetAt: stats?.[0]?.statsResetAt?.toISOString() ?? null,
    largestTables,
    migrations,
  };
}
