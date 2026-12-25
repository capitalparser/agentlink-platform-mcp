// Optional practitioner relays: tax_build_tax_calendar (domain-tax #50) and
// tax_prepare_vat_return_worksheet (domain-tax #51). Inputs are synthetic.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTaxDomainTools } from "../../dist/domains/tax/tools.js";
import { TaxDomainClient } from "../../dist/domains/tax/bridge.js";
import { discoverAndVerifyTools } from "../../dist/domains/discovery.js";

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = "all";

const FAKE = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "fake-child.mjs");
const NEW_TOOLS = [
  ["tax_build_tax_calendar", "build_tax_calendar"],
  ["tax_prepare_vat_return_worksheet", "prepare_vat_return_worksheet"],
];
const READ_ONLY_OPEN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const profile = { company_ref: "co-demo-01", entity_type: "corporation", vat_type: "general", withholding_cycle: "monthly" };
const request = {
  schema_version: "tax-vat-return-worksheet-input.v1", as_of_date: "2027-04-10",
  period: { year: 2027, term: 1, stage: "preliminary" },
  taxpayer: { entity_type: "corporation", vat_type: "general" },
  rows: [{ row_ref: "p-001", direction: "purchase", document: "card_cash_receipt", supply_value_krw: 100, vat_krw: 10,
           signals: ["also_has_tax_invoice"] }],
};

function registered() {
  return registerTaxDomainTools(new McpServer({ name: "tax-practitioner-optional", version: "0" }), {
    setStatusListener() {},
    async callToolResult() { return { content: [{ type: "text", text: "{}" }], structuredContent: {} }; },
  });
}

async function withChild(mode, run) {
  const client = new TaxDomainClient({ command: process.execPath, args: mode ? [FAKE, "", mode] : [FAKE] }, { PATH: process.env.PATH });
  try {
    const status = await client.initialize(registered().contracts);
    assert.equal(status.state, "ready");
    await run(client, status);
  } finally {
    await client.close();
  }
}

test("new practitioner relays are optional contracts with read-only open-world annotations", () => {
  const byPublic = new Map(registered().contracts.map((contract) => [contract.publicName, contract]));
  for (const [publicName, domainName] of NEW_TOOLS) {
    const contract = byPublic.get(publicName);
    assert.ok(contract, publicName);
    assert.equal(contract.domainName, domainName);
    assert.equal(contract.optional, true);
    assert.deepEqual(contract.expectedAnnotations, READ_ONLY_OPEN);
  }
  assert.deepEqual(Object.keys(byPublic.get("tax_build_tax_calendar").inputSchema.properties).sort(), ["profile", "year"]);
  assert.deepEqual(byPublic.get("tax_build_tax_calendar").inputSchema.required.sort(), ["profile", "year"]);
  assert.deepEqual(Object.keys(byPublic.get("tax_prepare_vat_return_worksheet").inputSchema.properties), ["request"]);
  // verify_citations keeps its contract after the refactor into the shared optional helper
  assert.equal(byPublic.get("tax_verify_citations").optional, true);
});

test("discovery isolates a wrong annotation or schema on one new tool", async () => {
  const contracts = registered().contracts.filter((c) => NEW_TOOLS.some(([publicName]) => publicName === c.publicName));
  const tool = (contract, extra = {}) => ({ name: contract.domainName, inputSchema: contract.inputSchema,
                                            annotations: READ_ONLY_OPEN, ...extra });
  const [calendar, worksheet] = contracts;
  const found = await discoverAndVerifyTools({ listTools: async () => ({ tools: [
    tool(calendar, { annotations: { ...READ_ONLY_OPEN, readOnlyHint: false } }),
    tool(worksheet),
  ] }) }, contracts, 1000);
  assert.equal(found.has("build_tax_calendar"), false);
  assert.equal(found.has("prepare_vat_return_worksheet"), true);
  const wrongSchema = await discoverAndVerifyTools({ listTools: async () => ({ tools: [
    tool(calendar, { inputSchema: { type: "object", properties: { profile: { type: "string" }, year: { type: "integer" } },
                                    required: ["profile", "year"] } }),
    tool(worksheet),
  ] }) }, contracts, 1000);
  assert.equal(wrongSchema.has("build_tax_calendar"), false);
  assert.equal(wrongSchema.has("prepare_vat_return_worksheet"), true);
});

test("current child: both relays are verified and forward arguments unchanged", async () => {
  await withChild(undefined, async (client, status) => {
    for (const [publicName] of NEW_TOOLS) assert.ok(status.verified_tool_names.includes(publicName), publicName);
    const calendar = await client.callToolResult("build_tax_calendar", { profile, year: 2027 });
    assert.deepEqual(calendar.structuredContent, { name: "build_tax_calendar", args: { profile, year: 2027 } });
    const worksheet = await client.callToolResult("prepare_vat_return_worksheet", { request });
    assert.deepEqual(worksheet.structuredContent, { name: "prepare_vat_return_worksheet", args: { request } });
  });
});

test("older child: relays stay unverified and calls fail closed", async () => {
  await withChild("legacy-tax-options", async (client, status) => {
    for (const [publicName] of NEW_TOOLS) assert.ok(!status.verified_tool_names.includes(publicName), publicName);
    assert.ok(status.verified_tool_names.includes("tax_get_law_article"));
    const missing = await client.callToolResult("prepare_vat_return_worksheet", { request });
    assert.equal(missing.structuredContent.error_code, "TAX_DOMAIN_TOOL_MISSING");
  });
});

