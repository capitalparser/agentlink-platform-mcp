// What the tool descriptions must keep saying: limits, when a result is not normal, which tool comes next, and which inputs exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { replayEnv, startUpper } from './fixtures/upper.mjs';
import { DOMAINS, domainContracts } from './fixtures/contracts.mjs';
import { CHOICES, VAT_EVIDENCE_STATES, DEAL_CODES, DEAL_FIELDS, DEAL_TOOLS, DESCRIBED, REQUIRED_WORDING, at, describedPaths, names, requiredSentence, words } from './fixtures/described-inputs.mjs';

const COMPATIBILITY = JSON.parse(readFileSync(new URL('../fixtures/consumer-v1/compatibility.json', import.meta.url), 'utf8'));
const omitted = (domain) => ({ omit: domainContracts(domain, McpServer).contracts
  .filter(({ publicName }) => (COMPATIBILITY.domains[domain].not_provided_by_this_build ?? []).includes(publicName)).map(({ domainName }) => domainName) });
let listed;
async function tools(t) {
  listed ??= new Map((await (await startUpper(t, replayEnv(t, Object.fromEntries(DOMAINS.map((domain) => [domain, omitted(domain)]))).env)).tools())
    .map((tool) => [tool.name, tool]));
  return listed;
}

const HALT = '멈춤이나 정보 부족은 정상이 아닙니다.';
const TAX_DRAFT = '세무사 검토 전 초안입니다.';
const LABOR_DRAFT = '사람 검토용 초안입니다.';
const UNREVIEWED = '모든 규칙은 사람 확인 전이라 그대로 판단에 쓰면 안 됩니다.';
const AGENCY_SEARCH = ['0건은 규정이 없다는 뜻이 아닙니다.', '어느 규정이 적용되는지는 정하지 않습니다.'];
const AGENCY_COMPARE = ['못 찾은 부처도 규정이 없다는 뜻이 아닙니다.'];
const AGENCY_GET = ['사람이 확인하기 전 자료이니 원문과 대조하세요.'];
/** Tool -> sentences its description must contain. */
const SAYS = {
  tax_plan_work: [HALT, TAX_DRAFT, '세율 구분 general은 사용자가 확인한 때만 넣으세요.'],
  tax_answer_practitioner_question: [HALT, TAX_DRAFT, '세율 구분 general은 사용자가 확인한 때만 넣으세요.'],
  tax_create_draft_bundle: [TAX_DRAFT, '세액 계산, 저장, 신고는 하지 않습니다.'],
  tax_build_tax_calendar: [HALT, TAX_DRAFT, '휴업이나 폐업을 모르면 비워 두세요.'],
  tax_prepare_vat_return_worksheet: [HALT, TAX_DRAFT, '낼 세액은 초안일 뿐이며 제출하지 않습니다.'],
  tax_search_tribunal_cases: ['이길 가능성을 뜻하지 않습니다.'],
  tax_calculate_tax: ['모르는 값은 지어내지 말고 비우세요.', '전문가 검토 전입니다.'],
  tax_check_tax_requirements: ['모름이 있으면 결론을 내지 않습니다.', '전문가 검토 전입니다.'],
  tax_list_workflows: ['세액 계산은 원천징수 업무만 되고 나머지는 준비 안내입니다.'],
  tax_get_law_article: ['as_of를 빼면 오늘 시행 중인 문장이고, 다른 날 기준이면 as_of에 그날을 넣으세요. 결과의 시행일을 확인하세요.'],
  tax_verify_citations: ['gate가 pass가 아니면 통과가 아닙니다.'],
  tax_search_law: ['0건은 그런 법령이 없다는 뜻이 아닙니다.'],
  tax_search_interpretations: ['0건은 사례가 없다는 뜻이 아닙니다.'],
  tax_get_interpretation: ['우리 경우에 맞는지는 판단하지 않습니다.'],
  tax_search_forms: ['0건은 그런 서식이 없다는 뜻이 아닙니다.'],
  tax_find_office: ['0건은 맡는 세무서가 없다는 뜻이 아닙니다.'],
  tax_list_holidays: ['조회하지 못한 것은 쉬는 날이 없다는 뜻이 아닙니다.'],
  subsidy_search_sources: ['없다는 뜻이 아닙니다.'], subsidy_list_programs: ['0건은 그런 사업이 없다는 뜻이 아닙니다.'],
  subsidy_list_review_queue: ['0건은 모든 자료가 확인됐다는 뜻이 아닙니다.'], subsidy_list_review_tasks: ['0건은 검토가 끝났다는 뜻이 아닙니다.'],
  subsidy_get_rule: [UNREVIEWED], subsidy_search_rules: [UNREVIEWED, '규칙이 없다는 뜻이 아닙니다.'],
  subsidy_get_source_evidence: ['0건은 그런 조문이 없다는 뜻이 아닙니다.'], subsidy_query_edition_history: ['0건은 없다는 뜻이 아니고'],
  subsidy_search_agency_rules: AGENCY_SEARCH, subsidy_compare_agency_rules: AGENCY_COMPARE, subsidy_get_agency_rule: AGENCY_GET,
  subsidy_check_workflow_readiness: ['모두 있다고 나와도 제출해도 된다는 뜻은 아닙니다.'],
  subsidy_build_verification_report: ['빠진 항목이 있으면 정상이 아닙니다.'],
  subsidy_precheck_subsidy_expense: ['멈춤은 정상이 아니며, 비용 인정은 판단하지 않습니다.'],
  subsidy_reconcile_workflow_finances: ['자료가 0건이거나 일부면 차이가 없어도 정상이 아닙니다.'],
  subsidy_review_settlement_finances: ['반납액을 확정하지 않습니다.', '빈 자료는 정상이 아닙니다.'],
  rnd_search_sources: ['없다는 뜻이 아닙니다.'], rnd_list_programs: ['0건은 그런 사업이 없다는 뜻이 아닙니다.'],
  rnd_list_review_queue: ['0건은 모든 자료가 확인됐다는 뜻이 아닙니다.'], rnd_list_review_tasks: ['0건은 검토가 끝났다는 뜻이 아닙니다.'],
  rnd_get_rule: [UNREVIEWED], rnd_search_rules: [UNREVIEWED, '규칙이 없다는 뜻이 아닙니다.'],
  rnd_get_source_evidence: ['0건은 그런 내용이 없다는 뜻이 아닙니다.'],
  rnd_search_agency_rules: AGENCY_SEARCH, rnd_compare_agency_rules: AGENCY_COMPARE, rnd_get_agency_rule: AGENCY_GET,
  rnd_review_settlement_finances: ['반납액을 확정하지 않습니다.', '지출 0건은 정상이 아닙니다.'],
  rnd_precheck_equipment_purchase: ['멈춤은 정상이 아니며, 사도 되는지는 판단하지 않습니다.'],
  rnd_precheck_rnd_expense: [HALT, '비용 인정 여부는 판단하지 않습니다.'],
  rnd_review_researcher_payroll: ['멈춤이나 연구원 0명은 정상이 아닙니다.'],
  pfv_check_pf_deal_completeness: ['빠진 항목이 있으면 정상이 아닙니다.'],
  pfv_compute_pf_deal_metrics: ['못 구한 값은 정상이 아니며, 사업성은 판단하지 않습니다.'],
  pfv_build_repayment_waterfall: ['비워 두면 모르는 값으로 봅니다.'],
  pfv_review_pf_structure: ['표가 0건이면 문제가 없다는 뜻이 아니라 자료가 부족한 것입니다.'],
  pfv_check_pfv_requirement_inputs: [HALT, '공제를 받을 수 있는지는 판단하지 않습니다.'],
  pfv_precheck_loan_drawdown: ['멈춤이나 빈칸은 정상이 아닙니다.', '인출해도 되는지는 판단하지 않습니다.'],
  pfv_build_project_monitoring_pack: ['약정 위반인지는 판단하지 않습니다.', '빈칸이 있으면 정상이 아닙니다.'],
  pfv_search_sources: ['0건은 그런 조문이 없다는 뜻이 아닙니다.'], funds_search_sources: ['0건은 그런 조문이 없다는 뜻이 아닙니다.'],
  funds_review_fund_consolidation_inputs: [HALT, '연결해야 하는지는 결론 내지 않습니다.'],
  funds_reconcile_fund_valuation: [HALT, '평가액이 적정한지는 판단하지 않습니다.'],
  funds_list_impairment_indicators: ['신호 0건은 손상이 없다는 뜻이 아닙니다.', '손상 여부나 손실 금액은 정하지 않습니다.'],
  labor_check_payroll_facts: ['0건은 정상이 아닙니다.'],
  labor_prepare_social_insurance_report: [HALT, LABOR_DRAFT], labor_prepare_severance_leave_workpaper: [HALT, LABOR_DRAFT],
  labor_review_pay_components: [HALT, LABOR_DRAFT, '위반 여부는 판정하지 않습니다.'],
  labor_prepare_labor_audit_workpaper: [HALT, LABOR_DRAFT], labor_draft_employment_contract: [HALT, LABOR_DRAFT],
  labor_build_onboarding_offboarding_checklist: [HALT, LABOR_DRAFT], labor_draft_pay_statements: [HALT, LABOR_DRAFT],
  funds_search_fund_rules: ['0건은 의무가 없다는 뜻이 아닙니다.', '우리 펀드가 해당하는지는 정하지 않습니다.'],
  funds_search_fund_standards: ['0건은 기준이 없다는 뜻이 아닙니다.'],
  accounting_search_accounting_standards: ['기준서 본문은 없으며 0건은 기준이 없다는 뜻이 아닙니다.'],
  accounting_search_external_audit_rules: ['회사가 대상인지는 정하지 않습니다.'], accounting_get_external_audit_rule: ['회사가 대상인지는 정하지 않습니다.'],
  disclosure_search_disclosure_rules: ['거래소 규정은 없습니다. 0건은 의무가 없다는 뜻이 아닙니다.'],
  disclosure_search_disclosure_standards: ['0건은 기준이 없다는 뜻이 아닙니다.'],
  disclosure_list_disclosure_figures: ['2차 자료에서 옮긴 값이라 원문 확인이 필요합니다.'],
  disclosure_summarize_market_action_history: ['0건은 이력이나 문제가 없다는 뜻이 아닙니다.'],
  disclosure_calculate_inquiry_reply_deadline: ['확정 전에 거래소 규정을 확인하세요.'],
  disclosure_build_exchange_disclosure_calendar: ['해당하는지는 정하지 않고 넣은 대로 씁니다.'],
  law_get_article_relations: ['확인 못 함은 없다는 뜻이 아닙니다.'], law_get_article_later_editions: ['확인 못 함은 바뀌지 않는다는 뜻이 아닙니다.'],
  accounting_find_audit_compliance_rules: ['0건은 의무가 없다는 뜻이 아닙니다.'], accounting_check_audit_requirement: ['모름은 문제가 없다는 뜻이 아닙니다.'],
  deal_find_deal_rules: ['0건은 의무가 없다는 뜻이 아닙니다.'], deal_check_deal_requirement: ['모름은 충족이 아닙니다.'], deal_plan_due_diligence: ['실사 결과나 의견이 아닙니다.'],
  finance_find_finance_rules: ['0건은 의무가 없다는 뜻이 아닙니다.'], trade_find_trade_rules: ['위반인지는 판정하지 않습니다.', '0건은 의무가 없다는 뜻이 아닙니다.'],
  nonprofit_find_audit_duty_rule: ['0건은 의무가 없다는 뜻이 아닙니다.'], nonprofit_check_audit_duty: ['모름은 대상이 아니라는 뜻이 아닙니다.'],
  nonprofit_calculate_diagnosed_capital: ['분류와 증빙은 판단하지 않습니다.'],
  agentlink_bridge_status: ['점검 결과가 정상이라는 뜻이 아닙니다.'],
};
// The example says regular, so the wording must stop a client from copying it for someone else.
const EMPLOYMENT = [
  '고용 형태(employment_type)는 사용자가 말한 것만 적습니다. regular는 기간을 정하지 않은 고용입니다.',
  '다른 형태이거나 모르면 regular로 적지 말고, 값을 지어내지 말고 사용자에게 알리세요.',
];
/** "tool.input" -> sentences its input description must contain. */
const INPUT_SAYS = {
  'tax_build_tax_calendar.profile': ['그해 휴업, 폐업, 사업 변경이 있으면 true, 없다고 확인했으면 false이고, 모르면 뺍니다.'],
  'tax_get_law_article.include_addenda': ['부칙 0건은 partial, 조회 실패는 stopped이며 부칙이 없다는 뜻이 아닙니다.'],
  'tax_plan_work.matter': ['짐작하지 말고 사용자가 확인한 것만 넣고, 모르는 값은 비워 두면 되묻습니다.'],
  'tax_prepare_vat_return_worksheet.request': ['true, provided, verified만 가진 자료로 봅니다.'],
  'rnd_get_workflow_guide.workflow_id': ['결과에 나온 도구 이름은 앞에 rnd_를 붙이고'],
  'labor_check_payroll_facts.document': ['확인 전이면 이 도구를 부르지 마세요.'],
  'labor_prepare_social_insurance_report.payment_facts': ['확인 전이면 이 도구를 부르지 마세요.'],
  'labor_draft_pay_statements.payment_facts': ['확인 전이면 이 도구를 부르지 마세요.'],
  'labor_prepare_severance_leave_workpaper.request': ['확인하지 않았으면 unknown입니다.'],
  'labor_draft_employment_contract.request': EMPLOYMENT,
  'labor_build_onboarding_offboarding_checklist.request': EMPLOYMENT,
  'pfv_check_pfv_requirement_inputs.request': ['값을 지어내지 말고 사용자에게 알리세요.'],
};
/** Tools that need a key, and what the key is for. No other tool may say so. */
const KEYS = {
  '법령 조회 인증키가 필요합니다.': ['tax_search_law', 'tax_get_law_article', 'tax_search_interpretations', 'tax_get_tribunal_decision', 'tax_get_interpretation', 'tax_search_forms', 'tax_verify_citations'],
  ' 조회 인증키가 필요합니다.': ['tax_check_business_status', 'tax_list_holidays', 'tax_get_schedule', 'tax_find_office', 'disclosure_summarize_market_action_history'],
  '금액 계산에는 법령 조회 인증키가 필요합니다.': ['tax_plan_work'],
};
// Input names and choices that begin like a tool name.
const FIELDS = new Set(['rnd_burden', 'tax_invoice_or_card_slip', 'subsidy_management_act', 'law_name', 'law_id', 'deal_id', 'deal_type', 'finance_lease']);
/** Tool -> the other tools its description sends the reader to. */
const GUIDES = {
  tax_get_workflow_contract: ['tax_list_workflows'],
  tax_answer_practitioner_question: ['tax_plan_work'],
  tax_export_rule_cards: ['tax_list_rule_cards'],
  tax_list_rule_cards: ['tax_list_practice_cards', 'tax_list_workflows'],
  tax_search_law: ['tax_get_law_article'],
  tax_get_law_article: ['tax_search_law'],
  tax_list_practice_cards: ['tax_list_rule_cards', 'tax_list_workflows'],
  tax_list_holidays: ['tax_build_tax_calendar'],
  tax_get_schedule: ['tax_build_tax_calendar'],
  tax_get_tribunal_decision: ['tax_search_interpretations'],
  tax_get_interpretation: ['tax_search_interpretations'],
  tax_search_forms: ['tax_get_form_field_tips', 'tax_list_form_guides'],
  tax_list_form_guides: ['tax_get_form_field_tips'],
  tax_get_form_field_tips: ['tax_list_form_guides'],
  subsidy_status: ['subsidy_precheck_subsidy_expense', 'subsidy_reconcile_workflow_finances', 'subsidy_review_settlement_finances'],
  subsidy_search_sources: ['subsidy_get_source_evidence', 'subsidy_query_edition_history', 'subsidy_search_rules'],
  subsidy_get_source: ['subsidy_get_source_evidence', 'subsidy_search_sources'],
  subsidy_list_review_queue: ['subsidy_list_review_tasks'],
  subsidy_get_rule: ['subsidy_search_rules'],
  subsidy_get_source_evidence: ['subsidy_search_sources'],
  subsidy_list_review_tasks: ['subsidy_list_review_queue'],
  subsidy_get_workflow_guide: ['subsidy_check_workflow_readiness'],
  subsidy_check_workflow_readiness: ['subsidy_get_workflow_guide'],
  subsidy_precheck_subsidy_expense: ['rnd_precheck_rnd_expense'],
  subsidy_reconcile_workflow_finances: ['subsidy_review_settlement_finances'],
  subsidy_get_agency_rule: ['subsidy_search_agency_rules'],
  rnd_get_agency_rule: ['rnd_search_agency_rules'],
  rnd_status: ['rnd_get_workflow_guide'],
  rnd_search_sources: ['rnd_search_rules'],
  rnd_get_source: ['rnd_search_sources'],
  rnd_list_review_queue: ['rnd_list_review_tasks'],
  rnd_get_rule: ['rnd_search_rules'],
  rnd_get_source_evidence: ['rnd_get_rule', 'rnd_search_sources'],
  rnd_list_review_tasks: ['rnd_list_review_queue'],
  pfv_status: ['pfv_get_workflow_guide'],
  pfv_check_pf_deal_completeness: ['pfv_compute_pf_deal_metrics'],
  pfv_search_sources: ['pfv_get_source_evidence'],
  pfv_get_source_evidence: ['pfv_search_sources'],
  funds_status: ['funds_get_workflow_guide'],
  funds_search_sources: ['funds_get_source_evidence'],
  funds_get_source_evidence: ['funds_search_sources'],
  labor_health: ['labor_list_labor_hr_workflows'],
  labor_list_labor_hr_workflows: ['labor_get_workflow_contract'],
  labor_get_workflow_contract: ['labor_list_labor_hr_workflows'],
  labor_check_payroll_facts: ['labor_review_pay_components'],
  labor_prepare_labor_audit_workpaper: ['labor_prepare_severance_leave_workpaper'],
  accounting_search_external_audit_rules: ['accounting_get_external_audit_rule'],
  accounting_get_external_audit_rule: ['accounting_search_external_audit_rules'],
};

