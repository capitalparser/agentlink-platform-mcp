/** pfv_* tools: read-only PF deal and PFV requirement aids forwarded to the PFV domain server. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { rewordedForGuide, TURN_ON_DRAFT_TOOLS } from "../toolset.js";
import { PFV_DOMAIN_SPEC, type PfvDomainClientLike } from "./bridge.js";
import { exampleObject, jsonObject, nullable, registerStdioDomainTools, text, type RegisteredStdioTools, type StdioToolDefinition } from "../stdio/tools.js";

// Descriptions follow one frame: when to use it, an example question, the inputs it needs, what it does not do.
// Longer rules (ID shapes, error locations, result states) live in docs/FUNDS_PFV_DOMAIN_BRIDGE.md.
const DEAL =
  "PF 사업 내용(pf-deal-input.v1). 꼭 필요한 칸: schema_version, deal_id, vehicle_type." +
  " vehicle_type(사업 주체)은 pfv, developer_corporation(시행법인), land_trust_project(토지신탁), other_spc, unknown 중 하나." +
  " 더 넣을 수 있는 칸: parties {party_id, roles}, cost_budget, tranches {tranche_id, repayment_rank, tranche_class, commitment_krw, lender_party_ids}." +
  " roles 목록에 쓸 값은 developer, contractor, lender, lender_agent, trustee, asset_manager, fund_administrator, guarantor, equity_investor, arranger, other이고," +
  " tranche_class는 senior, mezzanine, subordinated 중 하나." +
  " 칸이 빠졌다는 오류가 나오면 값을 지어내지 말고 사용자에게 알리세요." +
  " 번호는 PF-001, DEV-01 같은 내부 번호만 씁니다. 금액은 원 단위 숫자이고, 0은 정말 없을 때만 적습니다.";
const DRAWDOWN =
  "인출 점검 내용(pfv-loan-drawdown-precheck-input.v1). case.category_id는 construction, land, interest, fees, mixed, other 중 하나." +
  " 비율은 10000이 100%입니다. 더 넣을 수 있는 칸:" +
  " facility {commitment_krw, drawn_to_date_krw, availability_start_on, availability_end_on, drawdown_seq, min_drawdown_krw," +
  " draw_progress_tolerance_bp, construction_commitment_krw, construction_drawn_to_date_krw, notice_business_days};" +
  " progress {certified_progress_bp, planned_progress_bp, this_period_certified_krw, equity_required_krw, equity_paid_krw};" +
  " uses {use_construction_krw, use_land_krw, use_interest_krw, use_fees_krw, use_other_krw};" +
  " conditions {no_default_confirmed, representations_repeated, insurance_in_force, drawdown_notice_delivered," +
  " equity_injection_evidenced, trust_registration_done, building_permit_obtained, security_documents_executed," +
  " construction_commenced, completion_undertaking_in_force, progress_confirmed_by_supervisor, proceeds_to_controlled_account," +
  " construction_paid_to_contractor_directly};" +
  " evidence {doc_drawdown_request, doc_progress_certificate, doc_contractor_invoice, doc_payment_schedule," +
  " doc_previous_usage_report, doc_controlled_account_statement, doc_insurance_certificate, doc_equity_evidence," +
  " doc_officer_certificate}. conditions와 evidence의 값은 true, false 또는" +
  " {status: verified | unverified | conflict, value}.";
const MONITORING =
  "월간 보고 내용(pfv-project-monitoring-input.v1). 비율은 10000이 100%이고, 공정과 분양은 누적, 현금은 그달 금액입니다. 더 넣을 수 있는 칸:" +
  " total_sales_krw, total_units, opening_cash_balance_krw;" +
  " periods의 planned_presale_contracted_krw, presale_contracted_krw, presale_collected_krw, presale_units, inflow_equity_krw," +
  " inflow_loan_krw, inflow_presale_krw, inflow_other_krw, outflow_land_krw, outflow_construction_krw, outflow_interest_krw," +
  " outflow_fees_krw, outflow_other_krw, planned_inflow_krw, planned_outflow_krw;" +
  " covenants [{covenant_ref, metric (presale_rate_bp | collection_rate_bp | progress_bp | progress_gap_bp | cash_balance_krw)," +
  " bound (min | max), threshold_bp 또는 threshold_krw, test_month, clause_ref}];" +
  " deadlines {completion_due_on, completion_grace_days, completion_clause_ref, maturity_on, maturity_clause_ref, lender_report_day," +
  " lender_report_months_after, lender_report_clause_ref, last_report_submitted_month};" +
  " presale {regime (building_sale_act | housing_supply_rules | other | not_applicable | unknown), presale_started_on, protection," +
  " frame_progress_bp_at_start, construction_reported_before_start};" +
  " not_applicable에는 해당 없는 묶음(covenants | completion_due_on | maturity_on | lender_report_day).";

const searchShape = {
  query: text(200, 1).describe("찾을 낱말. 띄어 쓴 낱말이 모두 들어 있는 자료만 나옵니다."),
  limit: z.number().int().min(1).max(50).default(10),
};

export const PFV_TOOL_DEFINITIONS: readonly StdioToolDefinition[] = [
  { name: "status", kind: "guide", description:
    "부동산 PF와 프로젝트금융투자회사(PFV) 도구가 연결됐는지, 어떤 판인지 볼 때 씁니다. 예: 'PF 도구가 지금 켜져 있나요?' 입력은 없습니다. 판 번호와 도구 목록만 나오고 사업 내용은 점검하지 않습니다. 업무 순서는 pfv_get_workflow_guide에서 봅니다.", shape: {} },
  { name: "get_workflow_guide", kind: "guide", description:
    rewordedForGuide("부동산 PF 구조 검토, PFV 설립, 공사 기간 매월 업무, PFV 운영에서 무엇을 어떤 순서로 하는지 볼 때 씁니다. 예: 'PFV를 세우려면 무엇부터 준비하나요?' 꼭 필요한 입력은 없고, workflow_id를 넣으면 그 업무만 봅니다. 도구가 없다고 나온 단계는 사람이 직접 해야 합니다. 순서만 알려 주고 점검은 하지 않습니다.",
      "순서만 알려 주고 점검은 하지 않습니다.",
      `순서만 알려 주고 점검은 하지 않습니다. 결과에 나온 점검·계산 도구는 ${TURN_ON_DRAFT_TOOLS}로 켜야 부를 수 있습니다.`), shape: {
    workflow_id: nullable(text(80)).describe("업무 종류: pf.structure_review(구조 검토), pfv.establishment(설립), pf.construction_period(공사 기간 매월), pfv.operation(운영). 비우면 모두. 결과에 나온 도구 이름은 앞에 pfv_를 붙여 부릅니다."),
  } },
  { name: "check_pf_deal_completeness", kind: "draft", description:
    "부동산 PF 사업 자료를 받은 뒤 빠진 항목과 서로 맞지 않는 번호를 찾을 때 씁니다. 예: '이 PF 사업 자료로 검토를 시작해도 될 만큼 다 있나요?' 꼭 필요한 입력: deal에 사업 번호와 사업 주체. 당사자, 사업비, 대출 등 가진 자료도 함께 넣습니다. 계산은 pfv_compute_pf_deal_metrics를 씁니다. 빠진 항목이 있으면 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    deal: exampleObject("pfv_check_pf_deal_completeness", "deal", DEAL),
  } },
  { name: "compute_pf_deal_metrics", kind: "draft", description:
    "부동산 PF 사업의 총사업비, 자기자본 비율, 사업비 대비 대출 비율, 손익분기 분양률을 계산할 때 씁니다. 예: '이 사업에서 자기자본은 몇 퍼센트인가요?' 꼭 필요한 입력: deal에 사업 번호와 사업 주체. 계산하려면 사업비, 출자, 대출, 분양 수입도 넣습니다. 기간별 현금 흐름을 넣으면 수익률도 냅니다. 못 구한 값은 정상이 아니며, 사업성은 판단하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    deal: exampleObject("pfv_compute_pf_deal_metrics", "deal", DEAL),
    presale_rate_scenarios_bp: nullable(z.array(z.number().int()).max(50).describe("따져 볼 분양률 목록. 10000이 100%입니다.")),
    cash_flows: nullable(jsonObject("기간별 현금 흐름 {period_unit: month | quarter | year, amounts_krw: [금액]}")),
  } },
  { name: "build_repayment_waterfall", kind: "draft", description:
    "이번에 쓸 수 있는 돈을 비용, 선순위, 후순위 순서로 나눠 어디서 모자라는지 볼 때 씁니다. 예: '1,000원으로 신탁보수와 두 대출의 원리금을 순서대로 갚으면 얼마가 모자라나요?' 꼭 필요한 입력: request에 쓸 수 있는 돈, 대출별 순위, 이자, 원금. 낼 돈이 없으면 0을 적으세요. 비워 두면 모르는 값으로 봅니다. 실제 약정의 지급 순서와는 대조하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("pfv_build_repayment_waterfall", "request",
      "상환 내용(pf-repayment-waterfall-input.v1). 대출마다 interest_due_krw와 principal_due_krw를 모두 적습니다. 원금을 갚지 않는 달은 principal_due_krw에 0을 적습니다. 나누는 방식은 by_rank(순위대로) 또는 interest_first(이자 먼저)."),
  } },
  { name: "review_pf_structure", kind: "draft", description:
    "부동산 PF 사업에 누가 참여하고 어떤 신용보강, 책임준공 약속, 신탁이 있는지 표로 정리할 때 씁니다. 예: '이 PF에서 시공사와 신탁사가 무엇을 약속했나요?' 꼭 필요한 입력: deal에 사업 번호와 사업 주체. 표로 보려면 당사자, 대출, 신용보강, 책임준공, 신탁 내역도 넣습니다. 위험 등급은 매기지 않습니다. 표가 0건이면 문제가 없다는 뜻이 아니라 자료가 부족한 것입니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    deal: exampleObject("pfv_review_pf_structure", "deal", DEAL),
  } },
  { name: "check_pfv_requirement_inputs", kind: "draft", description:
    "프로젝트금융투자회사(PFV)가 배당 소득공제를 받기 위한 법령 요건마다 가진 자료가 조건과 맞는지 볼 때 씁니다. 예: '우리 PFV 자본금이 소득공제 요건에 맞나요?' 꼭 필요한 입력: request에 확인한 사실. PFV에 해당하는지, 공제를 받을 수 있는지는 판단하지 않습니다. 멈춤이나 정보 부족은 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("pfv_check_pfv_requirement_inputs", "request",
      "요건 점검 내용(pfv-requirement-input.v1). 꼭 필요한 칸이 더 있으니, 칸이 빠졌다는 오류가 나오면 값을 지어내지 말고 사용자에게 알리세요. 조세특례제한법 제104조의31과 시행령 제104조의28 기준입니다."),
  } },
  { name: "precheck_loan_drawdown", kind: "draft", description:
    "공사 중 PF 대출을 인출하겠다고 요청하기 전에 남은 한도, 인출 가능 기간, 공정률, 선행조건, 첨부 서류를 점검할 때 씁니다. 예: '이번 달 기성금을 대출로 받으려면 어떤 서류를 붙이나요?' 꼭 필요한 입력: request에 기준일과 건 정보(용도, 금액, 희망일). 멈춤이나 빈칸은 정상이 아닙니다. 인출해도 되는지는 판단하지 않습니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("pfv_precheck_loan_drawdown", "request", DRAWDOWN),
  } },
  { name: "build_project_monitoring_pack", kind: "draft", description:
    "공사와 분양이 진행되는 동안 매월 대출 기관에 낼 보고서 초안을 만들 때 씁니다. 계획과 실제의 차이, 분양률, 월말 잔액, 준공까지 남은 기간을 정리합니다. 예: '11월 공정이 계획보다 얼마나 늦었나요?' 꼭 필요한 입력: request에 기준일, 사업 번호, 보고 월, 월별 실적. 약정 위반인지는 판단하지 않습니다. 빈칸이 있으면 정상이 아닙니다. 이름이나 주민등록번호는 넣지 마세요.", shape: {
    request: exampleObject("pfv_build_project_monitoring_pack", "request", MONITORING),
    deal: nullable(jsonObject("선택. PF 사업 내용(pf-deal-input.v1). 분양 총액, 준공 기한, 만기를 여기서 가져옵니다.")),
    evidence: nullable(jsonObject("선택. 가진 자료 표시: doc_progress_report, doc_sales_status, doc_controlled_account_statement, doc_payment_ledger, doc_loan_agreement_covenants")),
  } },
  { name: "search_sources", kind: "guide", description:
    "프로젝트금융투자회사(PFV) 관련 법령 조문을 낱말로 찾을 때 씁니다. 예: 'PFV 최저 자본금을 정한 조문이 있나요?' 꼭 필요한 입력: 찾을 낱말(query). 조문 문장은 pfv_get_source_evidence로 읽습니다. 묶어 둔 자료만 찾으므로 0건은 그런 조문이 없다는 뜻이 아닙니다.", shape: searchShape },
  { name: "get_source_evidence", kind: "guide", description:
    "프로젝트금융투자회사(PFV) 관련 조문 하나의 실제 문장과 시행일, 출처 주소를 볼 때 씁니다. 예: '방금 찾은 조문을 그대로 보여 주세요.' 꼭 필요한 입력: item_id(pfv_search_sources 결과에 나온 번호). 보관해 둔 판의 문장이므로 지금 시행 중인 내용인지는 출처에서 확인하세요.", shape: {
    item_id: text(200, 1).describe("pfv_search_sources 결과의 자료 번호(source_id)나 발췌 번호(excerpt_id)"),
  } },
];

export function registerPfvDomainTools(server: McpServer, client: PfvDomainClientLike): RegisteredStdioTools {
  return registerStdioDomainTools(server, client, PFV_DOMAIN_SPEC, "pfv_", PFV_TOOL_DEFINITIONS);
}