test("relay handles are enabled only when the child verified each one", () => {
  let listener;
  const reg = registerTaxDomainTools(new McpServer({ name: "tax-practitioner-handles", version: "0" }), {
    setStatusListener(next) { listener = next; },
    async callToolResult() { return { content: [], structuredContent: {} }; },
  });
  const handle = (name) => reg.handles[reg.contracts.findIndex((c) => c.publicName === name)];
  const [calendar, worksheet] = NEW_TOOLS.map(([publicName]) => handle(publicName));
  assert.equal(calendar.enabled, false);
  assert.equal(worksheet.enabled, false);
  listener({ configured: true, state: "ready", verified_tool_names: ["tax_build_tax_calendar"], verified_tool_count: 1 });
  assert.equal(calendar.enabled, true);
  assert.equal(worksheet.enabled, false);
  listener({ configured: true, state: "ready", verified_tool_names: ["tax_build_tax_calendar", "tax_prepare_vat_return_worksheet"], verified_tool_count: 2 });
  assert.equal(worksheet.enabled, true);
  listener({ configured: true, state: "unavailable", verified_tool_names: [], verified_tool_count: 0 });
  assert.equal(calendar.enabled, false);
  assert.equal(worksheet.enabled, false);
});

test("public handlers refuse top-level extra keys and keep nested request content", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const calls = [];
  let listener;
  const server = new McpServer({ name: "tax-strip-extra-keys", version: "0" });
  const reg = registerTaxDomainTools(server, {
    setStatusListener(next) { listener = next; },
    async callToolResult(name, args) {
      calls.push({ name, args });
      return { content: [{ type: "text", text: "{}" }], structuredContent: {} };
    },
  });
  const names = reg.contracts.map((contract) => contract.publicName);
  listener({ configured: true, state: "ready", verified_tool_names: names, verified_tool_count: names.length });
  const client = new Client({ name: "tax-strip-extra-keys-client", version: "0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const nestedRequest = { ...request, nested_extra: "kept-for-domain-validation" };
    const cases = [
      ["tax_prepare_vat_return_worksheet", { request: nestedRequest }],
      ["tax_build_tax_calendar", { profile, year: 2027 }],
      ["tax_verify_citations", { text: "소득세법 제21조" }],
      ["tax_list_holidays", { year: 2027 }],
    ];
    for (const [name, args] of cases) {
      calls.length = 0;
      const refused = await client.callTool({ name, arguments: { ...args, top_extra: "typed-by-mistake", decision_use_allowed: true } });
      assert.equal(refused.isError, true, name);
      assert.ok(!JSON.stringify(refused).includes("top_extra"), name);
      assert.equal(calls.length, 0, `${name}: the domain is not called`);
      const response = await client.callTool({ name, arguments: args });
      assert.notEqual(response.isError, true, name);
      assert.equal(calls.length, 1, name);
      assert.deepEqual(Object.keys(calls[0].args).sort(), Object.keys(args).sort(), name);
      assert.deepEqual(calls[0].args, args, name);
    }
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
});

test("calendar and worksheet descriptions follow domain-tax 4bfb369 inputs, and the closure answer is forwarded", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  const calls = [];
  let listener;
  const server = new McpServer({ name: "tax-calendar-closure", version: "0" });
  const reg = registerTaxDomainTools(server, {
    setStatusListener(next) { listener = next; },
    async callToolResult(name, args) {
      calls.push({ name, args });
      return { content: [{ type: "text", text: "{}" }], structuredContent: {} };
    },
  });
  const names = reg.contracts.map((contract) => contract.publicName);
  listener({ configured: true, state: "ready", verified_tool_names: names, verified_tool_count: names.length });
  const client = new Client({ name: "tax-calendar-closure-client", version: "0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const { tools } = await client.listTools();
    const calendar = tools.find((tool) => tool.name === "tax_build_tax_calendar");
    // true / false / omitted carry three different meanings; the agent must not send false for "unknown".
    const profileInput = calendar.inputSchema.properties.profile.description;
    assert.match(profileInput, /has_closure_or_change_in_year/);
    const doc = readFileSync(new URL("../../docs/TAX_DOMAIN_BRIDGE.md", import.meta.url), "utf8");
    assert.ok(doc.includes("has_closure_or_change_in_year"));
    const worksheet = tools.find((tool) => tool.name === "tax_prepare_vat_return_worksheet");
    // domain-tax 9580737: value is true/false only; a number or string value, or provided/verified with false, is rejected.
    assert.match(worksheet.inputSchema.properties.request.description, /missing, unverified, conflict/);
    assert.match(worksheet.inputSchema.properties.request.description, /숫자는 받지 않습니다/);
    assert.match(doc, /`value`는 자료가 있는지만 나타내므로 `true`\/`false`만 씁니다/);
    assert.ok(doc.includes('{ "status": "provided", "value": false }'));

    for (const answer of [true, false]) {
      calls.length = 0;
      const args = { profile: { ...profile, has_closure_or_change_in_year: answer }, year: 2027 };
      const response = await client.callTool({ name: "tax_build_tax_calendar", arguments: args });
      assert.notEqual(response.isError, true);
      assert.deepEqual(calls, [{ name: "build_tax_calendar", args }]);
    }
  } finally {
    await Promise.allSettled([client.close(), server.close()]);
  }
});
