// Synthetic requests that fill every input field the tool descriptions name, at the place they name it.
// description-meaning.test.mjs compares them with the wording; described-inputs.e2e.test.mjs sends them to real domains.
import { INPUT_EXAMPLES } from '../../../dist/domains/input-examples.js';

const all = (names, value) => Object.fromEntries(names.trim().split(/\s+/).map((name) => [name, value]));
const example = (tool, input = 'request') => structuredClone(INPUT_EXAMPLES[tool][input]);

const taxPayment = {
  payment_id: 'p-1', income_type: 'other', payee_type: 'resident', payment_date: '2026-10-22', gross_amount: 1000000,
  withholding_profile: 'other_lecture', business_rate_category: 'unknown', actual_expense_amount: 700000,
  actual_expense_scope_confirmed: true, payee_id: 'r-001',
};
const settlement = (tool) => ({
  ...example(tool), evidence_kinds: [], settlement_inputs: null, include_report_draft: true,
});
const reconcile = example('subsidy_reconcile_workflow_finances');
const payroll = example('rnd_review_researcher_payroll');
const monitoring = example('pfv_build_project_monitoring_pack');

/** Public tool name -> { input: the request described by that input, args: the other arguments }. */
export const DESCRIBED = {
  tax_plan_work: { input: 'matter', value: {
    ...example('tax_plan_work', 'matter'), taxpayer: { type: 'corporation' }, facts: { payments: [taxPayment] },
  } },
  tax_answer_practitioner_question: { input: 'matter', value: example('tax_answer_practitioner_question', 'matter') },
  tax_create_draft_bundle: { input: 'matter', value: example('tax_create_draft_bundle', 'matter'), args: { draft: example('tax_create_draft_bundle', 'draft') } },
  tax_build_tax_calendar: { input: 'profile', args: { year: 2027 }, value: {
    ...example('tax_build_tax_calendar', 'profile'), has_employees: true, has_daily_workers: false, pays_business_income: true,
    fiscal_year_end_month: 12, vat_preliminary_notice: false, sincerity_confirmation: false, company_ref: 'co-001', has_closure_or_change_in_year: false,
  } },
  tax_prepare_vat_return_worksheet: { input: 'request', value: {
    ...example('tax_prepare_vat_return_worksheet'),
    rows: [{ row_ref: 'row-001', counterparty_ref: 'cp-001', direction: 'sales', document: 'tax_invoice', supply_value_krw: 100000, vat_krw: 10000 }],
    evidence: {},
  } },
  subsidy_precheck_subsidy_expense: { input: 'request', value: {
    ...example('subsidy_precheck_subsidy_expense'), award_terms: example('subsidy_review_settlement_finances').award_terms,
    award_category_code: 'materials', execution_facts: null, evidence_held: {}, held_evidence_kinds: [],
  } },
  subsidy_reconcile_workflow_finances: { input: 'request', value: { ...reconcile, previous: structuredClone(reconcile.current) } },
  subsidy_review_settlement_finances: { input: 'request', value: settlement('subsidy_review_settlement_finances') },
  rnd_review_settlement_finances: { input: 'request', value: settlement('rnd_review_settlement_finances') },
  rnd_precheck_equipment_purchase: { input: 'request', value: { ...example('rnd_precheck_equipment_purchase'), completion_facts: {} } },
  rnd_precheck_rnd_expense: { input: 'request', value: {
    ...example('rnd_precheck_rnd_expense'),
    agreement_facts: {
      period_start: '2026-01-01', period_end: '2026-12-31', category_budget_krw: 5000000, category_spent_krw: 1000000,
      institution_act_art2_item3_letter: { status: 'unverified' }, simplified_inspection_rule_adopted: false,
      simplified_inspection_used_this_project_year_krw: 0,
    },
    payment_facts: {
      payment_method: 'cash', cash_reason_code: { status: 'unverified' }, post_period_cost_kind: { status: 'unverified' },
      activity_kind: 'other', material_purchase: true,
    },
    evidence_facts: all(`purchase_request_or_quote tax_invoice_or_card_slip transaction_statement inspection_record
      meeting_minutes_with_attendee_refs travel_order_and_report contract_or_agreement post_period_basis_document`, false),
  } },
  rnd_review_researcher_payroll: { input: 'request', value: {
    ...payroll, institution_kind: 'for_profit',
    personnel_budget: all('cash_budget_krw cash_spent_before_month_krw in_kind_budget_krw in_kind_spent_before_month_krw planned_cash_total_krw', 1000000),
    researchers: [{
      ...payroll.researchers[0], employment: 'existing', ...all('planned_cash_krw planned_in_kind_krw paid_in_kind_krw', 0),
      assignments: [{ ...payroll.researchers[0].assignments[0], role_in_project: 'participant', national_rnd: true, starts_on: '2026-01-01', ends_on: '2026-12-31' }],
    }],
    evidence_facts: all(`participation_registration_record payroll_ledger payment_transfer_record in_kind_basis_document
      other_project_participation_list plan_change_approval`, false),
  } },
  pfv_build_repayment_waterfall: { input: 'request', value: example('pfv_build_repayment_waterfall') },
  pfv_precheck_loan_drawdown: { input: 'request', value: {
    ...example('pfv_precheck_loan_drawdown'),
    facility: {
      ...all(`commitment_krw drawn_to_date_krw min_drawdown_krw construction_commitment_krw construction_drawn_to_date_krw`, 1000000000),
      availability_start_on: '2026-03-01', availability_end_on: '2028-12-31', drawdown_seq: 2, draw_progress_tolerance_bp: 1000, notice_business_days: 5,
    },
    progress: {
      certified_progress_bp: 4000, planned_progress_bp: 4500, ...all('this_period_certified_krw equity_required_krw equity_paid_krw', 100000000),
    },
    uses: { use_construction_krw: 100000000, ...all('use_land_krw use_interest_krw use_fees_krw use_other_krw', 0) },
    conditions: all(`no_default_confirmed representations_repeated insurance_in_force drawdown_notice_delivered equity_injection_evidenced
      trust_registration_done building_permit_obtained security_documents_executed construction_commenced completion_undertaking_in_force
      progress_confirmed_by_supervisor proceeds_to_controlled_account construction_paid_to_contractor_directly`, false),
    evidence: all(`doc_drawdown_request doc_progress_certificate doc_contractor_invoice doc_payment_schedule doc_previous_usage_report
      doc_controlled_account_statement doc_insurance_certificate doc_equity_evidence doc_officer_certificate`, false),
  } },
  pfv_build_project_monitoring_pack: { input: 'request', value: {
    ...monitoring, total_sales_krw: 100000000000, total_units: 100, opening_cash_balance_krw: 1000000000,
    periods: [{
      ...monitoring.periods[0], presale_units: 10,
      ...all(`planned_presale_contracted_krw presale_contracted_krw presale_collected_krw inflow_equity_krw inflow_loan_krw inflow_presale_krw
        inflow_other_krw outflow_land_krw outflow_construction_krw outflow_interest_krw outflow_fees_krw outflow_other_krw
        planned_inflow_krw planned_outflow_krw`, 1000000),
    }],
    covenants: [
      { covenant_ref: 'COV-1', metric: 'progress_bp', bound: 'min', threshold_bp: 4000, test_month: '2026-11', clause_ref: 'LA-ART-1' },
      { covenant_ref: 'COV-2', metric: 'cash_balance_krw', bound: 'min', threshold_krw: 1000, clause_ref: 'LA-ART-2' },
    ],
    deadlines: {
      completion_due_on: '2028-12-31', completion_grace_days: 30, completion_clause_ref: 'LA-ART-3', maturity_on: '2029-06-30', maturity_clause_ref: 'LA-ART-4',
      lender_report_day: 15, lender_report_months_after: 1, lender_report_clause_ref: 'LA-ART-5', last_report_submitted_month: '2026-10',
    },
    presale: {
      regime: 'building_sale_act', presale_started_on: '2026-09-01', protection: 'unknown', frame_progress_bp_at_start: 0, construction_reported_before_start: false,
    },
    not_applicable: [],
  } },
  funds_review_fund_consolidation_inputs: { input: 'request', value: example('funds_review_fund_consolidation_inputs') },
  funds_reconcile_fund_valuation: { input: 'request', value: example('funds_reconcile_fund_valuation') },
  funds_list_impairment_indicators: { input: 'request', value: example('funds_list_impairment_indicators') },
  labor_review_pay_components: { input: 'workers', args: { workplace_size: 'unknown' }, value: example('labor_review_pay_components', 'workers') },
  labor_prepare_labor_audit_workpaper: { input: 'request', value: example('labor_prepare_labor_audit_workpaper') },
  labor_prepare_severance_leave_workpaper: { input: 'request', value: example('labor_prepare_severance_leave_workpaper') },
  labor_draft_employment_contract: { input: 'request', value: {
    ...example('labor_draft_employment_contract'), drafting_date: '2026-02-20', other_terms: '수습 기간 없음',
    allowances: [{ label: '식대', amount_krw: '100000', calculation_method: '매월 정액', minimum_wage_included: 'no' }],
  } },
  labor_build_onboarding_offboarding_checklist: { input: 'request', value: {
    ...example('labor_build_onboarding_offboarding_checklist'), completed_steps: [], documents: {}, as_of_date: '2026-03-02',
  } },
};

