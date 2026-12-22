/**
 * Value-free detail for a domain tool error. Builds on domainErrorToken: an allowlisted
 * fixed token is passed as is. When the token is followed by locations, as in a Core
 * opaque-input rejection ("OPAQUE_INPUT_BOUNDARY_VIOLATION: /case/counterparty_ref INVALID_OPAQUE_ID")
 * or a funds-pfv deal tool error ("pf_deal_invalid: /deal/parties/0/party_id NAME_SHAPED_ID",
 * "pf_deal_invalid: /deal/#key extra_forbidden"), the locations are kept only when every path
 * segment is a plain snake_case field name, an array index or a "#key"/"#keyN" placeholder and
 * every reason is a Core location code or a pydantic error type on the list below. Paths with any
 * other segment (caller-chosen keys such as "HONG-GILDONG" or "홍길동"), any unknown reason or
 * free text make the whole list drop and only the bare code is returned. Rejected values are
 * never part of the text. A lowercase key ("hong_gildong", "gildong7") still looks like a field
 * name and is passed; that residual matches the opaque-ID limit documented for Core (funds-pfv
 * deal tools already turn such keys into "#key").
 */

import { domainErrorToken } from "./client.js";

export interface DomainErrorLocation {
  path: string;
  reason: string;
}

export interface DomainErrorDetail {
  domain_error_code: string;
  domain_error_locations?: DomainErrorLocation[];
}

const SEGMENT = /^(?:[a-z][a-z0-9_]{0,63}|[0-9]{1,6}|#key(?:[0-9]{1,6})?)$/;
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
  // pydantic error types (funds-pfv 9c707db deal tools, Core violation_locations). They name the kind of
  // problem only; the domain builds them with include_input=False, so no value travels with them.
  "missing", "extra_forbidden", "value_error", "assertion_error",
  "int_type", "int_parsing", "int_from_float", "float_type", "float_parsing", "decimal_type", "decimal_parsing",
  "string_type", "string_too_short", "string_too_long", "string_pattern_mismatch", "bool_type", "bool_parsing",
  "enum", "literal_error", "greater_than", "greater_than_equal", "less_than", "less_than_equal", "multiple_of",
  "too_short", "too_long", "list_type", "tuple_type", "set_type", "dict_type", "model_type", "model_attributes_type",
  "date_type", "date_parsing", "date_from_datetime_parsing", "date_from_datetime_inexact", "datetime_type", "datetime_parsing",
  "union_tag_invalid", "union_tag_not_found", "none_required",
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
  const [item] = result.content as Array<{ text: string }>;
  const head = `Error executing tool ${name}: ${code}: `;
  if (!item.text.startsWith(head)) return { domain_error_code: code };
  const entries = item.text.slice(head.length).split(", ");
  if (entries.length === 0 || entries.length > MAX_LOCATIONS) return { domain_error_code: code };
  const locations: DomainErrorLocation[] = [];
  for (const entry of entries) {
    const location = safeLocation(entry);
    if (!location) return { domain_error_code: code };
    locations.push(location);
  }
  return { domain_error_code: code, domain_error_locations: locations };
}
