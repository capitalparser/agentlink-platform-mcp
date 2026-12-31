/** Verified AgentLink MCP server assembly. */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DOMAIN_REGISTRY, type AnyDomainClient, type DomainClientOptions, type DomainEntry } from "./domains/registry.js";
import type { ToolContract } from "./domains/discovery.js";
import { compactToolList } from "./domains/compact-list.js";
import { closedObject } from "./domains/input-errors.js";
import { HOSTED_NO_DRAFTS, HOSTED_WITHHELD, hostedDescription } from "./domains/hosted.js";
import { serverInstructions } from "./domains/instructions.js";
import { hideTool, toolsetFromEnv, toolsetShows, toolsetStatus, type ToolsetSelection } from "./domains/toolset.js";
import { StubDataProvider } from "./types/index.js";
import type { DataProvider } from "./types/index.js";
import { registerTaxTools } from "./tools/tax.js";
import { registerBusinessTools } from "./tools/business.js";
import { registerPublicDataTools } from "./tools/public-data.js";
import { registerLegalTools } from "./tools/legal.js";
import { registerDisasterTools } from "./tools/disaster.js";
import { z } from "zod";

export interface CreateServerOptions extends DomainClientOptions {
  /** Explicit provider exposes the legacy data tools. */
  provider?: DataProvider;
  /** Explicit demonstration opt-in for StubDataProvider tools; false keeps them out whatever the environment says. */
  demo?: boolean;
  /** Which tools are listed; otherwise read from AGENTLINK_TOOLSET (guide tools only unless it is "all"). */
  toolset?: ToolsetSelection;
  /** True for the network server (src/http): whole-list and locally stored tools are left out; see domains/hosted.ts. */
  hosted?: boolean;
  /** Receives cleanup ownership before configured domain discovery begins. */
  onServerCreated?: (server: McpServer) => void;
}

interface ActiveDomain {
  entry: DomainEntry;
  client: AnyDomainClient;
  /** Every contract, hidden tools included: discovery verifies the same list whatever the toolset. */
  contracts: readonly ToolContract[];
  /** Contracts of the tools the toolset, or being hosted, keeps out of the list. */
  hidden: readonly ToolContract[];
}

function notConfigured() {
  return { configured: false, state: "not_configured", verified_tool_names: [], verified_tool_count: 0 };
}

