/**
 * One smallest runnable example per nested request input, shown to clients as JSON Schema `examples`.
 * Every number, date and amount is made up. Each example ran on the installed domains without an input error.
 * Tools without an entry have no example yet.
 */

/** Added to the input description whenever an example is attached. */
export const EXAMPLE_NOTE = " 예시는 지어낸 값이니 그대로 쓰지 마세요.";

const payrollFacts = {
  schema_version: "payroll-payment-facts.v2",
  producer: {
    adapter_id: "labor_hr.payroll_ledger", adapter_version: "1.0.0",
    owner_note: "core_transitional_move_to_agentlink-domain-labor-hr",
  },
  job_id: "job_00000000000000000000000000000001",
  source_attachments: [{ attachment_id: "att_00000000000000000000000000000001", sha256: "0".repeat(64) }],
  lines: [], excluded_lines: [], issues: [],
  pii: { resident_id_columns_read: false, payee_names_included: false, payee_ref_method: "hmac_sha256_job_secret_16hex" },
  review_basis: "accepted_or_edited_facts_only",
  calculation_status: "not_computed",
};

const financeSnapshot = (periodEnd: string) => ({
  scope: { project_id: "P1", dataset_id: "D1", period_start: "2026-01-01", period_end: periodEnd },
  as_of: periodEnd, population_state: "unknown",
  budgets: [{ budget_id: "B1", amount_krw: 1000000, basis_id: "A1" }],
  expenses: [{ expense_id: "E1", budget_id: "B1", amount_krw: 300000, occurred_on: "2026-03-02", evidence_ids: [] }],
  supporting_amounts: [],
});

const settlement = (schemaVersion: string, workflowId: string, category: string) => ({
  schema_version: schemaVersion, workflow_id: workflowId,
  award_terms: {
    terms_id: "T-1", project_period_start: "2026-01-01", project_period_end: "2026-12-31",
    grant_amount_krw: 1000000, self_funding_amount_krw: 0,
    categories: [{ category_code: category, awarded_amount_krw: 1000000 }],
  },
  budget_categories: [{ budget_id: "B1", category_code: category }],
  current: financeSnapshot("2026-12-31"),
});

/** Only the fields a deal must have; the result then asks for the rest. */
const deal = { deal: { schema_version: "pf-deal-input.v1", deal_id: "PF-001", vehicle_type: "unknown" } };

