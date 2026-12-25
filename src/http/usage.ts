/** Per-account limits. Counts only: what was asked is never kept. */

import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { koreanDate, writePrivateJson, type Account } from "./accounts.js";

export const USAGE_SCHEMA = "agentlink-http-usage.v1";
/** Requests of one account that may run at the same time. */
export const MAX_RUNNING = 8;
const WINDOW_MS = 60_000;
const SAVE_AFTER_MS = 1_000;

const usageFile = z.strictObject({
  schema_version: z.literal(USAGE_SCHEMA), date: z.iso.date(), calls: z.record(z.string(), z.number().int().min(0)),
});

export type Refusal = "minute" | "day" | "running";
export type Admission = { refused: Refusal; retryAfterSeconds: number } | { refused?: undefined; done: () => void };

export class Usage {
  private date: string;
  private calls = new Map<string, number>();
  private readonly recent = new Map<string, number[]>();
  private readonly running = new Map<string, number>();
  private saving: NodeJS.Timeout | undefined;

  /** With a file, today's counts survive a restart. A file with a mistake throws instead of starting from zero. */
  constructor(private readonly path: string | undefined, private readonly now: () => number = Date.now) {
    this.date = koreanDate(now());
    if (path && existsSync(path)) {
      const saved = usageFile.parse(JSON.parse(readFileSync(path, "utf8")));
      if (saved.date === this.date) this.calls = new Map(Object.entries(saved.calls));
    }
  }

  /** Every request counts for the minute; only tool calls count for the day. */
  admit({ id, per_minute, per_day }: Account, toolCall: boolean): Admission {
    const now = this.now();
    const date = koreanDate(now);
    if (date !== this.date) { this.date = date; this.calls.clear(); }
    const recent = (this.recent.get(id) ?? []).filter((at) => at > now - WINDOW_MS);
    this.recent.set(id, recent);
    if (recent.length >= per_minute) return { refused: "minute", retryAfterSeconds: Math.max(1, Math.ceil((recent[0] + WINDOW_MS - now) / 1000)) };
    const today = this.calls.get(id) ?? 0;
    if (toolCall && today >= per_day) {
      const midnight = Date.parse(`${date}T00:00:00+09:00`) + 86_400_000;
      return { refused: "day", retryAfterSeconds: Math.ceil((midnight - now) / 1000) };
    }
    const running = this.running.get(id) ?? 0;
    if (running >= MAX_RUNNING) return { refused: "running", retryAfterSeconds: 1 };

    recent.push(now);
    if (toolCall) { this.calls.set(id, today + 1); this.saveSoon(); }
    this.running.set(id, running + 1);
    let open = true;
    return { done: () => {
      if (!open) return;
      open = false;
      const left = (this.running.get(id) ?? 1) - 1;
      if (left > 0) this.running.set(id, left); else this.running.delete(id);
    } };
  }

  private saveSoon(): void {
    if (!this.path || this.saving) return;
    this.saving = setTimeout(() => {
      this.saving = undefined;
      try { this.save(); } catch { console.error("Could not save the usage counts."); }
    }, SAVE_AFTER_MS);
    this.saving.unref();
  }

  save(): void {
    clearTimeout(this.saving);
    this.saving = undefined;
    if (this.path) writePrivateJson(this.path, { schema_version: USAGE_SCHEMA, date: this.date, calls: Object.fromEntries(this.calls) });
  }
}
