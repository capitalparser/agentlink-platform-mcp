/**
 * The one list of domains. Add a domain here (its spec lives in its own bridge.ts, its tools in its own
 * tools.ts); server.ts only walks this list. The order is the order of tool registration, of tools/list
 * and of the rows in agentlink_bridge_status, so it must not be reshuffled.
 */

import type { McpServer, RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolContract } from "./discovery.js";
import type { StdioDomainClientLike, StdioDomainSpec } from "./stdio/client.js";
import { TAX_DOMAIN_SPEC, TaxDomainClient, type TaxDomainClientLike } from "./tax/bridge.js";
import { registerTaxDomainTools } from "./tax/tools.js";
import { SUBSIDY_DOMAIN_SPEC, SubsidyDomainClient, subsidyDomainConfigured, type SubsidyDomainClientLike } from "./subsidy/bridge.js";
import { registerSubsidyDomainTools } from "./subsidy/tools.js";
import { RND_DOMAIN_SPEC, RndDomainClient, rndDomainConfigured, type RndDomainClientLike } from "./rnd/bridge.js";
import { registerRndDomainTools } from "./rnd/tools.js";
import { PFV_DOMAIN_SPEC, PfvDomainClient, pfvDomainConfigured, type PfvDomainClientLike } from "./pfv/bridge.js";
import { registerPfvDomainTools } from "./pfv/tools.js";
import { FUNDS_DOMAIN_SPEC, FundsDomainClient, fundsDomainConfigured, type FundsDomainClientLike } from "./funds/bridge.js";
import { registerFundsDomainTools } from "./funds/tools.js";
import { LABOR_HR_DOMAIN_SPEC, LaborHrDomainClient, laborHrDomainConfigured, type LaborHrDomainClientLike } from "./labor-hr/bridge.js";
import { registerLaborHrDomainTools } from "./labor-hr/tools.js";
import { ACCOUNTING_DOMAIN_SPEC, AccountingDomainClient, accountingDomainConfigured, type AccountingDomainClientLike } from "./accounting/bridge.js";
import { registerAccountingDomainTools } from "./accounting/tools.js";
import { DISCLOSURE_DOMAIN_SPEC, DisclosureDomainClient, disclosureDomainConfigured, type DisclosureDomainClientLike } from "./disclosure/bridge.js";
import { registerDisclosureDomainTools } from "./disclosure/tools.js";
import { LAW_DOMAIN_SPEC, LawDomainClient, lawDomainConfigured, type LawDomainClientLike } from "./law/bridge.js";
import { registerLawDomainTools } from "./law/tools.js";
import { DEAL_DOMAIN_SPEC, DealDomainClient, dealDomainConfigured, type DealDomainClientLike } from "./deal/bridge.js";
import { registerDealDomainTools } from "./deal/tools.js";
import { NONPROFIT_DOMAIN_SPEC, NonprofitDomainClient, nonprofitDomainConfigured, type NonprofitDomainClientLike } from "./nonprofit/bridge.js";
import { registerNonprofitDomainTools } from "./nonprofit/tools.js";
import { FINANCE_DOMAIN_SPEC, FinanceDomainClient, financeDomainConfigured, type FinanceDomainClientLike } from "./finance/bridge.js";
import { registerFinanceDomainTools } from "./finance/tools.js";
import { TRADE_DOMAIN_SPEC, TradeDomainClient, tradeDomainConfigured, type TradeDomainClientLike } from "./trade/bridge.js";
import { registerTradeDomainTools } from "./trade/tools.js";