test('descriptions keep the sentences that stop a result from being read as normal, final or reviewed', async (t) => {
  const all = await tools(t);
  const missing = [];
  for (const [name, sentences] of Object.entries(SAYS)) {
    for (const sentence of sentences) if (!all.get(name)?.description.includes(sentence)) missing.push(`${name}: ${sentence}`);
  }
  for (const [key, sentences] of Object.entries(INPUT_SAYS)) {
    const [name, input] = key.split('.');
    for (const sentence of sentences) if (!all.get(name)?.inputSchema.properties[input]?.description.includes(sentence)) missing.push(`${key}: ${sentence}`);
  }
  assert.deepEqual(missing, []);
  for (const tool of all.values()) assert.doesNotMatch(JSON.stringify(tool), /사람이 확인함|확인이 끝난 규칙/, `${tool.name} must not claim a review`);
});

test('exactly the tools that need a key say so', async (t) => {
  const all = await tools(t);
  const expected = Object.entries(KEYS).flatMap(([sentence, owners]) => owners.map((name) => [name, sentence]));
  for (const [name, sentence] of expected) assert.ok(all.get(name).description.includes(sentence), `${name}: ${sentence}`);
  const saying = [...all.values()].filter((tool) => tool.description.includes('인증키가 필요합니다')).map((tool) => tool.name).sort();
  assert.deepEqual(saying, expected.map(([name]) => name).sort());
});

