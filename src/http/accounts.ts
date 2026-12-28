/**
 * Accounts of the network server: a small JSON file that holds a digest of each access key, never the key.
 *
 * The file is read again when it changes, so a key can be turned off without a restart. A file that cannot be read or
 * has a mistake lets nobody in; it never falls back to the previous list.
 */

import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { z } from "zod";
import type { Toolset } from "../domains/toolset.js";

export const ACCOUNTS_SCHEMA = "agentlink-http-accounts.v1";
export const DEFAULT_PER_MINUTE = 60;
export const DEFAULT_PER_DAY = 300;

/** Written to the log, so it must not be a name, an address or a number of a person. */
export const ACCOUNT_ID = /^[a-z][a-z0-9-]{2,31}$/;

const account = z.strictObject({
  id: z.string().regex(ACCOUNT_ID),
  key_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  per_minute: z.number().int().min(1).max(6_000).default(DEFAULT_PER_MINUTE),
  per_day: z.number().int().min(1).max(1_000_000).default(DEFAULT_PER_DAY),
  /** "all" also offers the worksheet and calculation tools. */
  toolset: z.enum(["guide", "all"]).default("guide"),
  /** Last day (Korean date) the key works. */
  expires_on: z.iso.date().optional(),
  disabled: z.boolean().default(false),
});
const accountsFile = z.strictObject({ schema_version: z.literal(ACCOUNTS_SCHEMA), accounts: z.array(account) })
  .refine(({ accounts }) => new Set(accounts.map(({ id }) => id)).size === accounts.length)
  .refine(({ accounts }) => new Set(accounts.map(({ key_sha256 }) => key_sha256)).size === accounts.length);

export type Account = Omit<z.infer<typeof account>, "toolset"> & { toolset: Toolset };

export const keyDigest = (key: string): string => createHash("sha256").update(key, "utf8").digest("hex");
/** 256 random bits, so the digest needs no salt and guessing is not a practical attack. */
export const newKey = (): string => `agl_${randomBytes(32).toString("base64url")}`;
/** YYYY-MM-DD in Korea, where the daily limit starts over at midnight. */
export const koreanDate = (now: number): string => new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);

export function readAccounts(path: string): Account[] {
  return accountsFile.parse(JSON.parse(readFileSync(path, "utf8"))).accounts;
}

/** Replaces the file in one step; readable by its owner only. */
export function writePrivateJson(path: string, value: unknown): void {
  const next = `${path}.${process.pid}.tmp`;
  writeFileSync(next, `${JSON.stringify(value, null, 1)}\n`, { mode: 0o600 });
  chmodSync(next, 0o600);
  renameSync(next, path);
}

export function writeAccounts(path: string, accounts: readonly Account[]): void {
  writePrivateJson(path, accountsFile.parse({ schema_version: ACCOUNTS_SCHEMA, accounts }));
}

export const accountsIn = (path: string): Account[] => (existsSync(path) ? readAccounts(path) : []);

export class AccountBook {
  private seen = "";
  private byDigest = new Map<string, Account>();

  /** Throws when the file is missing or wrong, so that the server does not start without a usable list. */
  constructor(private readonly path: string) { this.load(this.stamp()); }

  private stamp(): string {
    const { mtimeMs, size, ino } = statSync(this.path);
    return `${ino}:${size}:${mtimeMs}`;
  }

  private load(stamp: string): void {
    this.byDigest = new Map();
    this.seen = stamp;
    this.byDigest = new Map(readAccounts(this.path).map((entry) => [entry.key_sha256, entry]));
  }

  find(key: string, now: number): Account | undefined {
    try {
      const stamp = this.stamp();
      if (stamp !== this.seen) this.load(stamp);
    } catch {
      this.byDigest = new Map();
      // The same file may come back: read it again then.
      this.seen = "";
    }
    const found = this.byDigest.get(keyDigest(key));
    if (!found || found.disabled || (found.expires_on !== undefined && koreanDate(now) > found.expires_on)) return undefined;
    return found;
  }
}
