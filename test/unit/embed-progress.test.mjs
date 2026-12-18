// Live progress bar of an embed (proposal 0050): the JSON shape the server
// and the native app read, and the helper's arithmetic. `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  EmbedBuilder,
  PROGRESS_MAX_DURATION_MS,
  Progress,
  embedTextLength,
  progressAt,
} from "../../lib/bot/index.js";

const T0 = Date.parse("2026-12-18T20:00:00Z");

test("start sends the shape the server and apps read", () => {
  const bar = Progress.start(219_000, 44_000, T0);
  assert.deepEqual(bar.toJSON(), {
    started_at: "2026-12-18T19:59:16.000Z",
    duration_ms: 219_000,
  });
  assert.equal(PROGRESS_MAX_DURATION_MS, 86_400_000);
});

test("where it stands, before, during, paused and after", () => {
  const bar = Progress.start(200_000, 0, T0);
  assert.equal(bar.at(T0 - 5000).elapsedMs, 0);
  const mid = bar.at(T0 + 44_000);
  assert.equal(mid.elapsedMs, 44_000);
  assert.equal(mid.ratio, 0.22);
  assert.equal(mid.paused, false);
  assert.equal(mid.ended, false);
  const end = bar.at(T0 + 500_000);
  assert.equal(end.elapsedMs, 200_000);
  assert.equal(end.ended, true);

  const paused = bar.pause(T0 + 20_000);
  assert.equal(paused.at(T0 + 999_000).elapsedMs, 20_000);
  assert.equal(paused.at().paused, true);
});

test("pause, resume and seek are one edit each and keep the position", () => {
  let bar = Progress.start(219_000, 0, T0);
  bar = bar.pause(T0 + 30_000);
  assert.equal(bar.toJSON().paused_at, "2026-12-18T20:00:30.000Z");
  // resumed a minute later: still at 0:30
  bar = bar.resume(T0 + 90_000);
  assert.equal(bar.pausedAt, null);
  assert.equal(bar.at(T0 + 90_000).elapsedMs, 30_000);
  assert.equal("paused_at" in bar.toJSON(), false);
  // seek forward and past the end (clamped)
  assert.equal(bar.seek(100_000, T0 + 90_000).at(T0 + 90_000).elapsedMs, 100_000);
  assert.equal(bar.seek(999_999, T0).at(T0).elapsedMs, 219_000);
  // seeking while paused stays paused there
  const pausedSeek = bar.pause(T0 + 100_000).seek(10_000, T0 + 120_000);
  assert.equal(pausedSeek.paused, true);
  assert.equal(pausedSeek.at(T0 + 900_000).elapsedMs, 10_000);
  // pause twice, resume twice: no change
  const p = bar.pause(T0 + 95_000);
  assert.equal(p.pause(T0 + 99_000), p);
  assert.equal(bar.resume(T0), bar);
});

test("received bars are read from ISO or milliseconds", () => {
  const iso = progressAt(
    { started_at: "2026-12-18T20:00:00Z", duration_ms: 219_000, paused_at: null },
    T0 + 44_000,
  );
  assert.equal(iso.elapsedMs, 44_000);
  const fromMs = Progress.from({ started_at: T0, duration_ms: 5000, paused_at: T0 + 3000 });
  assert.equal(fromMs.at(T0 + 99_000).elapsedMs, 3000);
});

test("the server's limits are checked right away", () => {
  assert.throws(() => Progress.start(0), RangeError);
  assert.throws(() => Progress.start(PROGRESS_MAX_DURATION_MS + 1), RangeError);
  assert.throws(() => Progress.start(1.5), RangeError);
  assert.doesNotThrow(() => Progress.start(PROGRESS_MAX_DURATION_MS));
  assert.throws(() => new Progress("yesterday", 1000), RangeError);
  assert.throws(() => new Progress(T0, 1000, T0 - 1), RangeError);
});

test("the embed builder carries it and does not count it as text", () => {
  const embed = new EmbedBuilder().title("Now playing").progress(Progress.start(219_000, 0, T0));
  assert.equal(embed.toJSON().progress.duration_ms, 219_000);
  assert.equal(embedTextLength(embed), "Now playing".length);
  // copied from received JSON, then removed
  const copy = EmbedBuilder.from(embed.toJSON());
  assert.deepEqual(copy.toJSON().progress, embed.toJSON().progress);
  assert.equal("progress" in copy.setProgress(null).toJSON(), false);
});

test("apps read the bar of a received embed, and drop one that is off", async () => {
  const { MessageEmbed } = await import("../../lib/solid/index.js");
  const read = (progress) => MessageEmbed.from(undefined, { type: "Text", title: "x", progress }).progress;
  assert.deepEqual(read({ started_at: "2026-12-18T20:00:00Z", duration_ms: 219_000 }), {
    startedAt: T0,
    durationMs: 219_000,
    pausedAt: null,
  });
  assert.equal(read({ started_at: T0, duration_ms: 5000, paused_at: T0 + 3000 }).pausedAt, T0 + 3000);
  assert.equal(read(undefined), undefined);
  assert.equal(read({ started_at: T0, duration_ms: 0 }), undefined);
  assert.equal(read({ started_at: T0, duration_ms: PROGRESS_MAX_DURATION_MS + 1 }), undefined);
  assert.equal(read({ started_at: "soon", duration_ms: 5000 }), undefined);
  assert.equal(read({ started_at: T0, duration_ms: 5000, paused_at: "x" }), undefined);
  // an old embed has none
  assert.equal(MessageEmbed.from(undefined, { type: "Text", title: "x" }).progress, undefined);
});
