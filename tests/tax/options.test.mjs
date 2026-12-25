// Version-gated tax options: as_of/include_addenda, include_calc_crosscheck and tax_verify_citations.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTaxDomainTools } from "../../dist/domains/tax/tools.js";
import { TaxDomainClient, forwardableArgs } from "../../dist/domains/tax/bridge.js";
import { discoverAndVerifyTools } from "../../dist/domains/discovery.js";

// These tests cover every tool, draft tools included, so they run with the full list (the default lists guide tools only).
process.env.AGENTLINK_TOOLSET = "all";

const FAKE = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "fake-child.mjs");

function contracts() {
  return registerTaxDomainTools(new McpServer({ name: "tax-options-contract-source", version: "0" }), {
    setStatusListener() {},
    async callToolResult() { return { content: [{ type: "text", text: "{}" }], structuredContent: {} }; },
  }).contracts;
}

async function withChild(mode, run) {
  const client = new TaxDomainClient({ command: process.execPath, args: mode ? [FAKE, "", mode] : [FAKE] }, { PATH: process.env.PATH });
  try {
    const status = await client.initialize(contracts());
    assert.equal(status.state, "ready");
    await run(client, status);
  } finally {
    await client.close();
  }
}

const article = { law_name: "소득세법", article: "제21조" };

test("base contracts stay unchanged; new options live only in optionalInputSchemas", () => {
  const byDomain = new Map(contracts().map((contract) => [contract.domainName, contract]));
  const lawArticle = byDomain.get("get_law_article");
  assert.deepEqual(Object.keys(lawArticle.inputSchema.properties).sort(), ["article", "law_id", "law_name", "lookup_basis"]);
  assert.deepEqual(Object.keys(lawArticle.optionalInputSchemas).sort(), ["as_of", "detail", "include_addenda"]);
  assert.ok(lawArticle.optionalInputSchemas.as_of.properties.as_of);
  assert.equal(lawArticle.optional, undefined);
  const plan = byDomain.get("plan_tax_work");
  assert.deepEqual(Object.keys(plan.inputSchema.properties).sort(), ["include_evidence", "include_filling_guide", "matter"]);
  assert.deepEqual(Object.keys(plan.optionalInputSchemas), ["include_calc_crosscheck", "detail"]);
  const citations = byDomain.get("verify_citations");
  assert.equal(citations.publicName, "tax_verify_citations");
  assert.equal(citations.optional, true);
  assert.deepEqual(citations.expectedAnnotations, { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true });
});

