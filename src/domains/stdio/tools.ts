/** Shared read-only tool registration for optional stdio domains (PFV, funds, labor-hr, accounting, disclosure, law, deal, nonprofit, finance, trade). */
import type { McpServer, RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { z } from "zod";
import type { ToolContract } from "../discovery.js";
import { DETAIL_INPUT, optionalInputSchemas } from "../detail-option.js";
import { ARGUMENTS_LIMIT, closedObject, textLength } from "../input-errors.js";
import { inputMeta } from "../input-examples.js";
import { allText, guideTextOf, type ToolDescription, type ToolKind } from "../toolset.js";
import { isStdioBridgeError, type StdioDomainClientLike, type StdioDomainSpec } from "./client.js";

export const READ_ONLY_ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const MAX_CONTAINER_DEPTH = 20;
const MAX_ARGUMENT_BYTES = 262_144;

export function wellFormed(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return true;
}

/** Depth, size, Unicode and own-__proto__ guard applied to every argument object before forwarding. */
export function validPayload(args: Record<string, unknown>): boolean {
  const pending: Array<{ value: unknown; depth: number }> = [{ value: args, depth: 0 }];
  while (pending.length) {
    const { value, depth } = pending.pop()!;
    if (typeof value === "string") { if (!wellFormed(value)) return false; continue; }
    if (typeof value === "number" && !Number.isFinite(value)) return false;
    if (value === null || typeof value !== "object") continue;
    if (depth > MAX_CONTAINER_DEPTH) return false;
    if (Object.prototype.propertyIsEnumerable.call(value, "__proto__")) return false;
    for (const key of Object.keys(value)) {
      if (!wellFormed(key)) return false;
      pending.push({ value: (value as Record<string, unknown>)[key], depth: depth + 1 });
    }
  }
  try { return Buffer.byteLength(JSON.stringify(args), "utf8") <= MAX_ARGUMENT_BYTES; }
  catch { return false; }
}

/** Python len(str) counts Unicode code points, unlike JavaScript string.length. */
export const text = (max: number, min = 0) => z.string().refine(
  (v) => wellFormed(v) && Array.from(v).length >= min && Array.from(v).length <= max,
  { message: textLength(min, max) },
);
/** A JSON object forwarded as-is; the domain validates its own input schema (e.g. pf-deal-input.v1). */
export const jsonObject = (description: string) => z.record(z.string(), z.unknown()).describe(description);
/** jsonObject for one tool input, with its runnable example when input-examples.ts has one. */
export const exampleObject = (tool: string, input: string, description: string) =>
  z.record(z.string(), z.unknown()).meta(inputMeta(tool, input, description));
export const nullable = <T extends z.ZodType>(schema: T) => schema.nullable().optional();

export interface StdioToolDefinition {
  name: string;
  /** Guide or draft; see toolset.ts. */
  kind: ToolKind;
  description: ToolDescription;
  shape: z.ZodRawShape;
  /**
   * Optional relay: verified only when the child lists the tool with a compatible input schema and
   * exactly the read-only annotations. A missing or mismatched optional tool stays hidden without
   * failing the domain.
   */
  optional?: boolean;
  /** What differs from READ_ONLY_ANNOTATIONS, for a child that asks an outside service. The whole is still compared exactly. */
  live?: { title?: string; openWorldHint: true; idempotentHint?: false };
  /** The child has one result size: the shared `detail` input is not offered. */
  noDetail?: true;
}

export interface RegisteredStdioTools {
  contracts: ToolContract[];
  handles: RegisteredTool[];
}

/**
 * Register `<publicPrefix><name>` for every definition. Tools start disabled and are enabled only
 * while the client reports a verified ready child.
 */
export function registerStdioDomainTools<P extends string>(
  server: McpServer,
  client: StdioDomainClientLike<P>,
  spec: StdioDomainSpec<P>,
  publicPrefix: string,
  definitions: readonly StdioToolDefinition[],
): RegisteredStdioTools {
  const contracts: ToolContract[] = [];
  const handles: RegisteredTool[] = [];
  for (const { name, kind, description, shape, optional, live, noDetail } of definitions) {
    const annotations = { ...READ_ONLY_ANNOTATIONS, ...live };
    const optionalShape = noDetail ? {} : DETAIL_INPUT;
    const publicName = `${publicPrefix}${name}`;
    const handle = server.registerTool(publicName, {
      description: allText(description), inputSchema: closedObject({ ...shape, ...optionalShape }), annotations,
    }, async (args) => {
      if (!validPayload(args)) return {
        isError: true, content: [{ type: "text" as const, text: ARGUMENTS_LIMIT }],
      };
      const result = await client.callToolResult(name, args);
      return { ...result, ...(isStdioBridgeError(spec, result.structuredContent) ? { isError: true } : {}) };
    });
    handle.disable();
    handles.push(handle);
    contracts.push({
      publicName, domainName: name, kind, ...guideTextOf(description), expectedAnnotations: annotations,
      inputSchema: toJsonSchemaCompat(z.object(shape), { pipeStrategy: "input" }),
      ...optionalInputSchemas(shape, optionalShape),
      ...(optional ? { optional: true } : {}),
    });
  }
  client.setStatusListener((status) => {
    const verified = new Set(status.verified_tool_names);
    handles.forEach((handle, index) => {
      const contract = contracts[index];
      status.state === "ready" && (!contract.optional || verified.has(contract.publicName)) ? handle.enable() : handle.disable();
    });
  });
  return { contracts, handles };
}