/** What a pf-deal description may name, by place. The domain's own synthetic deal is the full request (it has more fields). */
export const DEAL_TOOLS = ['pfv_check_pf_deal_completeness', 'pfv_compute_pf_deal_metrics', 'pfv_review_pf_structure'];
export const DEAL_FIELDS = {
  schema_version: 'pf-deal-input.v1', deal_id: 'PF-001', vehicle_type: 'pfv',
  parties: [{ party_id: 'DEV-01', roles: ['developer'] }, { party_id: 'BANK-01', roles: ['lender'] }], cost_budget: {},
  tranches: [{ tranche_id: 'T-1', repayment_rank: 1, tranche_class: 'senior', commitment_krw: 1000, lender_party_ids: ['BANK-01'] }],
};
/** Fields the deal description calls required, and those an item of a list cannot go without. */
export const DEAL_REQUIRED = ['schema_version', 'deal_id', 'vehicle_type'];
export const DEAL_LIST_REQUIRED = ['parties.0.party_id', 'parties.0.roles', 'tranches.0.tranche_id', 'tranches.0.repayment_rank', 'tranches.0.tranche_class', 'tranches.0.commitment_krw'];
export const DEAL_CODES = {
  vehicle_type: ['pfv', 'developer_corporation', 'land_trust_project', 'other_spc', 'unknown'],
  'parties.0.roles.0': ['developer', 'contractor', 'lender', 'lender_agent', 'trustee', 'asset_manager', 'fund_administrator', 'guarantor', 'equity_investor', 'arranger', 'other'],
  'tranches.0.tranche_class': ['senior', 'mezzanine', 'subordinated'],
};

