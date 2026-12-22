import { strict as assert } from "node:assert";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import type { Request, Response } from "express";
import { RuntimeMonitor } from "../src/health/runtime-monitor";

function respond(monitor: RuntimeMonitor, statusCode: number, writableFinished = true) {
  const response = Object.assign(new EventEmitter(), { statusCode, writableFinished });
  monitor.middleware({} as Request, response as Response, () => {
    if (writableFinished) response.emit("finish");
    response.emit("close");
  });
}

test("request metrics distinguish interrupted responses and expire by minute", (context) => {
  const start = Date.UTC(2026, 0, 1);
  let elapsedMinutes = 0;
  context.mock.method(Date, "now", () => start + elapsedMinutes * 60_000);
  const monitor = new RuntimeMonitor();
  assert.equal(monitor.snapshot().requests.averageMs, null);
  respond(monitor, 500, false);
  assert.equal(monitor.snapshot().requests.averageMs, null);
  respond(monitor, 403);
  respond(monitor, 503);
  elapsedMinutes = 59;
  respond(monitor, 204);
  const requests = monitor.snapshot().requests;
  assert.equal(requests.total, 4);
  assert.equal(requests.clientErrors, 1);
  assert.equal(requests.serverErrors, 1);
  assert.equal(requests.interrupted, 1);
  assert.equal(requests.lastServerErrorAt, new Date(start).toISOString());
  assert.ok(requests.averageMs !== null && requests.averageMs >= 0);
  elapsedMinutes = 60;
  assert.equal(monitor.snapshot().requests.total, 1);
  assert.equal(monitor.snapshot().requests.lastServerErrorAt, null);
  respond(monitor, 200);
  assert.equal(monitor.snapshot().requests.total, 2);
});

test("scheduled archive reports progress, a real zero count and failure without leaking exceptions", async () => {
  const monitor = new RuntimeMonitor();
  assert.equal(monitor.snapshot().archive.status, "pending");
  const job = monitor.trackArchive(async () => ({ archived: 0 }));
  const running = monitor.snapshot().archive;
  assert.equal(running.status, "running");
  assert.equal(running.finishedAt, null);
  await job;
  const succeeded = monitor.snapshot().archive;
  assert.equal(succeeded.status, "succeeded");
  assert.equal(succeeded.archived, 0);
  assert.ok(succeeded.startedAt && succeeded.finishedAt && succeeded.durationMs !== null);
  await assert.rejects(monitor.trackArchive(async () => { throw new Error("sensitive details"); }));
  const failed = monitor.snapshot().archive;
  assert.equal(failed.status, "failed");
  assert.equal(failed.archived, null);
  assert.doesNotMatch(JSON.stringify(failed), /sensitive details/);
});
