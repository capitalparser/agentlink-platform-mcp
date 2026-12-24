import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const bridgeDoc = read("docs/TAX_DOMAIN_BRIDGE.md");
const setupDoc = read("docs/TAX_ONLY_SETUP.md");

test("the tax bridge document lists every bridge error code", () => {
  const union = read("src/domains/tax/bridge.ts").match(/export type TaxBridgeErrorCode =([^;]+);/)[1];
  const codes = [...union.matchAll(/"(TAX_DOMAIN_[A-Z_]+)"/g)].map(([, code]) => code).sort();
  const rows = [...bridgeDoc.matchAll(/^\| `(TAX_DOMAIN_[A-Z_]+)` \|/gm)].map(([, code]) => code).sort();
  assert.ok(codes.length > 0);
  assert.deepEqual(rows, codes);
});

test("both tax documents state the dates the live check accepts", () => {
  const live = read("tests/tax/live-evidence-integration.mjs");
  const [, from, to] = live.match(/today >= "(\d{4}-\d{2}-\d{2})" && today <= "(\d{4}-\d{2}-\d{2})"/);
  assert.ok(bridgeDoc.includes(`${from}부터 ${to}까지만`));
  assert.ok(setupDoc.includes(`from ${from} through ${to}`));
});