test('descriptions guide to the intended tools, and every tool they name exists', async (t) => {
  const all = await tools(t);
  const guides = {};
  for (const tool of all.values()) {
    const text = [tool.description, ...Object.values(tool.inputSchema.properties ?? {}).map((schema) => schema.description ?? '')].join('\n');
    const named = [...new Set(text.match(/(?<![\w.])(?:tax|subsidy|rnd|pfv|funds|labor|accounting|disclosure|law|deal|nonprofit|finance|trade)_[a-z0-9_]+[a-z0-9]/g) ?? [])].filter((name) => !FIELDS.has(name) && name !== tool.name);
    for (const name of named) assert.ok(all.has(name), `${tool.name} names ${name}, which does not exist`);
    if (named.length) guides[tool.name] = named.sort();
  }
  assert.deepEqual(guides, GUIDES);
});

test('"꼭 필요한 입력" names what the input schema requires', async (t) => {
  for (const tool of (await tools(t)).values()) {
    const required = tool.inputSchema.required ?? [];
    const sentence = requiredSentence(tool.description);
    if (tool.name === 'tax_verify_citations') { assert.equal(sentence, 'text에 글 또는 citations에 번호 목록'); continue; } // one of the two
    if (tool.name === 'tax_search_tribunal_cases') { assert.equal(sentence, 'query, article, similar_to 가운데 하나'); continue; } // one of the three
    if (required.length === 0) assert.equal(sentence, undefined, `${tool.name} needs nothing, which its schema already says`);
    else assert.ok(sentence, `${tool.name} must say what it needs`);
    const wording = REQUIRED_WORDING[tool.name];
    if (!wording) continue;
    let rest = sentence;
    for (const phrase of Object.keys(wording).sort((a, b) => b.length - a.length)) {
      assert.ok(rest.includes(phrase), `${tool.name} must name "${phrase}"`);
      rest = rest.replace(phrase, '');
    }
    assert.match(rest, /^(?:year, )?(?:(?:request|matter|profile|deal)[에의])?[\s,()과와]*$/, `${tool.name}: "${rest}" is not tied to a field`);
  }
});