/** Clients a caller of createServer may inject, one per domain. */
export interface DomainClientOptions {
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
  /** Optional accounting domain; otherwise created only when AGENTLINK_ACCOUNTING_MCP_* is set. */
  accountingDomainClient?: AccountingDomainClientLike;
  /** Optional disclosure domain; otherwise created only when AGENTLINK_DISCLOSURE_MCP_* is set. */
  disclosureDomainClient?: DisclosureDomainClientLike;
  /** Optional law domain; otherwise created only when AGENTLINK_LAW_MCP_* is set. */
  lawDomainClient?: LawDomainClientLike;
  /** Optional deal and corporate law domain; otherwise created only when AGENTLINK_DEAL_MCP_* is set. */
  dealDomainClient?: DealDomainClientLike;
  /** Optional nonprofit and public audit domain; otherwise created only when AGENTLINK_NONPROFIT_MCP_* is set. */
  nonprofitDomainClient?: NonprofitDomainClientLike;
  /** Optional foreign exchange domain; otherwise created only when AGENTLINK_FINANCE_MCP_* is set. */
  financeDomainClient?: FinanceDomainClientLike;
  /** Optional trade regulation domain; otherwise created only when AGENTLINK_TRADE_MCP_* is set. */
  tradeDomainClient?: TradeDomainClientLike;
}

export type AnyDomainClient = StdioDomainClientLike<string>;

/** What a domain's registration returns: one handle per contract, in the same order. */
export interface RegisteredDomainTools {
  contracts: readonly ToolContract[];
  handles: readonly RegisteredTool[];
}

export interface DomainEntry {
  /** Row name in agentlink_bridge_status. */
  statusKey: string;
  /** createServer option that injects a client for this domain. */
  optionKey: keyof DomainClientOptions;
  /** One line of the server instructions: which guide tools to start with. At most GUIDANCE_MAX_CHARS characters. */
  guidance: string;
  /** Connection description; its codePrefix names the <PREFIX>_DOMAIN_* error codes. */
  spec: StdioDomainSpec<string>;
  /** True for a domain that is always created (tax). The others are created only when their variables are set. */
  alwaysOn?: true;
  /** Whether the environment turns the domain on. */
  configured(): boolean;
  /** Client built from the environment. */
  createClient(): AnyDomainClient;
  /** Registers the domain's public tools (hidden until verified) and returns their contracts and handles. */
  registerTools(server: McpServer, client: AnyDomainClient): RegisteredDomainTools;
}

/** Checks one declaration against its own client type, then stores it under the common one. */
function domain<C>(entry: Omit<DomainEntry, "createClient" | "registerTools"> & {
  createClient(): C;
  registerTools(server: McpServer, client: C): RegisteredDomainTools;
}): DomainEntry {
  return entry as unknown as DomainEntry;
}

