// The error-location field lists (src/domains/stdio/location-fields.ts) against this repository's public files:
// every listed name must already be public for that domain, and every input field the domain's tool
// descriptions or end-to-end request payloads name must be listed (or classed below as not an input field).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOCATION_FIELDS } from '../../dist/domains/stdio/location-fields.js';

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
// must stay hidden (hong_gildong, kim_cheolsu, a rejected vendor_name). A new name in a description or an e2e payload must go either
// into the domain's field list or here.
const NOT_INPUT = {
  pfv: `
    build_project_monitoring_pack build_repayment_waterfall building_sale_act by_rank cash_balance_krw
    check_pf_deal_completeness check_pfv_requirement_inputs checklist_summary collection_rate_bp
    compute_pf_deal_metrics covenant_breach_decided decision_use_allowed domain_error_code
    domain_error_locations drawdown_decided drawdown_precheck excerpt_id extra_forbidden final_decision
    get_source_evidence get_workflow_guide hong_gildong hong_gildong_memo housing_supply_rules
    information_requests int_type interest_first item_id literal_error monitoring_pack needs_information
    not_issued not_supplied pf_deal_invalid pf_deal_metrics_invalid pfv_build_project_monitoring_pack
    pfv_precheck_loan_drawdown pfv_x precheck_loan_drawdown presale_rate_bp progress_bp progress_gap_bp
    result_state review_pf_structure search_sources source_id submission_ready tool_available
  `,
  funds: `
    decision_use_allowed excerpt_id funds_x get_source_evidence get_workflow_guide list_audit_points
    list_impairment_indicators reconcile_fund_valuation review_fund_consolidation_inputs search_sources
    source_id tool_available workflow_id
  `,
  rnd: `
    answer_status bank_transfer candidate_needs checked_count commissioned_rnd completed_count
    completion_exception_evidence_required conditional_exception_candidate_evidence_required
    corporate_card_before_research_card decision_use_allowed domain_error_code domain_error_locations
    evidence_checklist final_decision for_profit funds_get_workflow_guide get_rule get_source
    get_source_evidence get_workflow_guide government_funded_institute human_check international_joint_rnd
    kim_cheolsu list_programs list_review_queue list_review_tasks may_read_as_ok needs_facts needs_information
    needs_need_selection new_hire next_actions no_expenses_in_supplied_data not_issued open_items
    payroll_outcome pfv_get_workflow_guide precheck_equipment_purchase precheck_outcome precheck_rnd_expense
    procedure_steps report_status research_activity research_allowance research_card research_innovation
    research_material result_state review_researcher_payroll review_settlement_finances rnd_burden
    rnd_equipment_precheck_invalid rnd_expense_precheck_invalid rnd_precheck_equipment_purchase
    rnd_precheck_rnd_expense rnd_researcher_payroll_invalid rnd_review_researcher_payroll
    rnd_review_settlement_finances rnd_settlement_review_invalid rnd_workflow_guide_invalid search_rules
    search_sources security_allowance stopped_legal_figure_missing student_personnel vendor_name
  `,
  subsidy: `
    all_items_reported_present asset_acquisition build_verification_report check_workflow_readiness
    decision_use_allowed domain_error_code domain_error_locations edition_id empty_collections family_id
    follow_up_needed get_rule get_source get_source_evidence get_workflow_guide hong_gildong list_programs
    list_review_queue list_review_tasks needs_information next_page no_records_in_bundled_scope not_applicable
    population_empty population_incomplete precheck_subsidy_expense query_edition_history
    reconcile_workflow_finances report_status response_mode result_state review_settlement_finances
    search_rules search_sources snapshot_id submission_ready subsidy_build_verification_report
    subsidy_check_workflow_readiness subsidy_get_workflow_guide subsidy_precheck_subsidy_expense
    subsidy_reconcile_workflow_finances subsidy_review_settlement_finances unrecognized_keys
  `,
  labor_hr: `
    annual_remuneration basis_date build_onboarding_offboarding_checklist check_payroll_facts contract_only
    decision_use_allowed draft_employment_contract draft_pay_statements five_or_more get_workflow_contract
    legal_figure_comparison legal_figures legal_figures_basis legal_figures_status list_external_labor_sources
    list_labor_hr_workflows needs_information not_used prepare_labor_audit_workpaper
    prepare_severance_leave_workpaper prepare_social_insurance_report result_state review_pay_components
    uncounted_stop_checks under_five workflow_id workpaper_draft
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

test('every listed error-location field is already public for its domain', () => {
  for (const [domain, src] of Object.entries(SOURCES)) {
    const corpus = [src.tools, src.e2e, ...src.docs, 'README.md'].filter(Boolean).map(read).join('\n');
    const missing = [...LOCATION_FIELDS[domain]].filter((name) => !new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`).test(corpus));
    assert.deepEqual(missing, [], `${domain}: names with no public source`);
  }
});

test('every input field the tool descriptions and e2e requests name is on the error-location list', () => {
  for (const [domain, src] of Object.entries(SOURCES)) {
    const named = descriptionNames(read(src.tools));
    if (src.e2e) for (const name of payloadKeys(read(src.e2e))) named.add(name);
    const notInput = words(NOT_INPUT[domain]);
    const unlisted = [...named].filter((name) => !LOCATION_FIELDS[domain].has(name) && !notInput.has(name)).sort();
    assert.deepEqual(unlisted, [], `${domain}: add each name to location-fields.ts (input field) or NOT_INPUT (anything else)`);
    const stale = [...notInput].filter((name) => !named.has(name) || LOCATION_FIELDS[domain].has(name));
    assert.deepEqual(stale, [], `${domain}: NOT_INPUT names no longer named, or also listed as fields`);
  }
});
