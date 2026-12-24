/**
 * Refused arguments must not bring a caller's own words back. zod names an unknown field in its message, and the MCP SDK
 * adds the path of the wrong value to it: both can carry a person's name or number typed where a field name goes.
 * The tool's own argument names and the kind of problem stay; any other name becomes "#key".
 */
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { z } from "zod";

/** How many places one line stands for, said only when there is more than one, and why no name is given. */
const hidden = (count: number) => `${count > 1 ? `${count}곳, ` : ""}이름은 가림`;

/** An object that refuses fields it does not define, naming only the ones it does. */
export function closedObject<T extends z.ZodRawShape>(shape: T) {
  const known = Object.keys(shape).join(", ");
  return z.strictObject(shape, { error: (issue) => {
    if (issue.code !== "unrecognized_keys") return undefined;
    const count = (issue.keys as string[]).length;
    return `Unrecognized key${count > 1 ? "s" : ""}: "#key" (${hidden(count)}. 쓸 수 있는 칸: ${known})`;
  } });
}

/**
 * A record of plain values whose keys the caller chooses. Refuses an own `__proto__` key, and reports a wrong key or
 * value without the key, each kind of problem once with the number of places. The SDK writes the path after the message,
 * so the note goes into the path to end the line. The listed JSON schema is that of the record itself.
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
    const places = new Map<string, number>();
    for (const { message } of inside) places.set(message, (places.get(message) ?? 0) + 1);
    for (const [message, count] of places) ctx.addIssue({ code: "custom", message, path: [`#key (${hidden(count)})`] });
    return inside.length ? z.NEVER : value;
  }, schema).meta(metadata);
}
