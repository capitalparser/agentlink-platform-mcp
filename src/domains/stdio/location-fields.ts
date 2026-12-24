/**
 * Closed lists of input field names that may appear in a domain error location path.
 * Each list is kept by hand and holds only names of fields a caller sends to that domain's tools
 * that are already public in this repository: in the tool descriptions (src/domains/<domain>/tools.ts),
 * the domain bridge docs or the request payloads of the end-to-end tests. Result keys, internal keys,
 * codes and enum values are not listed. A path segment that is not on the list for its domain (or one of
 * the tool's own top-level argument names) is replaced by "#key" before it leaves this server, so a field
 * missing here only turns into "#key". tests/stdio/location-fields.test.mjs checks that every name has a
 * public source and that the input fields named in the tool descriptions are all listed.
 */

const words = (text: string): readonly string[] => text.split(/\s+/).filter(Boolean);

/** Request envelope and the Core precheck case frame used by the pfv, rnd and subsidy precheck tools. */
const PRECHECK = `request schema_version as_of_date workflow_id case case_ref category_id amount_krw occurred_on counterparty_ref`;

const PFV = words(`
  ${PRECHECK} status value
  deal deal_id parties party_id trustee_party_id provider_party_id lender_party_ids cost_budget land_krw
  tranches tranche_id repayment_rank drawn_krw interest_due_krw principal_due_krw available_cash_krw
  cash_flows period_unit amounts_krw
  facility commitment_krw drawn_to_date_krw availability_start_on availability_end_on drawdown_seq
  min_drawdown_krw draw_progress_tolerance_bp construction_commitment_krw construction_drawn_to_date_krw
  notice_business_days
  progress certified_progress_bp planned_progress_bp this_period_certified_krw equity_required_krw equity_paid_krw
  uses use_construction_krw use_land_krw use_interest_krw use_fees_krw use_other_krw
  conditions no_default_confirmed representations_repeated insurance_in_force drawdown_notice_delivered
  equity_injection_evidenced trust_registration_done building_permit_obtained security_documents_executed
  construction_commenced completion_undertaking_in_force progress_confirmed_by_supervisor
  proceeds_to_controlled_account construction_paid_to_contractor_directly
  evidence doc_drawdown_request doc_progress_certificate doc_contractor_invoice doc_payment_schedule
  doc_previous_usage_report doc_controlled_account_statement doc_insurance_certificate doc_equity_evidence
  doc_officer_certificate doc_progress_report doc_sales_status doc_payment_ledger doc_loan_agreement_covenants
  project_ref report_month total_sales_krw total_units opening_cash_balance_krw
  periods month actual_progress_bp planned_presale_contracted_krw presale_contracted_krw presale_collected_krw
  presale_units inflow_equity_krw inflow_loan_krw inflow_presale_krw inflow_other_krw outflow_land_krw
  outflow_construction_krw outflow_interest_krw outflow_fees_krw outflow_other_krw planned_inflow_krw
  planned_outflow_krw
  covenants covenant_ref metric bound threshold_bp threshold_krw test_month clause_ref
  deadlines completion_due_on completion_grace_days completion_clause_ref maturity_on maturity_clause_ref
  lender_report_day lender_report_months_after lender_report_clause_ref last_report_submitted_month
  presale regime presale_started_on protection frame_progress_bp_at_start construction_reported_before_start
  not_applicable
`);

/** No name passes for every funds tool; each tool's own names are in FIELDS_BY_TOOL. */
const FUNDS = words(``);

const RND = words(`
  ${PRECHECK} status value
  award_terms budget_categories current evidence_kinds settlement_inputs include_report_draft category_code
  expense_id terms_id evidence_id project_id budget_id basis_id
  scope dataset_id population_state supporting_amounts project_period_start project_period_end
  as_of grant_amount_krw awarded_amount_krw self_funding_amount_krw original_plan_included
  prior_approval_facts completion_facts
  agreement_facts period_start period_end category_budget_krw category_spent_krw
  institution_act_art2_item3_letter simplified_inspection_rule_adopted simplified_inspection_used_this_project_year_krw
  payment_facts payment_method cash_reason_code post_period_cost_kind activity_kind material_purchase
  evidence_facts purchase_request_or_quote tax_invoice_or_card_slip transaction_statement inspection_record
  meeting_minutes_with_attendee_refs travel_order_and_report contract_or_agreement post_period_basis_document
  payroll_month project_ref institution_kind personnel_budget cash_budget_krw cash_spent_before_month_krw
  in_kind_budget_krw in_kind_spent_before_month_krw planned_cash_total_krw
  researchers researcher_ref role employment monthly_base_pay_krw assignments rate_percent role_in_project
  national_rnd starts_on ends_on planned_cash_krw planned_in_kind_krw paid_cash_krw paid_in_kind_krw
  participation_registration_record payroll_ledger payment_transfer_record in_kind_basis_document
  other_project_participation_list plan_change_approval
`);

