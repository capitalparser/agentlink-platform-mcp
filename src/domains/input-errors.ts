/**
 * Refused arguments must not bring a caller's own words back. zod names an unknown field in its message, and the MCP SDK
 * adds the path of the wrong value to it: both can carry a person's name or number typed where a field name goes.
 * The tool's own argument names and the kind of problem stay; any other name becomes "#key".
 */
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { z } from "zod";

const HIDDEN = "#key는 가린 칸 이름입니다.";

/** An object that refuses fields it does not define, naming only the ones it does. */
export function closedObject<T extends z.ZodRawShape>(shape: T) {
  const message = `Unrecognized key: "#key". 쓸 수 있는 칸: ${Object.keys(shape).join(", ")}. ${HIDDEN}`;
  return z.strictObject(shape, { error: (issue) => (issue.code === "unrecognized_keys" ? message : undefined) });
}

/**
 * A record of plain values whose keys the caller chooses. Refuses an own `__proto__` key, and reports a wrong key or
 * value without the key, each kind of problem once. The listed JSON schema is that of the record itself.
 */
export function callerKeyedRecord<T extends z.ZodType>(schema: T) {
  const metadata = toJsonSchemaCompat(schema, { pipeStrategy: "input" });
  delete metadata.$schema;
  return z.preprocess((value, ctx) => {
    if (value !== null && typeof value === "object" && Object.prototype.propertyIsEnumerable.call(value, "__proto__")) {
      ctx.addIssue({ code: "custom", message: "Invalid nested payload." });
      return z.NEVER;
    }
    const inside = schema.safeParse(value).error?.issues.filter(({ path }) => path.length > 0) ?? [];
    for (const message of new Set(inside.map((issue) => issue.message))) {
      ctx.addIssue({ code: "custom", message: `${message} ${HIDDEN}`, path: ["#key"] });
    }
    return inside.length ? z.NEVER : value;
  }, schema).meta(metadata);
}
