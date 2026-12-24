import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("the domain table in docs/TOOLS.md has the tool counts of the compatibility list", () => {
  const { domains } = JSON.parse(read("tests/fixtures/consumer-v1/compatibility.json"));
  const expected = Object.fromEntries(Object.values(domains).map(({ tools }) => {
    const prefixes = new Set(tools.map(({ name }) => name.slice(0, name.indexOf("_") + 1)));
    assert.equal(prefixes.size, 1);
    return [[...prefixes][0], tools.length];
  }));
  const rows = [...read("docs/TOOLS.md").matchAll(/^\| [^|]+ \| `([a-z]+_)` \| (\d+) \|/gm)];
  assert.deepEqual(Object.fromEntries(rows.map(([, prefix, count]) => [prefix, Number(count)])), expected);
});