/**
 * The sentence "꼭 필요한 입력: ..." of each tool that takes a nested request: wording -> field that carries it.
 * A field the domain refuses to go without must be here or named in the input description.
 */
export const REQUIRED_WORDING = {
  tax_plan_work: { '업무 종류': 'workflow_id', 지급일: 'facts.payments.0.payment_date', 지급액: 'facts.payments.0.gross_amount', '소득 구분': 'facts.payments.0.income_type', '받는 사람 구분': 'facts.payments.0.payee_type' },
  tax_answer_practitioner_question: { '업무 종류': 'workflow_id', 기준일: 'as_of' },
  tax_build_tax_calendar: { '법인·개인 구분': 'entity_type', '부가세 유형': 'vat_type', '원천세 납부 주기': 'withholding_cycle' },
  tax_prepare_vat_return_worksheet: { 기준일: 'as_of_date', '신고 기간': 'period', '사업자 구분': 'taxpayer', '매출·매입 내역': 'rows' },
  subsidy_precheck_subsidy_expense: { 기준일: 'as_of_date', '건 정보': 'case', 비목: 'case.category_id', 금액: 'case.amount_krw', '쓰는 날': 'case.occurred_on' },
  subsidy_reconcile_workflow_finances: { '업무 종류': 'workflow_id', '기간별 예산': 'current.budgets', 지출: 'current.expenses', '증빙 금액': 'current.supporting_amounts' },
  subsidy_review_settlement_finances: { '업무 종류': 'workflow_id', '교부 조건': 'award_terms', '비목별 예산': 'budget_categories', 지출: 'current.expenses' },
  rnd_review_settlement_finances: { '협약 조건': 'award_terms', '비목별 예산': 'budget_categories', 지출: 'current.expenses' },
  rnd_precheck_equipment_purchase: { 기준일: 'as_of_date' },
  rnd_precheck_rnd_expense: { 기준일: 'as_of_date', '건 정보': 'case', 비목: 'case.category_id', 금액: 'case.amount_krw', 사용일: 'case.occurred_on' },
  rnd_review_researcher_payroll: { 기준일: 'as_of_date', '급여 월': 'payroll_month', '과제 번호': 'project_ref', '연구원별 월급': 'researchers.0.monthly_base_pay_krw', 참여율: 'researchers.0.assignments.0.rate_percent',
    '과제에서 맡은 역할': 'researchers.0.assignments.0.role_in_project', 시작일: 'researchers.0.assignments.0.starts_on', 종료일: 'researchers.0.assignments.0.ends_on', '계획 금액': 'researchers.0.planned_cash_krw' },
  pfv_build_repayment_waterfall: { '쓸 수 있는 돈': 'available_cash_krw', '대출별 순위': 'tranches.0.repayment_rank', 이자: 'tranches.0.interest_due_krw', 원금: 'tranches.0.principal_due_krw' },
  pfv_precheck_loan_drawdown: { 기준일: 'as_of_date', '건 정보': 'case', 용도: 'case.category_id', 금액: 'case.amount_krw', 희망일: 'case.occurred_on' },
  pfv_build_project_monitoring_pack: { 기준일: 'as_of_date', '사업 번호': 'project_ref', '보고 월': 'report_month', '월별 실적': 'periods' },
  ...Object.fromEntries(['pfv_check_pf_deal_completeness', 'pfv_compute_pf_deal_metrics', 'pfv_review_pf_structure'].map((name) => [name, { '사업 번호': 'deal_id', '사업 주체': 'vehicle_type' }])),
  funds_review_fund_consolidation_inputs: { '펀드 번호': 'fund_id', '우리 회사의 역할': 'facts.reporting_entity_role' },
  funds_reconcile_fund_valuation: { '펀드 번호': 'fund_id', '자산 번호': 'assets.0.asset_id' },
  funds_list_impairment_indicators: { '자산별 번호': 'exposures.0.exposure_id', 종류: 'exposures.0.kind' },
  labor_review_pay_components: {
    '사업장 규모': 'workplace_size', '직원별 가명 번호': '0.payee_ref', 월: '0.month', '연장·야간·휴일 시간': ['0.overtime_hours', '0.night_hours', '0.holiday_hours_within_8', '0.holiday_hours_over_8'],
  },
  labor_prepare_labor_audit_workpaper: {
    기준일: 'as_of_date', '퇴직급여 제도': 'plan_type', '직원별 가명 번호': 'employees.0.payee_ref', 입사일: 'employees.0.start_date', '장부 잔액(모르면 비움)': 'ledger',
  },
  labor_prepare_severance_leave_workpaper: {
    '직원 가명 번호': 'payee_ref', 입사일: 'start_date', '마지막 근무일': 'last_working_day', '마지막 석 달 임금': 'last_3_months_wages', 상여: 'annual_bonus_krw', 연차수당: 'annual_leave_allowance_krw',
    '주 15시간 여부': 'weekly_hours_15_or_more', '출근율 80% 여부': 'attendance_80_percent_each_year',
  },
  labor_draft_employment_contract: { '직원 가명 번호': 'employee_ref', '고용 형태': 'employment_type', '사업장 규모(five_or_more, under_five, 모르면 unknown)': 'workplace_size' },
  labor_build_onboarding_offboarding_checklist: { '입사·퇴사 구분': 'kind', '직원 가명 번호': 'employee_ref', '고용 형태': 'employment_type', 날짜: 'event_date' },
};