/** Build the server and expose cleanup ownership before configured domain discovery. */
export async function createServer(options: CreateServerOptions = {}): Promise<McpServer> {
  const toolset = options.toolset ?? toolsetFromEnv();
  const used = DOMAIN_REGISTRY.filter((entry) => options[entry.optionKey] || entry.alwaysOn || entry.configured());
  const server = new McpServer({ name: "agentlink-korea", version: "0.1.0" },
    { instructions: serverInstructions(used.map((entry) => entry.guidance), toolset.selected, options.hosted) });
  const demo = options.demo ?? process.env.AGENTLINK_DEMO_TOOLS === "1";
  if (demo || options.provider) {
    const provider = options.provider ?? new StubDataProvider();
    registerTaxTools(server, provider);
    registerBusinessTools(server, provider);
    registerPublicDataTools(server, provider);
    registerLegalTools(server, provider);
    registerDisasterTools(server, provider);
  }

  // One client and one tool set per registry entry, in registry order. A domain that is neither injected
  // nor turned on by its variables gets no client and no tools.
  const active = new Map<DomainEntry, ActiveDomain>();
  for (const entry of used) {
    const client = (options[entry.optionKey] as AnyDomainClient | undefined) ?? entry.createClient();
    const { contracts, handles } = entry.registerTools(server, client);
    // A tool outside the toolset leaves the server's tool table: not listed, and a call by name finds no such tool.
    const hidden = contracts.filter((contract, index) => {
      if (!toolsetShows(toolset.selected, contract.kind) || (options.hosted && HOSTED_WITHHELD.has(contract.publicName))) { hideTool(handles[index]); return true; }
      // A guide tool that recommends a draft tool says how to turn it on while draft tools are hidden.
      if (toolset.selected !== "all" && contract.guideDescription !== undefined) {
        handles[index].update({ description: options.hosted ? hostedDescription(contract.guideDescription) : contract.guideDescription });
      }
      return false;
    });
    active.set(entry, { entry, client, contracts, hidden });
  }
  const domains = [...active.values()];

  server.registerTool("agentlink_bridge_status", {
    description: "세무, 보조금, 연구개발, 인사노무, PFV, 펀드, 회계, 공시, 법령 도구 묶음이 각각 연결됐는지 볼 때 씁니다. 예: '왜 보조금 도구가 안 보이나요?' 꼭 필요한 입력은 없습니다. refresh를 true로 하면 끊긴 묶음을 다시 연결해 봅니다. 연결됐다는 것은 도구를 쓸 수 있다는 뜻일 뿐, 점검 결과가 정상이라는 뜻이 아닙니다.",
    inputSchema: closedObject({ refresh: z.boolean().optional().describe("true면 연결에 실패한 묶음을 다시 연결해 봅니다.") }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
    async ({ refresh }) => {
      if (refresh) await Promise.all(domains.map(({ client, contracts }) => client.refresh(contracts)));
      const status: Record<string, unknown> = { schema_version: "agentlink-bridge-status.v1" };
      let hiddenNow = 0;
      for (const entry of DOMAIN_REGISTRY) {
        const domain = active.get(entry);
        const row = domain?.client.getStatus();
        if (!domain || !row || domain.hidden.length === 0) { status[entry.statusKey] = row ?? notConfigured(); continue; }
        // A row names exactly the tools that tools/list shows for the domain, so hidden tools leave it too.
        const hiddenNames = new Set(domain.hidden.map((contract) => contract.publicName));
        const shown = row.verified_tool_names.filter((name) => !hiddenNames.has(name));
        hiddenNow += row.verified_tool_names.length - shown.length;
        status[entry.statusKey] = { ...row, verified_tool_names: shown, verified_tool_count: shown.length };
      }
      // Not added with "all", whose answer stays what it was before the toolset existed.
      if (toolset.selected !== "all") status.toolset = options.hosted ? { selected: toolset.selected, state: "ok", message: HOSTED_NO_DRAFTS } : toolsetStatus(toolset, hiddenNow);
      return { content: [{ type: "text" as const, text: JSON.stringify(status) }], structuredContent: status };
    });

  compactToolList(server);

  const prevOnClose = server.server.onclose;
  let closing = false;
  let domainClosePromise: Promise<void> | undefined;
  const closeDomainClients = (): Promise<void> => {
    closing = true;
    if (!domainClosePromise) {
      domainClosePromise = Promise.allSettled([
        ...domains.map(({ client }) => Promise.resolve().then(() => client.close())),
      ]).then(() => undefined);
    }
    return domainClosePromise;
  };

  server.server.onclose = () => {
    void closeDomainClients();
    prevOnClose?.();
  };

  const originalClose = server.close.bind(server);
  let serverClosePromise: Promise<void> | undefined;
  server.close = (): Promise<void> => {
    closing = true;
    if (!serverClosePromise) {
      serverClosePromise = Promise.allSettled([
        Promise.resolve().then(() => originalClose()),
        closeDomainClients(),
      ]).then(() => undefined);
    }
    return serverClosePromise;
  };

  try {
    options.onServerCreated?.(server);
    if (closing) return server;

    await Promise.all(domains.map(({ entry, client, contracts }) => client.initialize(contracts).catch(() => ({
      configured: true, state: "unavailable", error_code: `${entry.spec.codePrefix}_DOMAIN_UNAVAILABLE`, verified_tool_names: [], verified_tool_count: 0,
    }))));

    return server;
  } catch (error) {
    await server.close();
    throw error;
  }
}
