/**
 * Value-free detail for a domain tool error. Builds on domainErrorToken: an allowlisted fixed token
 * is passed as is. When the token is followed by locations, as in a Core opaque-input rejection
 * ("OPAQUE_INPUT_BOUNDARY_VIOLATION: /case/counterparty_ref INVALID_OPAQUE_ID") or a funds-pfv deal
 * tool error ("pf_deal_invalid: /deal/parties/0/party_id NAME_SHAPED_ID"), each location is rebuilt
 * from a closed vocabulary before it leaves this server:
 * - a path segment passes only when it is on the input field list for that domain (location-fields.ts,
 *   names already public in this repository's tool descriptions, docs and tests) or is one of the
 *   tool's top-level arguments; any other name segment, whatever its shape ("kim_cheolsu",
 *   "p9001011234567", "HONG-GILDONG", "홍길동"), becomes "#key";
 * - an array index of 1-3 digits passes; a longer index without a leading zero becomes "#n" (the
 *   position is hidden, the location stays); a leading zero or a "#keyN" placeholder of more than
 *   2 digits drops the list;
 * - two numbered segments may not follow each other and one path carries at most 4 digits, so a
 *   number cannot be split across segments ("/010/1234/5678", "/#key900101/#key123456" drop the list);
 * - the reason must be a Core location code or a listed pydantic error type;
 * - 8 segments per location; only the first 10 locations (and at most 600 characters) are returned,
 *   with domain_error_locations_truncated: true when the domain sent more.
 * A location among those returned that breaks the format or the digit rules drops the whole list and
 * only the bare code is returned. Rejected values never travel: the domain sends paths and reason codes
 * only, and a name that is not a known field is replaced rather than passed.
 */

import { domainErrorToken } from "./client.js";

export interface DomainErrorLocation {
  path: string;
  reason: string;
}

export interface DomainErrorDetail {
  domain_error_code: string;
  domain_error_locations?: DomainErrorLocation[];
  /** Fixed marker: the domain sent more locations than are returned. */
  domain_error_locations_truncated?: true;
}

const INDEX = /^(?:0|[1-9][0-9]{0,2})$/;
const LONG_INDEX = /^[1-9][0-9]{3,}$/;
const HIDDEN_INDEX = "#n";
const KEY_PLACEHOLDER = /^#key(?:0|[1-9][0-9]?)?$/;
const MAX_SEGMENTS = 8;
const MAX_DIGITS_PER_PATH = 4;
const MAX_TOTAL_CHARS = 600;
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
const MAX_LOCATIONS = 10;

function safeLocation(entry: string, fields: ReadonlySet<string>): DomainErrorLocation | undefined {
  const space = entry.lastIndexOf(" ");
  if (space <= 0) return undefined;
  const raw = entry.slice(0, space);
  const reason = entry.slice(space + 1);
  if (!REASONS.has(reason)) return undefined;
  if (raw === "/") return { path: raw, reason };
  if (!raw.startsWith("/")) return undefined;
  const segments = raw.slice(1).split("/");
  if (segments.length > MAX_SEGMENTS) return undefined;
  const out: string[] = [];
  let digits = 0;
  let previousNumbered = false;
  for (const segment of segments) {
    if (segment === "") return undefined;
    // A bare number or "#key" plus digits outside the index rules (leading zero, too long) is not a location.
    if (/^[0-9]+$/.test(segment) && !INDEX.test(segment)) {
      // An index of 1000 or more keeps the location with the position hidden; a leading zero is not an index.
      if (!LONG_INDEX.test(segment) || previousNumbered) return undefined;
      out.push(HIDDEN_INDEX);
      previousNumbered = true;
      continue;
    }
    if (segment === HIDDEN_INDEX) return undefined;
    if (segment.startsWith("#key") && !KEY_PLACEHOLDER.test(segment)) return undefined;
    const numbered = INDEX.test(segment) || (KEY_PLACEHOLDER.test(segment) && segment !== "#key");
    if (/[0-9]/.test(segment) && !numbered && !fields.has(segment)) {
      // An unknown segment with digits is replaced; it cannot add digits to the path.
      out.push("#key");
      previousNumbered = false;
      continue;
    }
    if (numbered) {
      if (previousNumbered) return undefined;
      digits += segment.replace(/[^0-9]/g, "").length;
      if (digits > MAX_DIGITS_PER_PATH) return undefined;
      out.push(segment);
    } else if (segment === "#key" || fields.has(segment)) {
      out.push(segment);
    } else {
      out.push("#key");
    }
    previousNumbered = numbered;
  }
  return { path: `/${out.join("/")}`, reason };
}

export function domainErrorDetail(
  allowed: ReadonlySet<string>,
  name: string,
  result: Record<string, unknown>,
  fields: ReadonlySet<string> = new Set(),
): DomainErrorDetail | undefined {
  const code = domainErrorToken(allowed, name, result);
  if (code === undefined) return undefined;
  const [item] = result.content as Array<{ text: string }>;
  const head = `Error executing tool ${name}: ${code}: `;
  if (!item.text.startsWith(head)) return { domain_error_code: code };
  const entries = item.text.slice(head.length).split(", ");
  const locations: DomainErrorLocation[] = [];
  let truncated = entries.length > MAX_LOCATIONS;
  let chars = 0;
  for (const entry of entries.slice(0, MAX_LOCATIONS)) {
    const location = safeLocation(entry, fields);
    if (!location) return { domain_error_code: code };
    chars += location.path.length + location.reason.length;
    if (chars > MAX_TOTAL_CHARS) {
      truncated = true;
      break;
    }
    if (!locations.some((seen) => seen.path === location.path && seen.reason === location.reason)) locations.push(location);
  }
  if (locations.length === 0) return { domain_error_code: code };
  return truncated
    ? { domain_error_code: code, domain_error_locations: locations, domain_error_locations_truncated: true }
    : { domain_error_code: code, domain_error_locations: locations };
}

/** Field names a location may name for one tool: the domain list plus the tool's top-level arguments. */
export function locationFieldsFor(domainFields: ReadonlySet<string>, inputSchema: Record<string, unknown> | undefined): ReadonlySet<string> {
  const properties = inputSchema && typeof inputSchema.properties === "object" && inputSchema.properties !== null
    ? Object.keys(inputSchema.properties as Record<string, unknown>) : [];
  if (properties.length === 0) return domainFields;
  return new Set([...domainFields, ...properties]);
}