/** Choices the input descriptions name -> where they go. Each one is sent to the real domain. */
export const VAT_EVIDENCE_STATES = ['provided', 'verified', 'missing', 'unverified', 'conflict', 'unknown', 'not_applicable'];
export const CHOICES = {
  tax_plan_work: { 'facts.payments.0.withholding_profile': ['business_lecture', 'other_lecture', 'business_personal_service', 'other_personal_service'] },
  subsidy_precheck_subsidy_expense: { 'case.category_id': ['personnel', 'travel', 'meeting', 'event', 'outsourcing', 'materials', 'asset_acquisition', 'other'] },
  subsidy_reconcile_workflow_finances: {
    workflow_id: ['recipient.execution', 'recipient.settlement', 'grantor.settlement_review'], 'current.population_state': ['complete_reported', 'partial', 'unknown'],
  },
  subsidy_review_settlement_finances: {
    workflow_id: ['recipient.execution', 'recipient.settlement', 'grantor.settlement_review'], 'current.population_state': ['complete_reported', 'partial', 'unknown'],
  },
  rnd_review_settlement_finances: { workflow_id: ['rnd.recipient.execution', 'rnd.recipient.settlement', 'rnd.agency.settlement_review'] },
  rnd_precheck_rnd_expense: {
    'case.category_id': ['research_material', 'research_activity', 'commissioned_rnd', 'international_joint_rnd', 'rnd_burden', 'research_allowance',
      'security_allowance', 'research_innovation', 'indirect'],
    'payment_facts.payment_method': ['research_card', 'corporate_card_before_research_card', 'bank_transfer', 'cash'],
    'payment_facts.activity_kind': ['meeting', 'travel', 'service', 'other'],
  },
  rnd_review_researcher_payroll: {
    institution_kind: ['for_profit', 'university', 'government_funded_institute', 'other'], 'researchers.0.role': ['pi', 'participant', 'student', 'support'],
    'researchers.0.employment': ['existing', 'new_hire'],
  },
  pfv_build_repayment_waterfall: { order: ['by_rank', 'interest_first'] },
  pfv_precheck_loan_drawdown: { 'case.category_id': ['construction', 'land', 'interest', 'fees', 'mixed', 'other'] },
  pfv_build_project_monitoring_pack: {
    'covenants.0.metric': ['presale_rate_bp', 'collection_rate_bp', 'progress_bp', 'progress_gap_bp'], 'covenants.1.metric': ['cash_balance_krw'],
    'presale.regime': ['building_sale_act', 'housing_supply_rules', 'other', 'not_applicable', 'unknown'],
  },
  funds_review_fund_consolidation_inputs: { 'facts.reporting_entity_role': ['investor', 'asset_manager', 'investor_and_asset_manager'] },
  funds_list_impairment_indicators: { 'exposures.0.kind': ['pf_loan', 'equity_method_investment', 'fvpl_units', 'guarantee_commitment'] },
  labor_prepare_labor_audit_workpaper: { plan_type: ['severance_pay', 'defined_benefit', 'defined_contribution', 'mixed', 'unknown'] },
  labor_prepare_severance_leave_workpaper: { weekly_hours_15_or_more: ['yes', 'unknown'], attendance_80_percent_each_year: ['yes', 'unknown'] },
  labor_draft_employment_contract: {
    employment_type: ['regular'], workplace_size: ['five_or_more', 'under_five', 'unknown'],
  },
  labor_build_onboarding_offboarding_checklist: {
    employment_type: ['regular'], kind: ['onboarding', 'offboarding'],
  },
};

