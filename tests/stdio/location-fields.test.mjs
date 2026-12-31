// The error-location field lists (src/domains/stdio/location-fields.ts) against this repository's public files:
// every listed name must already be public for that domain, and every input field the domain's tool
// descriptions or end-to-end request payloads name must be listed (or classed below as not an input field).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOCATION_FIELDS, FIELDS_BY_TOOL, locationFieldsOf } from '../../dist/domains/stdio/location-fields.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const SOURCES = {
  pfv: { tools: 'src/domains/pfv/tools.ts', e2e: 'tests/funds-pfv/e2e.test.mjs', docs: ['docs/FUNDS_PFV_DOMAIN_BRIDGE.md'] },
  funds: { tools: 'src/domains/funds/tools.ts', e2e: null, docs: ['docs/FUNDS_PFV_DOMAIN_BRIDGE.md'] },
  rnd: { tools: 'src/domains/rnd/tools.ts', e2e: 'tests/rnd/e2e.test.mjs', docs: ['docs/RND_DOMAIN_BRIDGE.md'] },
  subsidy: { tools: 'src/domains/subsidy/tools.ts', e2e: 'tests/subsidy/e2e.test.mjs', docs: ['docs/SUBSIDY_DOMAIN_BRIDGE.md'] },
  labor_hr: { tools: 'src/domains/labor-hr/tools.ts', e2e: 'tests/labor-hr/e2e.test.mjs', docs: ['docs/LABOR_HR_DOMAIN_BRIDGE.md'] },
};

// Names in those files that are not fields a caller sends inside a request: result keys, codes, enum values,
// tool and step names, top-level tool arguments (they pass through the tool's own schema) and test inputs that
// must stay hidden (hong_gildong, kim_cheolsu, a rejected vendor_name). The pfv and funds tools share one e2e file, so pfv
// also lists the fields of the funds requests there. A new name in a description or an e2e payload must go either
// into the domain's field list or here.
const NOT_INPUT = {
  pfv: `
    asset_manager developer_corporation equity_investor fund_administrator land_trust_project lender_agent other_spc
    build_project_monitoring_pack build_repayment_waterfall building_sale_act by_rank cash_balance_krw
    check_pf_deal_completeness check_pfv_requirement_inputs collection_rate_bp compute_pf_deal_metrics
    excerpt_id get_source_evidence get_workflow_guide hong_gildong hong_gildong_memo housing_supply_rules
    interest_first item_id pfv_build_project_monitoring_pack pfv_build_repayment_waterfall
    pfv_check_pf_deal_completeness pfv_check_pfv_requirement_inputs pfv_compute_pf_deal_metrics
    pfv_get_source_evidence pfv_get_workflow_guide pfv_precheck_loan_drawdown pfv_review_pf_structure
    pfv_search_sources precheck_loan_drawdown presale_rate_bp progress_bp progress_gap_bp
    review_pf_structure search_sources source_id
    asset_id exposure_id fund_id reporting_entity_role
  `,
  funds: `
    asset_manager equity_method_investment fvpl_units guarantee_commitment investor_and_asset_manager missing_inputs pf_loan
    excerpt_id funds_get_source_evidence funds_get_workflow_guide funds_list_impairment_indicators
    funds_reconcile_fund_valuation funds_review_fund_consolidation_inputs funds_search_sources
    get_source_evidence get_workflow_guide item_id list_audit_points list_impairment_indicators
    reconcile_fund_valuation review_fund_consolidation_inputs search_sources source_id workflow_id
    search_fund_rules search_fund_standards
    general_private_professional general_private_retail institutional_private
    delegated_notice self_regulation accounting_standard fund_administrator public_fund general_private_fund
    institutional_private_fund real_estate_fund infrastructure_fund venture_fund venture_manager new_technology_manager reit_manager
  `,
  rnd: `
    article_id bank_transfer card_id commissioned_rnd corporate_card_before_research_card for_profit get_rule
    get_source get_source_evidence get_workflow_guide government_funded_institute international_joint_rnd
    list_programs list_review_queue list_review_tasks new_hire precheck_equipment_purchase
    precheck_rnd_expense research_activity research_allowance research_card research_innovation
    research_material review_researcher_payroll review_settlement_finances rnd_burden rnd_get_rule
    rnd_get_workflow_guide rnd_list_review_queue rnd_list_review_tasks rnd_precheck_equipment_purchase
    rnd_precheck_rnd_expense rnd_review_researcher_payroll rnd_review_settlement_finances rnd_search_rules
    rnd_search_sources search_rules search_sources security_allowance source_id vendor_name
  `,
  subsidy: `
    article_id asset_acquisition build_verification_report card_id check_workflow_readiness complete_reported family_id
    get_rule get_source get_source_evidence get_workflow_guide hong_gildong list_programs list_review_queue
    list_review_tasks next_offset not_applicable precheck_subsidy_expense query_edition_history
    reconcile_workflow_finances response_mode review_settlement_finances rnd_precheck_rnd_expense
    search_rules search_sources snapshot_id source_id subsidy_check_workflow_readiness
    subsidy_get_source_evidence subsidy_get_workflow_guide subsidy_list_review_queue
    subsidy_list_review_tasks subsidy_precheck_subsidy_expense subsidy_query_edition_history
    subsidy_reconcile_workflow_finances subsidy_review_settlement_finances subsidy_search_rules
    subsidy_search_sources
  `,
  labor_hr: `
    defined_benefit defined_contribution severance_pay
    annual_remuneration basis_date build_onboarding_offboarding_checklist check_payroll_facts
    draft_employment_contract draft_pay_statements five_or_more get_workflow_contract
    labor_build_onboarding_offboarding_checklist labor_check_payroll_facts labor_draft_employment_contract
    labor_draft_pay_statements labor_get_workflow_contract labor_list_labor_hr_workflows
    labor_prepare_labor_audit_workpaper labor_prepare_severance_leave_workpaper
    labor_prepare_social_insurance_report labor_review_pay_components list_external_labor_sources
    list_labor_hr_workflows prepare_labor_audit_workpaper prepare_severance_leave_workpaper
    prepare_social_insurance_report report_kind review_pay_components search_rules under_five workflow_id hong_gildong_memo
  `,
};