test('every field an input description names exists at that place in a request the real domain accepts', async (t) => {
  const all = await tools(t);
  const check = (name, input, value, extra = []) => {
    const { description } = all.get(name).inputSchema.properties[input];
    for (const path of describedPaths(description)) assert.ok(at(value, path).length, `${name}.${input}: ${path} is not a field at that place`);
    const known = words(value);
    const states = name === 'tax_prepare_vat_return_worksheet' ? VAT_EVIDENCE_STATES : [];
    for (const choice of [...Object.values(CHOICES[name] ?? (input === 'deal' ? DEAL_CODES : {})).flat(), ...states]) {
      known.add(choice);
      assert.ok(description.includes(choice), `${name}.${input} must name ${choice}`);
    }
    assert.deepEqual(names(description).filter((word) => !known.has(word) && !extra.includes(word)), [], `${name}.${input}`);
  };
  // Named inside settlement_inputs, which the synthetic request leaves empty; the place is in docs/SUBSIDY_DOMAIN_BRIDGE.md.
  // The fair value fields are optional and not in the example; described-inputs.e2e.test.mjs sends them to the real domain.
  const EXTRA = {
    subsidy_review_settlement_finances: ['allocation_method'],
    funds_reconcile_fund_valuation: ['missing_inputs', 'opening_fair_value_krw', 'opening_level', 'closing_fair_value_krw', 'closing_level'],
  };
  for (const [name, { input, value }] of Object.entries(DESCRIBED)) check(name, input, value, EXTRA[name] ?? (name.startsWith('tax_') ? ['payee_id', 'recipient_id'] : name.startsWith('funds_') ? ['missing_inputs'] : []));
  for (const name of DEAL_TOOLS) check(name, 'deal', DEAL_FIELDS);
});
