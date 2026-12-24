/** Verified AgentLink MCP server assembly. */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DomainStatus, TaxDomainClientLike } from "./domains/tax/bridge.js";
import { TaxDomainClient } from "./domains/tax/bridge.js";
import type { SubsidyDomainClientLike, SubsidyDomainStatus } from "./domains/subsidy/bridge.js";
import { SubsidyDomainClient, subsidyConfigFromEnv, subsidyDomainConfigured } from "./domains/subsidy/bridge.js";
import { registerTaxDomainTools } from "./domains/tax/tools.js";
import { registerSubsidyDomainTools } from "./domains/subsidy/tools.js";
import type { RndDomainClientLike, RndDomainStatus } from "./domains/rnd/bridge.js";
import { RndDomainClient, rndConfigFromEnv, rndDomainConfigured } from "./domains/rnd/bridge.js";
import { registerRndDomainTools } from "./domains/rnd/tools.js";
import type { PfvDomainClientLike, PfvDomainStatus } from "./domains/pfv/bridge.js";
import { PfvDomainClient, pfvConfigFromEnv, pfvDomainConfigured } from "./domains/pfv/bridge.js";
import { registerPfvDomainTools } from "./domains/pfv/tools.js";
import type { FundsDomainClientLike, FundsDomainStatus } from "./domains/funds/bridge.js";
import { FundsDomainClient, fundsConfigFromEnv, fundsDomainConfigured } from "./domains/funds/bridge.js";
import { registerFundsDomainTools } from "./domains/funds/tools.js";
import type { LaborHrDomainClientLike, LaborHrDomainStatus } from "./domains/labor-hr/bridge.js";
import { LaborHrDomainClient, laborHrConfigFromEnv, laborHrDomainConfigured } from "./domains/labor-hr/bridge.js";
import { registerLaborHrDomainTools } from "./domains/labor-hr/tools.js";
import { closedObject } from "./domains/input-errors.js";
import { StubDataProvider } from "./types/index.js";
import type { DataProvider } from "./types/index.js";
import { registerTaxTools } from "./tools/tax.js";
import { registerBusinessTools } from "./tools/business.js";
import { registerPublicDataTools } from "./tools/public-data.js";
import { registerLegalTools } from "./tools/legal.js";
import { registerDisasterTools } from "./tools/disaster.js";
import { z } from "zod";

export interface CreateServerOptions {
  /** Explicit provider exposes the legacy data tools. */
  provider?: DataProvider;
  /** Explicit demonstration opt-in for StubDataProvider tools. */
  demo?: boolean;
  taxDomainClient?: TaxDomainClientLike;
  subsidyDomainClient?: SubsidyDomainClientLike;
  /** Opt-in national R&D domain; otherwise enabled only by AGENTLINK_RND_MCP_* variables. */
  rndDomainClient?: RndDomainClientLike;
  /** Optional PFV domain; otherwise created only when AGENTLINK_PFV_MCP_* is set. */
  pfvDomainClient?: PfvDomainClientLike;
  /** Optional funds domain; otherwise created only when AGENTLINK_FUNDS_MCP_* is set. */
  fundsDomainClient?: FundsDomainClientLike;
  /** Optional labor-hr domain; otherwise created only when AGENTLINK_LABOR_HR_MCP_* is set. */
  laborHrDomainClient?: LaborHrDomainClientLike;
  /** Receives cleanup ownership before configured domain discovery begins. */
  onServerCreated?: (server: McpServer) => void;
}

function emptySubsidyStatus(): SubsidyDomainStatus {
  return { configured: false, state: "not_configured", verified_tool_names: [], verified_tool_count: 0 };
}

function emptyRndStatus(): RndDomainStatus {
  return { configured: false, state: "not_configured", verified_tool_names: [], verified_tool_count: 0 };
}

function notConfigured(): PfvDomainStatus & FundsDomainStatus & LaborHrDomainStatus {
  return { configured: false, state: "not_configured", verified_tool_names: [], verified_tool_count: 0 };
}