const SUBSIDY = words(`
  ${PRECHECK}
  execution_facts stage evidence_held award_terms award_category_code held_evidence_kinds
  current scope as_of population_state budgets expenses supporting_amounts previous
  budget_categories evidence_kinds settlement_inputs allocation_method include_report_draft
  project_id dataset_id terms_id project_period_start project_period_end grant_amount_krw self_funding_amount_krw
  categories category_code awarded_amount_krw budget_id expense_id evidence_ids basis_id
  period_start period_end evidence item_id state observed_on due_on
`);

const LABOR_HR = words(`
  request schema_version as_of_date amount_krw
  document producer adapter_id adapter_version source_attachments attachment_id sha256 lines excluded_lines
  pii resident_id_columns_read payee_names_included payee_ref_method review_basis calculation_status
  payee_ref employee_ref employment_type start_date drafting_date workplace_location job_description
  work_schedule day scheduled_hours start_time end_time break_minutes weekly_paid_holiday wage_type base_pay_krw
  minimum_wage_hours_basis allowances label calculation_method minimum_wage_included other_terms
  payment_day payment_method annual_leave_terms workplace_size weekly_hours_15_or_more
  attendance_80_percent_each_year
  kind event_date completed_steps documents last_working_day employment_end_date settlement_kind
  payment_facts statements components component_kind deductions deduction_kind hours
  gross_pay_krw income_tax_withheld_krw payment_date attributable_month payee_residency annual_leave_allowance_krw
  annual_bonus_krw last_3_months_wages wages_krw job_id line_id pay_category field_fact_ids edited_fields owner_note
  social_insurance event_kind signed_contract_copy payroll_account_confirmation si_acquisition_receipt
  previous_employer_withholding_receipt withholding_deduction_form withholding_rate_request
`);

/**
 * Names that are public for one tool only (domain -> tool name on the domain server). They pass in that tool's locations and
 * stay "#key" everywhere else. The labor domain names the fields in its own result; its names are here so that a location
 * shows them once the domain sends one.
 */
const DEAL = words(`vehicle_type roles tranche_class`);
export const FIELDS_BY_TOOL: { readonly [domain in LocationDomain]?: Readonly<Record<string, readonly string[]>> } = {
  pfv: { check_pf_deal_completeness: DEAL, compute_pf_deal_metrics: DEAL, review_pf_structure: DEAL },
  funds: {
    review_fund_consolidation_inputs: words(`schema_version fund_id facts reporting_entity_role`),
    reconcile_fund_valuation: words(`schema_version fund_id assets asset_id
      opening_fair_value_krw opening_level closing_fair_value_krw closing_level`),
    list_impairment_indicators: words(`schema_version exposures exposure_id kind`),
  },
  labor_hr: {
    prepare_labor_audit_workpaper: words(`plan_type employees ledger basis_daily_wage_krw`),
    review_pay_components: words(`month overtime_hours night_hours holiday_hours_within_8 holiday_hours_over_8 minimum_wage_included_pay_krw`),
  },
};

export type LocationDomain = "pfv" | "funds" | "rnd" | "subsidy" | "labor_hr";

export const LOCATION_FIELD_LISTS: Readonly<Record<LocationDomain, readonly string[]>> = {
  pfv: PFV,
  funds: FUNDS,
  rnd: RND,
  subsidy: SUBSIDY,
  labor_hr: LABOR_HR,
};

export const LOCATION_FIELDS: Readonly<Record<LocationDomain, ReadonlySet<string>>> = {
  pfv: new Set(PFV),
  funds: new Set(FUNDS),
  rnd: new Set(RND),
  subsidy: new Set(SUBSIDY),
  labor_hr: new Set(LABOR_HR),
};

/** Field names a location may name for one tool of a domain. */
export function locationFieldsOf(domain: LocationDomain, tool: string): ReadonlySet<string> {
  const own = FIELDS_BY_TOOL[domain]?.[tool];
  return own ? new Set([...LOCATION_FIELDS[domain], ...own]) : LOCATION_FIELDS[domain];
}