type Fields = Record<string, unknown>;
/** Public tool name -> input name -> example value (a list input shows a list). */
export const INPUT_EXAMPLES: Readonly<Record<string, Readonly<Record<string, Fields | readonly Fields[]>>>> = {
  tax_plan_work: { matter: {
    matter_id: "m-1", workflow_id: "withholding-payment", as_of: "2026-10-22",
    facts: { payments: [{ payment_id: "p-1", income_type: "business", payee_type: "resident", payment_date: "2026-10-22", gross_amount: 1000000 }] },
  } },
  tax_answer_practitioner_question: { matter: { matter_id: "m-1", workflow_id: "vat-return", as_of: "2026-10-24", facts: {} } },
  tax_create_draft_bundle: {
    matter: { matter_id: "m-1", workflow_id: "withholding-payment", as_of: "2026-11-14", facts: {}, evidence: [] },
    draft: {
      schema_version: "tax-draft-input.v1", kind: "withholding",
      context: { jurisdiction: "KR", book_state: "unknown", assumptions: [] }, rows: [],
    },
  },
  tax_build_tax_calendar: { profile: { entity_type: "corporation", vat_type: "general", withholding_cycle: "monthly" } },
  tax_prepare_vat_return_worksheet: { request: {
    schema_version: "tax-vat-return-worksheet-input.v1", as_of_date: "2027-04-10",
    period: { year: 2027, term: 1, stage: "preliminary" }, taxpayer: { entity_type: "corporation", vat_type: "general" }, rows: [],
  } },
  subsidy_precheck_subsidy_expense: { request: {
    schema_version: "subsidy-expense-precheck-input.v1", as_of_date: "2026-11-20",
    case: { case_ref: "EXP-1", category_id: "materials", amount_krw: 800000, occurred_on: "2026-11-18", counterparty_ref: "V-017" },
  } },
  subsidy_reconcile_workflow_finances: { request: { workflow_id: "recipient.execution", current: financeSnapshot("2026-03-31") } },
  subsidy_review_settlement_finances: { request: settlement("subsidy-settlement-review-input.v1", "recipient.settlement", "materials") },
  rnd_precheck_rnd_expense: { request: {
    schema_version: "rnd-expense-precheck-input.v1", as_of_date: "2026-11-20",
    case: { case_ref: "EXP-0001", category_id: "research_material", amount_krw: 800000, occurred_on: "2026-11-18", counterparty_ref: "V-0007" },
  } },
  rnd_precheck_equipment_purchase: { request: {
    schema_version: "rnd-equipment-precheck-input.v1", as_of_date: "2026-10-22",
    prior_approval_facts: { action: "purchase", original_plan_included: { status: "unverified", value: false } },
  } },
  rnd_review_researcher_payroll: { request: {
    schema_version: "rnd-researcher-payroll-input.v1", as_of_date: "2026-11-25", payroll_month: "2026-11", project_ref: "PRJ-1",
    researchers: [{
      researcher_ref: "R-001", role: "participant", monthly_base_pay_krw: 4000000,
      assignments: [{ project_ref: "PRJ-1", rate_percent: 30 }], paid_cash_krw: 1200000,
    }],
  } },
  rnd_review_settlement_finances: { request: settlement("rnd-settlement-review-input.v1", "rnd.recipient.settlement", "RESEARCH_MATERIAL") },
  pfv_check_pf_deal_completeness: deal,
  pfv_compute_pf_deal_metrics: deal,
  pfv_review_pf_structure: deal,
  pfv_build_repayment_waterfall: { request: {
    schema_version: "pf-repayment-waterfall-input.v1", available_cash_krw: 1000,
    tranches: [{ tranche_id: "T-1", repayment_rank: 1, interest_due_krw: 100, principal_due_krw: 0 }],
  } },
  pfv_precheck_loan_drawdown: { request: {
    schema_version: "pfv-loan-drawdown-precheck-input.v1", as_of_date: "2026-12-15",
    case: { case_ref: "DD-1", category_id: "construction", amount_krw: 100000000, occurred_on: "2026-12-20", counterparty_ref: "BANK-01" },
  } },
  pfv_build_project_monitoring_pack: { request: {
    schema_version: "pfv-project-monitoring-input.v1", as_of_date: "2026-12-15", project_ref: "PF-001", report_month: "2026-11",
    periods: [{ month: "2026-11", planned_progress_bp: 4500, actual_progress_bp: 4200 }],
  } },
  funds_review_fund_consolidation_inputs: { request: {
    schema_version: "fund-consolidation-input.v1", fund_id: "FUND-01", facts: { reporting_entity_role: "investor" },
  } },
  funds_reconcile_fund_valuation: { request: { schema_version: "fund-valuation-input.v1", fund_id: "FUND-01", assets: [{ asset_id: "A-1" }] } },
  funds_list_impairment_indicators: { request: { schema_version: "fund-impairment-input.v1", exposures: [{ exposure_id: "X-1", kind: "pf_loan" }] } },
  labor_check_payroll_facts: { document: payrollFacts },
  labor_prepare_social_insurance_report: { payment_facts: payrollFacts },
  labor_draft_pay_statements: { payment_facts: payrollFacts },
  labor_review_pay_components: { workers: [{
    payee_ref: "py-00000000000000aa", month: "2026-03", overtime_hours: "10", night_hours: "0", holiday_hours_within_8: "0", holiday_hours_over_8: "0",
    minimum_wage_included_pay_krw: "2200000", minimum_wage_hours_basis: "209",
  }] },
  labor_prepare_labor_audit_workpaper: { request: {
    as_of_date: "2025-12-31", plan_type: "unknown", ledger: {},
    employees: [{ payee_ref: "py-00000000000000aa", start_date: "2023-01-01", basis_daily_wage_krw: "100000" }],
  } },
  labor_prepare_severance_leave_workpaper: { request: {
    payee_ref: "py-00000000000000aa", start_date: "2023-01-01", last_working_day: "2025-12-31", weekly_hours_15_or_more: "unknown",
    last_3_months_wages: [
      { month: "2025-10", wages_krw: "3000000" }, { month: "2025-11", wages_krw: "3000000" }, { month: "2025-12", wages_krw: "3000000" },
    ],
    annual_bonus_krw: "1200000", annual_leave_allowance_krw: "300000", attendance_80_percent_each_year: "unknown",
  } },
  labor_draft_employment_contract: { request: {
    employee_ref: "ee-1a1a1a1a1a1a1a1a", employment_type: "regular", workplace_size: "unknown", start_date: "2026-03-02",
  } },
  labor_build_onboarding_offboarding_checklist: { request: {
    kind: "onboarding", employee_ref: "ee-1a1a1a1a1a1a1a1a", employment_type: "regular", event_date: "2026-03-02",
  } },
};

/** JSON Schema metadata for one nested input: a Korean description and, when there is one, its example. */
export function inputMeta(tool: string, input: string, description: string): { description: string; examples?: unknown[] } {
  const example = INPUT_EXAMPLES[tool]?.[input];
  return example ? { description: description + EXAMPLE_NOTE, examples: [example] } : { description };
}