/** Build the server and expose cleanup ownership before configured domain discovery. */
export async function createServer(options: CreateServerOptions = {}): Promise<McpServer> {
  const server = new McpServer({ name: "agentlink-korea", version: "0.1.0" });
  const demo = options.demo === true || process.env.AGENTLINK_DEMO_TOOLS === "1";
  if (demo || options.provider) {
    const provider = options.provider ?? new StubDataProvider();
    registerTaxTools(server, provider);
    registerBusinessTools(server, provider);
    registerPublicDataTools(server, provider);
    registerLegalTools(server, provider);
    registerDisasterTools(server, provider);
  }

  const taxClient = options.taxDomainClient ?? new TaxDomainClient();
  const subsidyConfigured = options.subsidyDomainClient !== undefined || subsidyDomainConfigured();
  const subsidyClient = options.subsidyDomainClient ?? (subsidyConfigured ? new SubsidyDomainClient(subsidyConfigFromEnv()) : undefined);
  const pfvClient = options.pfvDomainClient ?? (pfvDomainConfigured() ? new PfvDomainClient(pfvConfigFromEnv()) : undefined);
  const fundsClient = options.fundsDomainClient ?? (fundsDomainConfigured() ? new FundsDomainClient(fundsConfigFromEnv()) : undefined);
  const laborHrClient = options.laborHrDomainClient ?? (laborHrDomainConfigured() ? new LaborHrDomainClient(laborHrConfigFromEnv()) : undefined);
  const taxTools = registerTaxDomainTools(server, taxClient);
  const subsidyTools = subsidyClient ? registerSubsidyDomainTools(server, subsidyClient) : undefined;
  const rndConfigured = options.rndDomainClient !== undefined || rndDomainConfigured();
  const rndClient = options.rndDomainClient ?? (rndConfigured ? new RndDomainClient(rndConfigFromEnv()) : undefined);
  const rndTools = rndClient ? registerRndDomainTools(server, rndClient) : undefined;
  const pfvTools = pfvClient ? registerPfvDomainTools(server, pfvClient) : undefined;
  const fundsTools = fundsClient ? registerFundsDomainTools(server, fundsClient) : undefined;
  const laborHrTools = laborHrClient ? registerLaborHrDomainTools(server, laborHrClient) : undefined;

  server.registerTool("agentlink_bridge_status", {
    description: "세무, 보조금, 연구개발, 인사노무, PFV, 펀드 도구 묶음이 각각 연결됐는지 볼 때 씁니다. 예: '왜 보조금 도구가 안 보이나요?' 꼭 필요한 입력은 없습니다. refresh를 true로 하면 끊긴 묶음을 다시 연결해 봅니다. 연결됐다는 것은 도구를 쓸 수 있다는 뜻일 뿐, 점검 결과가 정상이라는 뜻이 아닙니다.",
    inputSchema: closedObject({ refresh: z.boolean().optional().describe("true면 연결에 실패한 묶음을 다시 연결해 봅니다.") }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
    async ({ refresh }) => {
      if (refresh) {
        await Promise.all([
          taxClient.refresh(taxTools.contracts),
          ...(subsidyClient && subsidyTools ? [subsidyClient.refresh(subsidyTools.contracts)] : []),
          ...(rndClient && rndTools ? [rndClient.refresh(rndTools.contracts)] : []),
          ...(pfvClient && pfvTools ? [pfvClient.refresh(pfvTools.contracts)] : []),
          ...(fundsClient && fundsTools ? [fundsClient.refresh(fundsTools.contracts)] : []),
          ...(laborHrClient && laborHrTools ? [laborHrClient.refresh(laborHrTools.contracts)] : []),
        ]);
      }
      const status = {
        schema_version: "agentlink-bridge-status.v1",
        tax: taxClient.getStatus(),
        subsidy: subsidyClient?.getStatus() ?? emptySubsidyStatus(),
        rnd: rndClient?.getStatus() ?? emptyRndStatus(),
        pfv: pfvClient?.getStatus() ?? notConfigured(),
        funds: fundsClient?.getStatus() ?? notConfigured(),
        labor_hr: laborHrClient?.getStatus() ?? notConfigured(),
      };
      return { content: [{ type: "text" as const, text: JSON.stringify(status) }], structuredContent: status };
    });

  const prevOnClose = server.server.onclose;
  let closing = false;
  let domainClosePromise: Promise<void> | undefined;
  const closeDomainClients = (): Promise<void> => {
    closing = true;
    if (!domainClosePromise) {
      domainClosePromise = Promise.allSettled([
        Promise.resolve().then(() => taxClient.close()),
        ...(subsidyClient ? [Promise.resolve().then(() => subsidyClient.close())] : []),
        ...(rndClient ? [Promise.resolve().then(() => rndClient.close())] : []),
        ...(pfvClient ? [Promise.resolve().then(() => pfvClient.close())] : []),
        ...(fundsClient ? [Promise.resolve().then(() => fundsClient.close())] : []),
        ...(laborHrClient ? [Promise.resolve().then(() => laborHrClient.close())] : []),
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

    await Promise.all([
      taxClient.initialize(taxTools.contracts).catch(() => ({
        configured: true, state: "unavailable", error_code: "TAX_DOMAIN_UNAVAILABLE", verified_tool_names: [], verified_tool_count: 0,
      } satisfies DomainStatus)),
      ...(subsidyClient && subsidyTools ? [subsidyClient.initialize(subsidyTools.contracts).catch(() => ({
        configured: true, state: "unavailable", error_code: "SUBSIDY_DOMAIN_UNAVAILABLE", verified_tool_names: [], verified_tool_count: 0,
      } satisfies SubsidyDomainStatus))] : []),
      ...(rndClient && rndTools ? [rndClient.initialize(rndTools.contracts).catch(() => ({
        configured: true, state: "unavailable", error_code: "RND_DOMAIN_UNAVAILABLE", verified_tool_names: [], verified_tool_count: 0,
      } satisfies RndDomainStatus))] : []),
      ...(pfvClient && pfvTools ? [pfvClient.initialize(pfvTools.contracts).catch(() => ({
        configured: true, state: "unavailable", error_code: "PFV_DOMAIN_UNAVAILABLE", verified_tool_names: [], verified_tool_count: 0,
      } satisfies PfvDomainStatus))] : []),
      ...(fundsClient && fundsTools ? [fundsClient.initialize(fundsTools.contracts).catch(() => ({
        configured: true, state: "unavailable", error_code: "FUNDS_DOMAIN_UNAVAILABLE", verified_tool_names: [], verified_tool_count: 0,
      } satisfies FundsDomainStatus))] : []),
      ...(laborHrClient && laborHrTools ? [laborHrClient.initialize(laborHrTools.contracts).catch(() => ({
        configured: true, state: "unavailable", error_code: "LABOR_HR_DOMAIN_UNAVAILABLE", verified_tool_names: [], verified_tool_count: 0,
      } satisfies LaborHrDomainStatus))] : []),
    ]);

    return server;
  } catch (error) {
    await server.close();
    throw error;
  }
}