/** The text of "꼭 필요한 입력: ..." up to its full stop. */
export const requiredSentence = (description) => /꼭 필요한 입력: (.+?)\.(?: |$)/.exec(description)?.[1];

const NAME = /(?<![\w./=-])[a-z][a-z0-9]*(?:_[a-z0-9]+)+(?![\w-])/g;
/** Every snake_case name in a text. */
export const names = (text) => [...text.matchAll(NAME)].map(([name]) => name);

function split(text, separator) {
  const parts = [''];
  let depth = 0;
  for (const char of text) {
    if ('({['.includes(char)) depth += 1;
    if (')}]'.includes(char)) depth -= 1;
    if (char === separator && depth === 0) parts.push(''); else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}
/** "a, b (x | y), c {d, e}; f의 g, h" -> ['a', 'b', 'c', 'c.d', 'c.e', 'f.g', 'f.h'] */
function listed(text, base = '') {
  return split(text, ';').flatMap((group) => {
    let prefix = base;
    return split(group, ',').flatMap((item) => {
      const owner = /^([a-z][a-z0-9_.]*)의 /.exec(item);
      if (owner) { prefix = `${base}${owner[1]}.`; item = item.slice(owner[0].length); }
      const name = /^[a-z][a-z0-9_]*/.exec(item)?.[0];
      if (!name) return [];
      const inner = /^[a-z0-9_]+ \[?\{(.+?)\}\]?$/s.exec(item)?.[1];
      const either = [...item.replace(/[{(].*[})]/s, '').matchAll(/ 또는 ([a-z][a-z0-9_]*)/g)].map(([, other]) => `${prefix}${other}`);
      return [`${prefix}${name}`, ...either, ...(inner ? listed(inner, `${prefix}${name}.`) : [])];
    });
  });
}
/** Fields the wording puts at a place: "칸: a, b {c}.", "a에는 b, c를 넣습니다" and "a의 b". */
export function describedPaths(text) {
  const paths = [...text.matchAll(/칸: (.+?)(?:\.(?= |$)|$)/gs)].flatMap(([, list]) => listed(list));
  for (const [, owner, list] of text.matchAll(/(?<![\w.])([a-z][a-z0-9_.]*)에는 ([^.]*?)[를을](?: 모두)? 넣습니다/g)) paths.push(...listed(list, `${owner}.`));
  return [...new Set(paths)];
}

/** Values found at a dotted path; a list stands for each of its items. */
export function at(value, path) {
  let found = [value];
  for (const key of path.split('.')) {
    found = found.flatMap((item) => (Array.isArray(item) && !/^\d+$/.test(key) ? item : [item]))
      .filter((item) => item !== null && typeof item === 'object' && Object.hasOwn(item, key)).map((item) => item[key]);
  }
  return found;
}
/** All keys and all string values inside a request. */
export function words(value, into = new Set()) {
  if (typeof value === 'string') into.add(value);
  else if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) { into.add(key); words(inner, into); }
  return into;
}
export function without(value, path) {
  const copy = structuredClone(value);
  const keys = path.split('.');
  const last = keys.pop();
  delete keys.reduce((item, key) => item[key], copy)[last];
  return copy;
}
export function withValue(value, path, next) {
  const copy = structuredClone(value);
  const keys = path.split('.');
  const last = keys.pop();
  keys.reduce((item, key) => item[key], copy)[last] = next;
  return copy;
}

/** Fields the input description lists after "꼭 필요한 칸:", as paths into the example ("employees.0.start_date"). */
export function requiredPaths(description, example) {
  const list = /꼭 필요한 칸: (.+?)\.(?: |$)/.exec(description)?.[1];
  return !list ? [] : describedPaths(`칸: ${list}.`).map((path) => {
    const steps = [];
    let value = example;
    for (const key of path.split('.')) {
      if (Array.isArray(value)) { steps.push('0'); [value] = value; }
      steps.push(key);
      value = value?.[key];
    }
    return steps.join('.');
  });
}