test("discovery reports supported optional inputs without failing an older child", async () => {
  const all = contracts();
  const lawArticle = all.find((contract) => contract.domainName === "get_law_article");
  const base = { name: "get_law_article", inputSchema: lawArticle.inputSchema };
  const extended = {
    name: "get_law_article",
    inputSchema: { ...lawArticle.inputSchema, properties: {
      ...lawArticle.inputSchema.properties,
      as_of: { anyOf: [{ type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, { type: "null" }], default: null },
      include_addenda: { type: "boolean", default: false },
    } },
  };
  const wrongType = { name: "get_law_article", inputSchema: { ...extended.inputSchema, properties: {
    ...extended.inputSchema.properties, include_addenda: { type: "string" } } } };
  const discover = async (tool) => (await discoverAndVerifyTools({ listTools: async () => ({ tools: [tool] }) }, [lawArticle], 1000))
    .get("get_law_article").supportedOptionalInputs;
  assert.deepEqual(await discover(base), []);
  assert.deepEqual(await discover(extended), ["as_of", "include_addenda"]);
  assert.deepEqual(await discover(wrongType), ["as_of"]);
});

test("forwardableArgs strips off-valued unsupported options and rejects active ones", () => {
  const contract = { publicName: "p", domainName: "d", inputSchema: {}, optionalInputSchemas: { as_of: {}, include_addenda: {} } };
  assert.deepEqual(forwardableArgs(contract, new Set(), { a: 1, as_of: null, include_addenda: false }), { a: 1 });
  assert.equal(forwardableArgs(contract, new Set(), { as_of: "2024-01-01" }), null);
  assert.equal(forwardableArgs(contract, new Set(), { include_addenda: true }), null);
  assert.deepEqual(forwardableArgs(contract, new Set(["as_of"]), { as_of: "2024-01-01" }), { as_of: "2024-01-01" });
  const plain = { publicName: "p", domainName: "d", inputSchema: {} };
  const args = { as_of: "2024-01-01" };
  assert.equal(forwardableArgs(plain, undefined, args), args);
});

test("current child: new options are forwarded and tax_verify_citations is verified", async () => {
  await withChild(undefined, async (client, status) => {
    assert.ok(status.verified_tool_names.includes("tax_verify_citations"));
    const lookup = await client.callToolResult("get_law_article", { ...article, as_of: "2024-01-01", include_addenda: true });
    assert.deepEqual(lookup.structuredContent, { name: "get_law_article", args: { ...article, as_of: "2024-01-01", include_addenda: true } });
    const plan = await client.callToolResult("plan_tax_work", { matter: { matter_id: "m" }, include_calc_crosscheck: true });
    assert.deepEqual(plan.structuredContent.args, { matter: { matter_id: "m" }, include_calc_crosscheck: true });
    const citations = await client.callToolResult("verify_citations", { text: "소득세법 제21조", as_of: "2024-01-01" });
    assert.deepEqual(citations.structuredContent, { name: "verify_citations", args: { text: "소득세법 제21조", as_of: "2024-01-01" } });
  });
});

test("older child: existing calls are unchanged, active new options fail closed, citations stay disabled", async () => {
  await withChild("legacy-tax-options", async (client, status) => {
    assert.equal(status.error_code, undefined);
    assert.ok(!status.verified_tool_names.includes("tax_verify_citations"));
    assert.ok(status.verified_tool_names.includes("tax_get_law_article"));
    const plain = await client.callToolResult("get_law_article", { ...article, lookup_basis: "effective", law_id: "001565" });
    assert.deepEqual(plain.structuredContent.args, { ...article, lookup_basis: "effective", law_id: "001565" });
    const off = await client.callToolResult("get_law_article", { ...article, as_of: null, include_addenda: false });
    assert.deepEqual(off.structuredContent.args, article);
    for (const [name, args] of [
      ["get_law_article", { ...article, as_of: "2024-01-01" }],
      ["get_law_article", { ...article, include_addenda: true }],
      ["plan_tax_work", { matter: { matter_id: "m" }, include_calc_crosscheck: true }],
    ]) {
      const rejected = await client.callToolResult(name, args);
      assert.equal(rejected.isError, true);
      assert.equal(rejected.structuredContent.error_code, "TAX_DOMAIN_OPTION_UNSUPPORTED");
    }
    const planOff = await client.callToolResult("plan_tax_work", { matter: { matter_id: "m" }, include_calc_crosscheck: false });
    assert.deepEqual(planOff.structuredContent.args, { matter: { matter_id: "m" } });
    const missing = await client.callToolResult("verify_citations", { text: "소득세법 제21조" });
    assert.equal(missing.structuredContent.error_code, "TAX_DOMAIN_TOOL_MISSING");
  });
});

test("tax_verify_citations handle is enabled only when the child verified it", () => {
  let listener;
  const server = new McpServer({ name: "tax-options-handles", version: "0" });
  const registered = registerTaxDomainTools(server, {
    setStatusListener(next) { listener = next; },
    async callToolResult() { return { content: [], structuredContent: {} }; },
  });
  const index = registered.contracts.findIndex((contract) => contract.publicName === "tax_verify_citations");
  const citationHandle = registered.handles[index];
  const lawHandle = registered.handles[registered.contracts.findIndex((contract) => contract.publicName === "tax_get_law_article")];
  assert.equal(citationHandle.enabled, false);
  listener({ configured: true, state: "ready", verified_tool_names: ["tax_get_law_article"], verified_tool_count: 1 });
  assert.equal(citationHandle.enabled, false);
  assert.equal(lawHandle.enabled, true);
  listener({ configured: true, state: "ready", verified_tool_names: ["tax_get_law_article", "tax_verify_citations"], verified_tool_count: 2 });
  assert.equal(citationHandle.enabled, true);
  listener({ configured: true, state: "unavailable", verified_tool_names: [], verified_tool_count: 0 });
  assert.equal(citationHandle.enabled, false);
});

test("domain-tax 2b6faab (Core 0.11.6): descriptions say which statuses are not ok and the person-ID rules (since db38794)", async () => {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
  let listener;
  const server = new McpServer({ name: "tax-0115-descriptions", version: "0" });
  const reg = registerTaxDomainTools(server, {
    setStatusListener(next) { listener = next; },
    async callToolResult() { return { content: [], structuredContent: {} }; },
  });
  const names = reg.contracts.map((contract) => contract.publicName);
  listener({ configured: true, state: "ready", verified_tool_names: names, verified_tool_count: names.length });
  const client = new Client({ name: "tax-0115-descriptions-client", version: "0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    const { tools } = await client.listTools();
    const tool = (name) => tools.find((entry) => entry.name === name);
    const doc = readFileSync(new URL("../../docs/TAX_DOMAIN_BRIDGE.md", import.meta.url), "utf8");
    // verify_citations: only a passing gate reads ok.
    assert.match(tool("tax_verify_citations").description, /gate가 pass가 아니면 통과가 아닙니다/);
    assert.match(doc, /`gate`가 `pass`일 때만 `ok`/);
    // get_law_article with addenda: zero addenda is partial, a failed lookup is stopped.
    const addenda = tool("tax_get_law_article").inputSchema.properties.include_addenda.description;
    assert.match(addenda, /partial/);
    assert.match(addenda, /stopped/);
    // calculation_crosscheck: ok only when every compared row matches.
    const crosscheck = tool("tax_plan_work").inputSchema.properties.include_calc_crosscheck.description;
    assert.match(crosscheck, /모든 줄이 같을 때만 ok/);
    for (const state of ["needs_information", "partial", "not_found", "disabled"]) assert.match(crosscheck, new RegExp(state));
    // 8388670: business income paid from 2027-01-01 needs a category the user confirmed; the payment date sets the rate.
    for (const name of ["tax_plan_work", "tax_answer_practitioner_question"]) {
      assert.match(tool(name).description, /2027년부터 주는 사업소득의 세율 구분 general은 사용자가 확인한 때만 넣으세요/, name);
    }
    assert.match(tool("tax_plan_work").inputSchema.properties.matter.description, /business_rate_category/);
    assert.match(doc, /세율은 용역 제공일이 아니라 지급일로 정합니다/);
    // Person IDs: a name plus digits and a py- reference holding personal-number digits are refused.
    for (const name of ["tax_plan_work", "tax_answer_practitioner_question", "tax_create_draft_bundle"]) {
      assert.match(tool(name).description, /이름이나 주민등록번호는 넣지 마세요/, name);
      assert.match(tool(name).inputSchema.properties.matter.description, /이름 대신 r-001/, name);
    }
    for (const id of ["GILDONG7", "hongkd01", "py-9001011234567abc", "py-6209316237963525"]) assert.ok(doc.includes(id), id);
  } finally {
    await client.close();
    await server.close();
  }
});