const SNAKE = /(?<![\w.-])[a-z][a-z0-9]*(?:_[a-z0-9]+)+(?![\w-])/g;
function descriptionNames(source) {
  const names = new Set();
  for (const [, literal] of source.matchAll(/"((?:[^"\\]|\\.)*)"/g)) for (const [name] of literal.matchAll(SNAKE)) names.add(name);
  return names;
}
function payloadKeys(source) {
  const names = new Set();
  for (const [, name] of source.matchAll(/(?<![\w.'-])([a-z][a-z0-9]*(?:_[a-z0-9]+)+)'?\s*:/g)) names.add(name);
  return names;
}
const words = (text) => new Set(text.split(/\s+/).filter(Boolean));
const toolFields = (domain) => Object.values(FIELDS_BY_TOOL[domain] ?? {}).flat();
const listed = (domain) => new Set([...LOCATION_FIELDS[domain], ...toolFields(domain)]);

test('every listed error-location field is already public for its domain', () => {
  for (const [domain, src] of Object.entries(SOURCES)) {
    const corpus = [src.tools, src.e2e, ...src.docs, 'README.md'].filter(Boolean).map(read).join('\n');
    const missing = [...listed(domain)].filter((name) => !new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`).test(corpus));
    assert.deepEqual(missing, [], `${domain}: names with no public source`);
  }
});

test('every input field the tool descriptions and e2e requests name is on the error-location list', () => {
  for (const [domain, src] of Object.entries(SOURCES)) {
    const named = descriptionNames(read(src.tools));
    if (src.e2e) for (const name of payloadKeys(read(src.e2e))) named.add(name);
    const notInput = words(NOT_INPUT[domain]);
    const unlisted = [...named].filter((name) => !listed(domain).has(name) && !notInput.has(name)).sort();
    assert.deepEqual(unlisted, [], `${domain}: add each name to location-fields.ts (input field) or NOT_INPUT (anything else)`);
    const stale = [...notInput].filter((name) => !named.has(name) || listed(domain).has(name));
    assert.deepEqual(stale, [], `${domain}: NOT_INPUT names no longer named, or also listed as fields`);
  }
});

test('a name listed for one tool passes only in that tool', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(FIELDS_BY_TOOL).map(([domain, tools]) => [domain, Object.keys(tools).sort()])), {
    pfv: ['check_pf_deal_completeness', 'compute_pf_deal_metrics', 'review_pf_structure'],
    funds: ['list_impairment_indicators', 'reconcile_fund_valuation', 'review_fund_consolidation_inputs'],
    labor_hr: ['prepare_labor_audit_workpaper', 'review_pay_components'],
  });
  for (const [domain, tools] of Object.entries(FIELDS_BY_TOOL)) {
    for (const [tool, own] of Object.entries(tools)) {
      for (const name of own) {
        assert.ok(locationFieldsOf(domain, tool).has(name), `${tool}: ${name}`);
        assert.ok(!LOCATION_FIELDS[domain].has(name), `${domain}: ${name} is already listed for every tool`);
      }
    }
    assert.equal(locationFieldsOf(domain, 'other'), LOCATION_FIELDS[domain]);
  }
});

test('the funds names are exactly the ones agreed to be public, each for its own tool', () => {
  assert.deepEqual([...LOCATION_FIELDS.funds], []);
  assert.deepEqual(Object.fromEntries(Object.entries(FIELDS_BY_TOOL.funds).map(([tool, own]) => [tool, [...own].sort()])), {
    review_fund_consolidation_inputs: ['facts', 'fund_id', 'reporting_entity_role', 'schema_version'],
    reconcile_fund_valuation: ['asset_id', 'assets', 'closing_fair_value_krw', 'closing_level', 'fund_id', 'opening_fair_value_krw', 'opening_level', 'schema_version'],
    list_impairment_indicators: ['exposure_id', 'exposures', 'kind', 'schema_version'],
  });
});
