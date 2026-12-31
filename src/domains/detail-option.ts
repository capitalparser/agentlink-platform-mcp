/** Optional inputs that only newer domain servers accept, and the shared `detail` input. */
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { z } from "zod";
import type { ListedTool, ToolContract } from "./discovery.js";

/** Size of the result; no description, because about a hundred tools would repeat it and the two names say it. `full` is what every domain server already does without it. */
export const DETAIL_INPUT: z.ZodRawShape = {
  detail: z.enum(["full", "summary"]).optional(),
};

/** One schema per optional input: the base contract extended with only that property (see ToolContract). */
export function optionalInputSchemas(shape: z.ZodRawShape, optionalShape: z.ZodRawShape): { optionalInputSchemas?: ToolContract["optionalInputSchemas"] } {
  const keys = Object.keys(optionalShape);
  return keys.length ? {
    optionalInputSchemas: Object.fromEntries(keys.map((key) => [key,
      toJsonSchemaCompat(z.object({ ...shape, [key]: optionalShape[key] }), { pipeStrategy: "input" })])),
  } : {};
}

export function supportedInputs(tools: ReadonlyMap<string, ListedTool>): Map<string, Set<string>> {
  return new Map([...tools].map(([name, tool]) => [name, new Set(tool.supportedOptionalInputs ?? [])]));
}

/**
 * Drop unsupported optional inputs whose value asks for what an older child does anyway (undefined, false, detail
 * "full", or null where the public input takes null), so that child behaves exactly as before; for any other value
 * return null (the call is refused) instead of silently ignoring it. The public input never lets `detail: null` in.
 */
export function forwardableArgs(
  contract: ToolContract,
  supported: ReadonlySet<string> | undefined,
  args: Record<string, unknown>,
): Record<string, unknown> | null {
  if (contract.optionalInputSchemas === undefined) return args;
  const forwarded = { ...args };
  for (const key of Object.keys(contract.optionalInputSchemas)) {
    if (supported?.has(key) || !Object.hasOwn(forwarded, key)) continue;
    const value = forwarded[key];
    if (value !== undefined && value !== null && value !== false && !(key === "detail" && value === "full")) return null;
    delete forwarded[key];
  }
  return forwarded;
}
