/**
 * Value-free detail for a domain tool error. Builds on domainErrorToken: an allowlisted
 * fixed token is passed as is; a Core opaque-input rejection also keeps its locations
 * ("/case/counterparty_ref INVALID_OPAQUE_ID") when every path segment is a plain
 * snake_case field name, an array index or a "#keyN" placeholder. Paths with any other
 * segment (caller-chosen keys such as "HONG-GILDONG" or "홍길동") or any unknown location
 * code make the whole list drop and only the bare code is returned. Rejected values are
 * never part of the text. A lowercase key ("hong_gildong", "gildong7") still looks like a
 * field name and is passed; that residual matches the opaque-ID limit documented for Core.
 */

import { domainErrorToken, OPAQUE_INPUT_BOUNDARY_VIOLATION } from "./client.js";

export interface DomainErrorLocation {
  path: string;
  reason: string;
}

export interface DomainErrorDetail {
  domain_error_code: string;
  domain_error_locations?: DomainErrorLocation[];
}

const SEGMENT = /^(?:[a-z][a-z0-9_]{0,63}|[0-9]{1,6}|#key[0-9]{1,6})$/;
// Core opaque-input-boundary.v1 location codes (agentlink_processing.opaque_input).
const REASONS: ReadonlySet<string> = new Set([
  "FORBIDDEN_FIELD", "INVALID_OPAQUE_ID", "KEY_NOT_IDENTIFIER", "LONG_DIGIT_RUN_PATTERN", "LONG_NUMBER_VALUE",
  "NON_STRING_KEY", "NUMERIC_FIELD_NOT_DECIMAL", "PAYLOAD_TOO_DEEP", "PAYLOAD_TOO_LARGE", "STRING_TOO_LONG",
  // Core 0.11.4 strict ID fields: a person or counterparty ID shaped like a romanised name or a bare word
  // (Core 0.11.5 also reads a name plus digits, such as GILDONG7, and words in romanised Korean syllables, such as SAMSUNG-01).
  "NAME_SHAPED_ID",
  // Value-pattern codes: they name the kind of value found, never the value itself.
  "RESIDENT_REGISTRATION_NUMBER_PATTERN", "BUSINESS_REGISTRATION_NUMBER_PATTERN", "PHONE_NUMBER_PATTERN",
  "EMAIL_ADDRESS_PATTERN", "CARD_NUMBER_PATTERN",
]);
const MAX_LOCATIONS = 20;

function safeLocation(entry: string): DomainErrorLocation | undefined {
  const space = entry.lastIndexOf(" ");
  if (space <= 0) return undefined;
  const path = entry.slice(0, space);
  const reason = entry.slice(space + 1);
  if (!REASONS.has(reason)) return undefined;
  if (path === "/") return { path, reason };
  if (!path.startsWith("/")) return undefined;
  const segments = path.slice(1).split("/");
  return segments.length <= 32 && segments.every((segment) => SEGMENT.test(segment)) ? { path, reason } : undefined;
}

export function domainErrorDetail(
  allowed: ReadonlySet<string>,
  name: string,
  result: Record<string, unknown>,
): DomainErrorDetail | undefined {
  const code = domainErrorToken(allowed, name, result);
  if (code === undefined) return undefined;
  if (code !== OPAQUE_INPUT_BOUNDARY_VIOLATION) return { domain_error_code: code };
  const [item] = result.content as Array<{ text: string }>;
  const body = item.text.slice(`Error executing tool ${name}: ${OPAQUE_INPUT_BOUNDARY_VIOLATION}: `.length);
  const entries = body.split(", ");
  if (entries.length === 0 || entries.length > MAX_LOCATIONS) return { domain_error_code: code };
  const locations: DomainErrorLocation[] = [];
  for (const entry of entries) {
    const location = safeLocation(entry);
    if (!location) return { domain_error_code: code };
    locations.push(location);
  }
  return { domain_error_code: code, domain_error_locations: locations };
}