export const DOMAIN_REGISTRY: readonly DomainEntry[] = [
  domain<TaxDomainClientLike>({
    statusKey: "tax", optionKey: "taxDomainClient", spec: TAX_DOMAIN_SPEC, alwaysOn: true,
    guidance: "세무: tax_route_question으로 업무를 찾고, tax_answer_practitioner_question에 질문을 넣습니다.",
    configured: () => true, createClient: () => new TaxDomainClient(), registerTools: registerTaxDomainTools,
  }),
  domain<SubsidyDomainClientLike>({
    statusKey: "subsidy", optionKey: "subsidyDomainClient", spec: SUBSIDY_DOMAIN_SPEC,
    guidance: "보조금: subsidy_search_rules로 규칙을, subsidy_search_agency_rules로 부처별 지침을 찾습니다.",
    configured: () => subsidyDomainConfigured(), createClient: () => new SubsidyDomainClient(), registerTools: registerSubsidyDomainTools,
  }),
  domain<RndDomainClientLike>({
    statusKey: "rnd", optionKey: "rndDomainClient", spec: RND_DOMAIN_SPEC,
    guidance: "국가연구개발: rnd_search_rules로 규칙을, rnd_search_agency_rules로 부처별 규정을 찾습니다.",
    configured: () => rndDomainConfigured(), createClient: () => new RndDomainClient(), registerTools: registerRndDomainTools,
  }),
  domain<PfvDomainClientLike>({
    statusKey: "pfv", optionKey: "pfvDomainClient", spec: PFV_DOMAIN_SPEC,
    guidance: "PF와 PFV: pfv_search_sources로 조문을, pfv_get_workflow_guide로 업무 순서를 찾습니다.",
    configured: () => pfvDomainConfigured(), createClient: () => new PfvDomainClient(), registerTools: registerPfvDomainTools,
  }),
  domain<FundsDomainClientLike>({
    statusKey: "funds", optionKey: "fundsDomainClient", spec: FUNDS_DOMAIN_SPEC,
    guidance: "펀드 회계와 감사: funds_search_sources로 조문을, funds_list_audit_points로 확인할 점을 찾습니다.",
    configured: () => fundsDomainConfigured(), createClient: () => new FundsDomainClient(), registerTools: registerFundsDomainTools,
  }),
  domain<LaborHrDomainClientLike>({
    statusKey: "labor_hr", optionKey: "laborHrDomainClient", spec: LABOR_HR_DOMAIN_SPEC,
    guidance: "인사노무: labor_search_rules로 규칙을, labor_list_labor_hr_workflows로 업무를 찾습니다.",
    configured: () => laborHrDomainConfigured(), createClient: () => new LaborHrDomainClient(), registerTools: registerLaborHrDomainTools,
  }),
  domain<AccountingDomainClientLike>({
    statusKey: "accounting", optionKey: "accountingDomainClient", spec: ACCOUNTING_DOMAIN_SPEC,
    guidance: "회계와 감사: accounting_search_external_audit_rules로 외부감사 규칙을 찾습니다.",
    configured: () => accountingDomainConfigured(), createClient: () => new AccountingDomainClient(), registerTools: registerAccountingDomainTools,
  }),
  domain<DisclosureDomainClientLike>({
    statusKey: "disclosure", optionKey: "disclosureDomainClient", spec: DISCLOSURE_DOMAIN_SPEC,
    guidance: "공시: disclosure_search_disclosure_rules로 보고 요건과 기한을 찾습니다.",
    configured: () => disclosureDomainConfigured(), createClient: () => new DisclosureDomainClient(), registerTools: registerDisclosureDomainTools,
  }),
  domain<LawDomainClientLike>({
    statusKey: "law", optionKey: "lawDomainClient", spec: LAW_DOMAIN_SPEC,
    guidance: "조문: law_get_article_relations로 이어진 조문, law_get_article_later_editions로 개정을 봅니다.",
    configured: () => lawDomainConfigured(), createClient: () => new LawDomainClient(), registerTools: registerLawDomainTools,
  }),
  domain<DealDomainClientLike>({
    statusKey: "deal", optionKey: "dealDomainClient", spec: DEAL_DOMAIN_SPEC,
    guidance: "딜과 기업법: deal_find_deal_rules로 합병, 분할, 영업양수도, 기업결합 신고 규칙을 찾습니다.",
    configured: () => dealDomainConfigured(), createClient: () => new DealDomainClient(), registerTools: registerDealDomainTools,
  }),
  domain<NonprofitDomainClientLike>({
    statusKey: "nonprofit", optionKey: "nonprofitDomainClient", spec: NONPROFIT_DOMAIN_SPEC,
    guidance: "비영리와 공공 감사: nonprofit_find_audit_duty_rule로 외부감사법 밖의 감사 의무를 찾습니다.",
    configured: () => nonprofitDomainConfigured(), createClient: () => new NonprofitDomainClient(), registerTools: registerNonprofitDomainTools,
  }),
  domain<FinanceDomainClientLike>({
    statusKey: "finance", optionKey: "financeDomainClient", spec: FINANCE_DOMAIN_SPEC,
    guidance: "외국환: finance_find_finance_rules로 해외 송금, 차입, 투자의 신고와 보고 규칙을 찾습니다.",
    configured: () => financeDomainConfigured(), createClient: () => new FinanceDomainClient(), registerTools: registerFinanceDomainTools,
  }),
  domain<TradeDomainClientLike>({
    statusKey: "trade", optionKey: "tradeDomainClient", spec: TRADE_DOMAIN_SPEC,
    guidance: "거래 규제: trade_find_trade_rules로 하도급, 약관, 전자상거래 규칙을 찾습니다.",
    configured: () => tradeDomainConfigured(), createClient: () => new TradeDomainClient(), registerTools: registerTradeDomainTools,
  }),
];
