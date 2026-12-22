import type { RequestHandler } from "express";

const MINUTE_MS = 60_000;
const WINDOW_MINUTES = 60;

type Bucket = {
  minute: number;
  total: number;
  clientErrors: number;
  serverErrors: number;
  interrupted: number;
  elapsedMs: number;
  lastServerErrorAt: number | null;
};

export type ArchiveRun = {
  status: "pending" | "running" | "succeeded" | "failed";
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  archived: number | null;
};

// Process-local counters. No request paths, identifiers, payloads or exceptions are retained.
export class RuntimeMonitor {
  private readonly observingSince = Date.now();
  private readonly buckets: Bucket[] = [];
  private archive: ArchiveRun = {
    status: "pending", startedAt: null, finishedAt: null, durationMs: null, archived: null,
  };

  readonly middleware: RequestHandler = (_request, response, next) => {
    const start = performance.now();
    // Node emits close once, after a normal finish or a premature disconnect.
    response.once("close", () => {
      const now = Date.now();
      const minute = Math.floor(now / MINUTE_MS);
      const index = minute % WINDOW_MINUTES;
      if (this.buckets[index]?.minute !== minute) {
        this.buckets[index] = {
          minute, total: 0, clientErrors: 0, serverErrors: 0, interrupted: 0, elapsedMs: 0, lastServerErrorAt: null,
        };
      }
      const bucket = this.buckets[index];
      bucket.total++;
      if (!response.writableFinished) {
        bucket.interrupted++;
        return;
      }
      bucket.elapsedMs += performance.now() - start;
      if (response.statusCode >= 500) {
        bucket.serverErrors++;
        bucket.lastServerErrorAt = now;
      } else if (response.statusCode >= 400) {
        bucket.clientErrors++;
      }
    });
    next();
  };

  async trackArchive(run: () => Promise<{ archived: number }>) {
    if (this.archive.status === "running") return;
    const start = performance.now();
    this.archive = {
      status: "running", startedAt: new Date().toISOString(), finishedAt: null, durationMs: null, archived: null,
    };
    try {
      const result = await run();
      this.archive.status = "succeeded";
      this.archive.archived = result.archived;
    } catch (error) {
      this.archive.status = "failed";
      throw error;
    } finally {
      this.archive.finishedAt = new Date().toISOString();
      this.archive.durationMs = Math.round(performance.now() - start);
    }
  }

  snapshot() {
    const now = Date.now();
    const minute = Math.floor(now / MINUTE_MS);
    const firstMinute = minute - WINDOW_MINUTES + 1;
    const since = Math.max(this.observingSince, firstMinute * MINUTE_MS);
    let total = 0, clientErrors = 0, serverErrors = 0, interrupted = 0, elapsedMs = 0;
    let lastServerErrorAt: number | null = null;
    for (const bucket of this.buckets) {
      if (!bucket || bucket.minute < firstMinute || bucket.minute > minute) continue;
      total += bucket.total;
      clientErrors += bucket.clientErrors;
      serverErrors += bucket.serverErrors;
      interrupted += bucket.interrupted;
      elapsedMs += bucket.elapsedMs;
      if (bucket.lastServerErrorAt !== null && (lastServerErrorAt === null || bucket.lastServerErrorAt > lastServerErrorAt)) {
        lastServerErrorAt = bucket.lastServerErrorAt;
      }
    }
    const completed = total - interrupted;
    return {
      startedAt: new Date(performance.timeOrigin).toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      requests: {
        since: new Date(since).toISOString(),
        total, clientErrors, serverErrors, interrupted,
        averageMs: completed ? Math.round(elapsedMs / completed * 100) / 100 : null,
        lastServerErrorAt: lastServerErrorAt === null ? null : new Date(lastServerErrorAt).toISOString(),
      },
      archive: { ...this.archive },
    };
  }
}

export const runtimeMonitor = new RuntimeMonitor();
