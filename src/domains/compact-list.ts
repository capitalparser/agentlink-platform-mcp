/**
 * Leaves out of tools/list what every tool repeats and no client needs: `$schema` (the SDK writes the same draft-07
 * address on each input schema, and the keywords used here mean the same in every draft the protocol allows) and
 * `execution: { taskSupport: "forbidden" }` (the protocol's meaning when it is absent). About 90 bytes a tool, which is
 * room for more domains. Inside an input schema it also leaves out keywords that rule nothing out: `propertyNames` of
 * strings (every JSON key is one), an empty `additionalProperties`, and a bound no amount in won reaches (10^15 or the
 * largest safe integer; the check on a call still refuses more); "선택. " before the description of an input, which
 * `required` already says; and
 * "this or null" is written as a pair of types, the way the SDK already writes it for plain text.
 * A read-only tool loses `idempotentHint`: the protocol gives it a meaning only for tools that change something.
 * How a tool is called and how its input is checked do not change.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { ListToolsRequestSchema, type ListToolsResult, type Tool } from "@modelcontextprotocol/sdk/types.js";

type ListHandler = (request: unknown, extra: unknown) => Promise<ListToolsResult>;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const NO_REAL_BOUND = 10 ** 15;
const OPTIONAL = /^선택\. /;
const isEmpty = (value: unknown): boolean => isRecord(value) && Object.keys(value).length === 0;
const onlyString = (value: unknown): boolean => isRecord(value) && Object.keys(value).length === 1 && value.type === "string";

/** `anyOf: [one type, null]` as `type: [that type, "null"]`; null then joins a list of values, which is what the pair allowed. */
function orNull(schema: Json): Json {
  const { anyOf, ...outer } = schema;
  if (!Array.isArray(anyOf) || anyOf.length !== 2 || !isRecord(anyOf[0]) || !isRecord(anyOf[1])) return schema;
  const [one, none] = anyOf;
  if (none.type !== "null" || Object.keys(none).length !== 1 || typeof one.type !== "string" || one.type === "null") return schema;
  if ("const" in one || "anyOf" in one || "allOf" in one || "oneOf" in one || Object.keys(one).some((key) => key in outer)) return schema;
  return { ...outer, ...one, type: [one.type, "null"], ...(Array.isArray(one.enum) ? { enum: [...one.enum, null] } : {}) };
}

function withoutOptional(schema: unknown, required: boolean): unknown {
  if (required || !isRecord(schema) || typeof schema.description !== "string") return schema;
  return { ...schema, description: schema.description.replace(OPTIONAL, "") };
}

/** Goes only where a schema can stand, so a property name, a default or an example is never taken for a keyword. */
export function compactSchema(schema: unknown): unknown {
  if (!isRecord(schema)) return schema;
  const out: Json = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "propertyNames" && onlyString(value)) continue;
    if (key === "additionalProperties" && isEmpty(value)) continue;
    if ((key === "maximum" && typeof value === "number" && value >= NO_REAL_BOUND) || (key === "minimum" && value === Number.MIN_SAFE_INTEGER)) continue;
    if ((key === "properties" || key === "$defs") && isRecord(value)) {
      const required = Array.isArray(schema.required) ? schema.required : [];
      out[key] = Object.fromEntries(Object.entries(value).map(([name, one]) => [name, withoutOptional(compactSchema(one), required.includes(name))]));
    } else if ((key === "anyOf" || key === "allOf" || key === "oneOf") && Array.isArray(value)) out[key] = value.map(compactSchema);
    else out[key] = key === "items" || key === "additionalProperties" ? compactSchema(value) : value;
  }
  return orNull(out);
}

function compactAnnotations(annotations: NonNullable<Tool["annotations"]>): NonNullable<Tool["annotations"]> {
  if (annotations.readOnlyHint !== true) return annotations;
  const { idempotentHint: _idempotent, ...rest } = annotations;
  return rest;
}

export function compactTool(tool: Tool): Tool {
  const { execution, inputSchema, annotations, ...rest } = tool;
  const { $schema: _schema, ...schema } = inputSchema as Tool["inputSchema"] & { $schema?: string };
  return {
    ...rest, inputSchema: compactSchema(schema) as Tool["inputSchema"], ...(annotations ? { annotations: compactAnnotations(annotations) } : {}),
    ...(execution?.taskSupport && execution.taskSupport !== "forbidden" ? { execution } : {}),
  };
}

/** Call after the tools are registered: the SDK sets its own tools/list handler with the first one. */
export function compactToolList(server: McpServer): void {
  const handlers = (server.server as unknown as { _requestHandlers: Map<string, ListHandler> })._requestHandlers;
  const original = handlers.get("tools/list");
  if (!original) throw new Error("tools/list has no handler yet");
  server.server.setRequestHandler(ListToolsRequestSchema, async (request, extra) => {
    const result = await original(request, extra);
    return { ...result, tools: result.tools.map(compactTool) };
  });
}
