/**
 * Refused arguments must not bring a caller's own words back. zod names an unknown field in its message, and the MCP SDK
 * adds the path of the wrong value to it: both can carry a person's name or number typed where a field name goes.
 * The tool's own argument names and the kind of problem stay; any other name becomes "#key".
 */
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { z } from "zod";

/** What each kind of JSON value is called, with the particle that follows it. */
const KINDS: Record<string, string> = {
  string: "글을", number: "숫자를", int: "소수점 없는 숫자를", boolean: "true나 false를", array: "목록을",
  object: "칸과 값의 묶음을", record: "칸과 값의 묶음을", null: "빈 값(null)을",
};
const kind = (value: unknown) => KINDS[value === null ? "null" : Array.isArray(value) ? "array" : typeof value] ?? "다른 값을";

/**
 * Korean wording for the problems zod finds. It says what to put in and never repeats what was put in.
 * The SDK writes " at <argument>" after each one. A schema's own message comes first.
 */
export function koreanInputError(issue: z.core.$ZodRawIssue): string {
  const missing = issue.input === undefined ? "꼭 필요한 칸이 빠졌습니다. " : "";
  switch (issue.code) {
    case "invalid_type": {
      const expected = KINDS[issue.expected] ?? "정해진 종류의 값을";
      // A number that is refused as "int" has a fraction: saying "a number was given" would not help.
      return missing || issue.expected === "int" ? `${missing}${expected} 넣으세요.` : `${expected} 넣어야 하는데 ${kind(issue.input)} 넣었습니다.`;
    }
    case "invalid_value":
      return `${missing}${issue.values.map((value) => JSON.stringify(value)).join(", ")} 가운데 하나를 넣으세요.`;
    case "too_big":
      if (issue.origin === "string") return `글이 너무 깁니다. ${issue.maximum}자까지 넣을 수 있습니다.`;
      if (issue.origin === "array") return `목록이 너무 깁니다. ${issue.maximum}개까지 넣을 수 있습니다.`;
      return `숫자가 너무 큽니다. ${issue.maximum}${issue.inclusive ? " 이하로" : "보다 작게"} 넣으세요.`;
    case "too_small":
      if (issue.origin === "string") return `글이 비었거나 너무 짧습니다. ${issue.minimum}자 이상 넣으세요.`;
      if (issue.origin === "array") return `목록이 비었거나 너무 짧습니다. ${issue.minimum}개 이상 넣으세요.`;
      return `숫자가 너무 작습니다. ${issue.minimum}${issue.inclusive ? " 이상으로" : "보다 크게"} 넣으세요.`;
    case "invalid_format":
      return "글의 모양이 정해진 것과 다릅니다. 도구의 입력 설명을 확인하세요.";
    case "invalid_key":
      return "칸 이름에 깨진 글자가 있습니다. 칸 이름을 다시 넣으세요.";
    default:
      return "넣을 수 없는 값입니다. 도구의 입력 설명을 확인하세요.";
  }
}
// The SDK checks the arguments itself and takes no wording from us, so zod's own setting is the only place for it.
z.config({ localeError: koreanInputError });

/** Messages for checks that only this server's schemas make. */
export const DATE_SHAPE = "날짜를 2026-01-31 같은 모양으로 넣으세요.";
export const BROKEN_TEXT = "깨진 글자가 있습니다. 글을 다시 넣으세요.";
export const NESTED_LIMIT = "안쪽 내용이 너무 크거나 깊거나, 깨진 글자나 쓸 수 없는 칸 이름이 있습니다.";
export const ARGUMENTS_LIMIT = "입력 전체가 너무 크거나 깊거나, 깨진 글자나 쓸 수 없는 칸 이름이 있습니다.";
export const textLength = (min: number, max: number) => `깨진 글자 없이 ${min ? `${min}자에서 ` : ""}${max}자까지 넣을 수 있습니다.`;

/** How many places one line stands for, said only when there is more than one, and why no name is given. */
const hidden = (count: number) => `${count > 1 ? `${count}곳, ` : ""}이름은 가림`;

/** An object that refuses fields it does not define, naming only the ones it does. */
export function closedObject<T extends z.ZodRawShape>(shape: T) {
  const known = Object.keys(shape).join(", ");
  return z.strictObject(shape, { error: (issue) => {
    if (issue.code !== "unrecognized_keys") return undefined;
    const count = (issue.keys as string[]).length;
    return `도구에 없는 칸이 있습니다: "#key" (${hidden(count)}. 쓸 수 있는 칸: ${known})`;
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
      ctx.addIssue({ code: "custom", message: NESTED_LIMIT });
      return z.NEVER;
    }
    const inside = schema.safeParse(value).error?.issues.filter(({ path }) => path.length > 0) ?? [];
    const places = new Map<string, number>();
    for (const { message } of inside) places.set(message, (places.get(message) ?? 0) + 1);
    for (const [message, count] of places) ctx.addIssue({ code: "custom", message, path: [`#key (${hidden(count)})`] });
    return inside.length ? z.NEVER : value;
  }, schema).meta(metadata);
}
