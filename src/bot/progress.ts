import type { EmbedProgress } from "./types.js";

/** The longest bar the server accepts: one day */
export const PROGRESS_MAX_DURATION_MS = 24 * 60 * 60 * 1000;

/** Where a progress bar stands at one moment */
export interface ProgressAt {
  /** Played so far, `0 … durationMs` */
  elapsedMs: number;
  durationMs: number;
  /** `elapsedMs / durationMs`, `0 … 1` */
  ratio: number;
  paused: boolean;
  /** It reached its end and no longer moves */
  ended: boolean;
}

type Time = Date | number | string;

function ms(what: string, time: Time): number {
  const value = typeof time === "number" ? time : new Date(time).getTime();
  if (!Number.isFinite(value))
    throw new RangeError(`${what} is not a valid time`);
  return Math.round(value);
}

function duration(durationMs: number) {
  if (
    !Number.isInteger(durationMs) ||
    durationMs < 1 ||
    durationMs > PROGRESS_MAX_DURATION_MS
  ) {
    throw new RangeError(
      `durationMs must be a whole number from 1 to ${PROGRESS_MAX_DURATION_MS} (got ${durationMs})`,
    );
  }
  return durationMs;
}

/**
 * A live progress bar for an embed (proposal 0050). Send it once and every
 * Zrzur app moves the bar by itself; there is no need to edit the message
 * every few seconds. Each action returns a new `Progress` to send in one
 * message edit:
 *
 * ```ts
 * let bar = Progress.start(219_000);                 // a 3:39 song, from 0:00
 * await message.edit({ embeds: [embed.progress(bar)] });
 * bar = bar.pause();                                 // pause
 * bar = bar.resume();                                // resume
 * bar = bar.seek(60_000);                            // jump to 1:00
 * ```
 *
 * Stop: edit the embed without a progress bar.
 */
export class Progress {
  /** When the bar was at zero (Unix milliseconds) */
  readonly startedAt: number;
  /** The whole length in milliseconds */
  readonly durationMs: number;
  /** Paused at this moment (Unix milliseconds), or `null` while it moves */
  readonly pausedAt: number | null;

  constructor(
    startedAt: Time,
    durationMs: number,
    pausedAt: Time | null = null,
  ) {
    this.startedAt = ms("startedAt", startedAt);
    this.durationMs = duration(durationMs);
    this.pausedAt = pausedAt === null ? null : ms("pausedAt", pausedAt);
    if (this.pausedAt !== null && this.pausedAt < this.startedAt) {
      throw new RangeError("pausedAt must not be before startedAt");
    }
  }

  /** A bar that starts now at `positionMs` (0 by default) */
  static start(durationMs: number, positionMs = 0, now: Time = Date.now()) {
    const at = ms("now", now);
    return new Progress(at - clamp(positionMs, durationMs), durationMs);
  }

  /** The bar of a received or sent embed (`message.embeds[0].progress`) */
  static from(progress: EmbedProgress | Progress) {
    if (progress instanceof Progress) return progress;
    return new Progress(
      progress.started_at,
      progress.duration_ms,
      progress.paused_at ?? null,
    );
  }

  /** Where the bar stands at `now` */
  at(now: Time = Date.now()): ProgressAt {
    return progressAt(this, now);
  }

  get paused() {
    return this.pausedAt !== null;
  }

  /** Stopped where it is now; a paused bar stays as it is */
  pause(now: Time = Date.now()) {
    if (this.pausedAt !== null) return this;
    const at = Math.max(ms("now", now), this.startedAt);
    return new Progress(this.startedAt, this.durationMs, at);
  }

  /** Moving again from where it was paused; a moving bar stays as it is */
  resume(now: Time = Date.now()) {
    if (this.pausedAt === null) return this;
    const position = this.pausedAt - this.startedAt;
    return new Progress(ms("now", now) - position, this.durationMs);
  }

  /** At `positionMs` now; a paused bar stays paused there */
  seek(positionMs: number, now: Time = Date.now()) {
    const at = ms("now", now);
    const startedAt = at - clamp(positionMs, this.durationMs);
    return new Progress(startedAt, this.durationMs, this.paused ? at : null);
  }

  /** The `progress` object of an embed (times as ISO 8601) */
  toJSON(): EmbedProgress {
    return {
      started_at: new Date(this.startedAt).toISOString(),
      duration_ms: this.durationMs,
      ...(this.pausedAt !== null
        ? { paused_at: new Date(this.pausedAt).toISOString() }
        : {}),
    };
  }
}

function clamp(positionMs: number, durationMs: number) {
  if (!Number.isFinite(positionMs))
    throw new RangeError("positionMs must be a number");
  return Math.min(Math.max(Math.round(positionMs), 0), durationMs);
}

/**
 * Where a bar stands at `now`: `(paused_at ?? now) − started_at`, clamped to
 * `0 … duration_ms`, as every Zrzur app draws it.
 */
export function progressAt(
  progress: EmbedProgress | Progress,
  now: Time = Date.now(),
): ProgressAt {
  const bar = Progress.from(progress);
  const to = bar.pausedAt ?? ms("now", now);
  const elapsed = Math.max(to - bar.startedAt, 0);
  const elapsedMs = Math.min(elapsed, bar.durationMs);
  return {
    elapsedMs,
    durationMs: bar.durationMs,
    ratio: elapsedMs / bar.durationMs,
    paused: bar.pausedAt !== null,
    ended: elapsed >= bar.durationMs,
  };
}
