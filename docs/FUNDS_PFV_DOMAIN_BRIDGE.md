# PFV·펀드 도메인 브리지

[agentlink-domain-funds-pfv](https://github.com/capitalparser/agentlink-domain-funds-pfv)의 PFV MCP와 펀드 MCP를 로컬 stdio 자식으로 연결합니다. 두 도메인은 각각 선택 사항입니다. `AGENTLINK_PFV_MCP_*` 또는 `AGENTLINK_FUNDS_MCP_*` 변수가 하나라도 설정된 경우에만 해당 자식을 실행하고 도구를 등록합니다. 둘 다 설정하지 않으면 기존 시작과 같습니다. 이때 `pfv_`·`funds_` 도구는 등록되지 않고 자식도 실행하지 않습니다. `agentlink_bridge_status`는 두 도메인 모두 `not_configured`로 표시합니다.

설정된 도메인은 자식의 `tools/list` 전체를 읽어 확인합니다. 입력 스키마가 계약과 호환되고 annotation이 정확히 `readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false`일 때만 도구를 표시합니다. 검증하는 동안이나 실패한 경우에는 도구가 비활성 상태로 남고, 상태는 `agentlink_bridge_status`의 `pfv`·`funds` 항목에 나옵니다. 한 도메인이 실패해도 다른 도메인, 세무, 보조금 도구에는 영향이 없습니다.

## 도구

모든 결과는 `decision_use_allowed=false`인 검토 보조 자료입니다. PFV 해당 여부, 세제 적용, 딜 적정성, 위험 등급, 연결·공정가치·손상 결론은 내지 않습니다.

| 우산 도구 | 도메인 도구 | 입력 |
|---|---|---|
| `pfv_status` | `status` | 없음 |
| `pfv_get_workflow_guide` | `get_workflow_guide` | 선택 nullable `workflow_id` (최대 80자) |
| `pfv_check_pf_deal_completeness` | `check_pf_deal_completeness` | `deal` 객체 (`pf-deal-input.v1`) |
| `pfv_compute_pf_deal_metrics` | `compute_pf_deal_metrics` | `deal` 객체, 선택 nullable `presale_rate_scenarios_bp` (정수 최대 50개), 선택 nullable `cash_flows` 객체 |
| `pfv_build_repayment_waterfall` | `build_repayment_waterfall` | `request` 객체 (`pf-repayment-waterfall-input.v1`) |
| `pfv_review_pf_structure` | `review_pf_structure` | `deal` 객체 |
| `pfv_check_pfv_requirement_inputs` | `check_pfv_requirement_inputs` | `request` 객체 (`pfv-requirement-input.v1`) |
| `pfv_precheck_loan_drawdown` | `precheck_loan_drawdown` | `request` 객체 (`pfv-loan-drawdown-precheck-input.v1`) |
| `pfv_build_project_monitoring_pack` | `build_project_monitoring_pack` | `request` 객체 (`pfv-project-monitoring-input.v1`), 선택 nullable `deal` 객체 (`pf-deal-input.v1`), 선택 nullable `evidence` 객체 |
| `pfv_search_sources` | `search_sources` | `query` 1–200자, `limit` 1–50 (기본 10) |
| `pfv_get_source_evidence` | `get_source_evidence` | `item_id` 1–200자 |
| `funds_status` | `status` | 없음 |
| `funds_get_workflow_guide` | `get_workflow_guide` | 선택 nullable `workflow_id` |
| `funds_review_fund_consolidation_inputs` | `review_fund_consolidation_inputs` | `request` 객체 (`fund-consolidation-input.v1`) |
| `funds_reconcile_fund_valuation` | `reconcile_fund_valuation` | `request` 객체 (`fund-valuation-input.v1`) |
| `funds_list_impairment_indicators` | `list_impairment_indicators` | `request` 객체 (`fund-impairment-input.v1`) |
| `funds_list_audit_points` | `list_audit_points` | 선택 nullable `topics` (문자열 1–20개. 빈 목록 `[]`은 도메인 호출 전에 거부. 전부 보려면 생략하거나 `null`) |
| `funds_search_sources` | `search_sources` | `query` 1–200자, `limit` 1–50 (기본 10) |
| `funds_get_source_evidence` | `get_source_evidence` | `item_id` 1–200자 |
| `funds_search_fund_rules` | `search_fund_rules` | 선택 `query` 200자까지, `topic`(`valuation` / `nav` / `reporting` / `disclosure` / `audit`), `fund_type`(`public` / `general_private_professional` / `general_private_retail` / `institutional_private`), `as_of`, `limit` 1–50 (기본 5), `offset` |
| `funds_search_fund_standards` | `search_fund_standards` | 선택 `query` 200자까지, `binding_force`, `applies_to`, `limit` 1–50 (기본 10), `offset` |

### 회계 판단은 기준서 문단만 가리킴 (funds-pfv `9b86a2e`부터)

연결 검토, 손상 신호, 감사 포인트는 회계와 감사 판단을 담지 않습니다. 입력한 사실과 읽을 기준서 번호, 문단만 냅니다. 기준서의 해석과 그 안의 숫자는 이 도구에서 읽지 말고 기준서를 가진 쪽에서 확인하세요.

| 바뀐 곳 | 앞 버전 | `9b86a2e`부터 |
|---|---|---|
| 손상 결과의 연체 신호 | `past_due_over_30_days`, `past_due_over_90_days` | 1일 이상이면 `past_due`. 일수는 `exposures[].days_past_due`와 `items[].detail.days_past_due` |
| 손상 결과의 `measurement_note_ko` | 있음 | 없음 |
| 연결 검토의 `items[].detail.read` | 없음 | 읽을 기준서 문단 목록 |
| 근거의 `label` | 풀어 쓴 제목 | `K-IFRS 제1110호 문단 B58~B72`, `자본시장법 제240조 제3항`처럼 번호만 |
| `questions[].question_ko` | 기준서의 판단 요소를 푼 질문 | 확인할 사실 |

도구 이름, 입력, 경고 코드는 그대로입니다. 문단으로 이으려면 `references[].standard`와 `references[].paragraphs`를 쓰세요.

끝의 두 도구는 funds-pfv `7289abf`부터 있는 선택 도구입니다. 앞 버전을 연결하면 이 도구만 보이지 않습니다. 규칙은 요건, 효과, 예외, 기한, 한도로 나뉘어 조문 구절과 함께 나오고 사람이 확인하기 전입니다. 갖고 있지 않은 판의 날짜를 `as_of`에 넣으면 답하지 않고 그렇게 알립니다. 0건은 의무나 기준이 없다는 뜻이 아닙니다.

### 업무 안내(`get_workflow_guide`)

`funds_get_workflow_guide`와 `pfv_get_workflow_guide`는 업무 단계마다 필요한 자료와 도움이 되는 도구를 알려 줍니다. 안내에 나오는 도구 이름 `x`는 이 서버에서 `funds_x`·`pfv_x`로 부릅니다.

- 펀드: 설정(`fund.setup`), 운용 중 회계(`fund.operation_accounting`), 운용 중 일상·월간 업무(`fund.daily_operation`), 결산·감사(`fund.audit_reporting`). 일상 업무의 기준가격 대조, 운용 제한 점검, 보수·분배 대조처럼 도구가 아직 없는 단계는 `tool=null`, `tool_available=false`로 나옵니다.
- PFV: PF 구조 검토(`pf.structure_review`), PFV 설립(`pfv.establishment`), 공사 기간 매월 업무(`pf.construction_period`), PFV 운영(`pfv.operation`). 안내가 가리키는 도구는 모두 이 서버에 연결되어 있습니다.

### 공사 기간 매월 업무(`pf.construction_period`)

PF 사업의 공사·분양 기간에는 매달 같은 일이 반복됩니다.

| 순서 | 담당자가 하는 일 | 도구 | 결과에서 먼저 볼 것 |
|---|---|---|---|
| 1 | 대출 인출 요청을 보내기 전에 한도 잔액, 인출 가능 기간, 공정률 대비 누적 인출률, 선행조건과 첨부 서류를 맞춰 봄 | `pfv_precheck_loan_drawdown` | `result_state`, 그다음 `checks`(상태가 `not_supplied`면 그 점검은 하지 못함), `checklist_summary.needs_information`, `information_requests` |
| 2 | 월간 공정·분양·자금수지, 약정 지표, 책임준공 기한을 모아 대주 보고 골격을 만듦 | `pfv_build_project_monitoring_pack` | `result_state`(정지·빈 입력·빠진 선택 블록이 있으면 `ok`가 아님), `missing_inputs` |

funds-pfv `1791b28`(Core 0.11.4)부터 인출 전 점검에도 Core `result_state`가 붙습니다(전에는 없었습니다). 약정 한도나 공정률을 넣지 않으면 해당 점검이 `not_supplied`로 남고 정보 요청이 붙으며 `result_state`는 `needs_information`이므로, 이를 "인출해도 된다"로 읽으면 안 됩니다. 두 도구 모두 인출 가능 여부, 약정 위반, 제출 가능 여부를 판단하지 않습니다(`drawdown_decided=false`, `covenant_breach_decided=false`, `submission_ready=false`). 약정 한도·기간·허용 차이는 대출약정 값을 호출하는 쪽이 넣습니다. 당사자와 지급처는 불투명 ID로만 넣고 이름·계좌·등록번호는 넣지 않습니다. 두 도구 모두 Core 불투명 ID 경계로 이런 값을 거부하며, 이 서버는 거부를 고정 문구의 `PFV_DOMAIN_TOOL_ERROR`로 돌려줍니다.

### ID 형식과 빈 금액 (funds-pfv `1791b28`, Core 0.11.4부터)

PFV 딜·당사자 ID와 인출 점검의 거래처 ID는 엄격 ID 칸입니다. 영문 접두어 1~8자와 숫자(`DEV-01`, `BANK-01`, `AMC-01`, `SYNPF-001`, `PF-2026-001`) 또는 무작위 토큰만 받습니다.

| 칸 | 예전에 받던 값 중 이제 거부되는 것 | 오류 |
|---|---|---|
| 인출 점검 `case.counterparty_ref`, 월간 모니터링 `project_ref`(함께 넣은 `deal`의 ID 포함) | `P-BANK1`, `HONG-GILDONG`, `LENDER-A` | `OPAQUE_INPUT_BOUNDARY_VIOLATION`과 위치. 예: `domain_error_locations: [{"path": "/request/case/counterparty_ref", "reason": "NAME_SHAPED_ID"}]` |
| 딜 도구(완결성·지표·구조)의 `deal_id`, `parties[].party_id`, `trustee_party_id`, `provider_party_id`, `lender_party_ids` | 숫자만(`2026-001`, `20261201`), 접두어가 여러 마디(`KB-PF-2026-001`, `SH-PF-01`), 숫자 없는 글자(`HANGANG-CNT`, `LENDER-A`, `BANK-A`, `A`, `AB`) | `pf_deal_invalid`(지표 도구의 `cash_flows`는 `pf_deal_metrics_invalid`)와, funds-pfv `9c707db`부터는 위치. 예: `domain_error_locations: [{"path": "/deal/parties/0/party_id", "reason": "NAME_SHAPED_ID"}]`. 아래 '오류의 위치'를 보세요 |

funds-pfv `1eff285`(Core 0.11.5)부터는 이름에 숫자를 붙인 값(`GILDONG7`, `hongkd01`, `hangang1`)도 이름으로 보고 거부합니다(오류 코드는 위 표와 같음). 그 밖의 형식 계약은 그대로라서 위 표의 거부 예(`P-BANK1`, `KB-PF-2026-001`)도 그대로 거부됩니다. funds-pfv `9c707db`부터 딜 당사자 ID는 AgentLink가 발급하는 가명 참조 모양(`py-` 또는 `ee-` + 숫자가 든 소문자 16진 16자, 예: `py-3f9a1b2c4d5e6f70`)도 받습니다. 성씨 같은 다른 접두어에 16진을 붙인 값(`KIM-bead1234`)은 그대로 거부합니다. 트랜치·약정·신탁 ID(`T-A`, `CE-1`)는 계약서 안 위치라 기본 규칙만 봅니다. 모양만 보는 검사라서 성에 번호만 붙인 값(`KIM01`, `kim1`)은 여전히 통과하므로 이름을 넣지 않는 규칙은 그대로입니다. 어느 오류에도 넣은 값은 들어가지 않습니다.

### 도구 설명에서 옮긴 입력 규칙

도구 설명은 언제 쓰는지, 예시 질문, 꼭 필요한 입력, 하지 않는 것만 짧게 적습니다(도구마다 300자 이하). 칸 이름과 고를 수 있는 값은 입력 설명에, 그 밖의 자세한 규칙은 이 문서에 있습니다. `/`로 나눈 것은 고를 수 있는 값이고, 이름이 `_bp`로 끝나는 칸은 10000이 100%입니다.

딜 도구 3개와 펀드 도구 3개의 꼭 필요한 칸입니다. 고를 수 있는 값은 [소비자 연동 안내](CONSUMER_CONTRACT.md#정해진-값을-고르는-칸)에 있습니다. 묶음 안의 칸은 그 묶음을 넣을 때만 꼭 필요합니다. 표에 있는 번호는 같은 목록 안에서 서로 겹치면 안 됩니다.

- 표에 없는 묶음(출자, 신탁, 책임준공, 신용보강)도 넣으면 안쪽에 꼭 필요한 칸이 있습니다. 빠뜨리면 `missing` 오류가 나고, 아직 공개하지 않은 칸 이름은 `#key`로 나옵니다.
- 못 한 점검에 더 필요한 칸은 결과의 `result_state` 안 `missing_inputs`에 나옵니다. `pfv_review_pf_structure`는 다릅니다. 대출, 책임준공, 신탁, 신용보강을 하나도 넣지 않으면 `missing_inputs`가 비어 있고, 더 넣을 내역은 결론(`answer`) 문장에 나옵니다.
- `funds_reconcile_fund_valuation`의 `assets`에 0이 아닌 공정가치를 넣을 때는 그 수준(1, 2, 3)도 함께 넣어야 합니다. 기초는 `opening_fair_value_krw`와 `opening_level`, 기말은 `closing_fair_value_krw`와 `closing_level`입니다.
  - 금액만 넣으면 거부되고, 빠진 수준 칸이 위치에 나옵니다(예: `/request/assets/0/closing_level` `missing`).
  - 수준만 넣으면 거부되지 않고, 결과의 `missing_inputs`가 빠진 금액 칸을 묻습니다(예: `assets[A-1].closing_fair_value_krw`).
  - 기말의 두 칸을 모두 비우면 `missing_inputs`가 두 칸을 함께 묻습니다(funds-pfv `1766df0`부터). 기초의 두 칸은 모두 비워 두어도 묻지 않습니다.

| 도구 | 꼭 필요한 칸 | 묶음을 넣으면 꼭 필요한 칸 |
|---|---|---|
| `pfv_check_pf_deal_completeness`, `pfv_compute_pf_deal_metrics`, `pfv_review_pf_structure` | `deal`에 `schema_version`(`pf-deal-input.v1`), `deal_id`, `vehicle_type` | `parties`마다 `party_id`, `roles`(하나 이상). `tranches`마다 `tranche_id`, `repayment_rank`(1~20), `tranche_class`, `commitment_krw` |
| `funds_review_fund_consolidation_inputs` | `request`에 `schema_version`(`fund-consolidation-input.v1`), `fund_id`, `facts`(그 안에 `reporting_entity_role`) | |
| `funds_reconcile_fund_valuation` | `request`에 `schema_version`(`fund-valuation-input.v1`), `fund_id`, `assets`(1~500개, 각각 겹치지 않는 `asset_id`) | |
| `funds_list_impairment_indicators` | `request`에 `schema_version`(`fund-impairment-input.v1`), `exposures`(1~200개, 각각 겹치지 않는 `exposure_id`와 `kind`) | |

인출 전 점검(`pfv_precheck_loan_drawdown`)의 칸입니다. `conditions`와 `evidence`의 값은 참·거짓이거나 `{"status": "verified" / "unverified" / "conflict", "value": ...}`입니다.

| 묶음 | 칸 |
|---|---|
| `case` | `{case_ref, category_id (construction / land / interest / fees / mixed / other), amount_krw, occurred_on (인출 희망일), counterparty_ref}` |
| `facility` | `{commitment_krw, drawn_to_date_krw, availability_start_on, availability_end_on, drawdown_seq, min_drawdown_krw, draw_progress_tolerance_bp, construction_commitment_krw, construction_drawn_to_date_krw, notice_business_days}` |
| `progress` | `{certified_progress_bp, planned_progress_bp, this_period_certified_krw, equity_required_krw, equity_paid_krw}` |
| `uses` | `{use_construction_krw, use_land_krw, use_interest_krw, use_fees_krw, use_other_krw}` |
| `conditions` | `{no_default_confirmed, representations_repeated, insurance_in_force, drawdown_notice_delivered, equity_injection_evidenced, trust_registration_done, building_permit_obtained, security_documents_executed, construction_commenced, completion_undertaking_in_force, progress_confirmed_by_supervisor, proceeds_to_controlled_account, construction_paid_to_contractor_directly}` |
| `evidence` | `{doc_drawdown_request, doc_progress_certificate, doc_contractor_invoice, doc_payment_schedule, doc_previous_usage_report, doc_controlled_account_statement, doc_insurance_certificate, doc_equity_evidence, doc_officer_certificate}` |

월간 모니터링(`pfv_build_project_monitoring_pack`)의 칸입니다. 공정과 분양은 누적, 현금은 그달 금액입니다. 꼭 필요한 칸은 `as_of_date`, `project_ref`, `report_month`(YYYY-MM)이고, `total_sales_krw`, `total_units`, `opening_cash_balance_krw`도 넣을 수 있습니다. 해당 없는 묶음은 `not_applicable`에 적습니다(`covenants`, `completion_due_on`, `maturity_on`, `lender_report_day`). 기한 후보는 공휴일을 반영하지 않습니다.

| 묶음 | 칸 |
|---|---|
| `periods` | `[{month, planned_progress_bp, actual_progress_bp, planned_presale_contracted_krw, presale_contracted_krw, presale_collected_krw, presale_units, inflow_equity_krw, inflow_loan_krw, inflow_presale_krw, inflow_other_krw, outflow_land_krw, outflow_construction_krw, outflow_interest_krw, outflow_fees_krw, outflow_other_krw, planned_inflow_krw, planned_outflow_krw}]` |
| `covenants` | `[{covenant_ref, metric (presale_rate_bp / collection_rate_bp / progress_bp / progress_gap_bp / cash_balance_krw), bound (min / max), threshold_bp 또는 threshold_krw, test_month, clause_ref}]` |
| `deadlines` | `{completion_due_on, completion_grace_days, completion_clause_ref, maturity_on, maturity_clause_ref, lender_report_day (1~31 또는 end), lender_report_months_after, lender_report_clause_ref, last_report_submitted_month}` |
| `presale` | `{regime (building_sale_act / housing_supply_rules / other / not_applicable / unknown), presale_started_on, protection, frame_progress_bp_at_start, construction_reported_before_start}` |
| `evidence` | `{doc_progress_report, doc_sales_status, doc_controlled_account_statement, doc_payment_ledger, doc_loan_agreement_covenants}` |

빈칸이 있으면 결과의 `result_state` 안 `missing_inputs`가 입력 칸 이름 그대로 묻습니다(funds-pfv `1766df0`부터). 예를 들어 보고 월의 실제 공정률이 비면 `periods[report_month].actual_progress_bp`입니다. 최근 월 평균 공정을 내려고 앞 달을 더 넣을 때는 `opening_cash_balance_krw`도 새 첫 달 직전 잔액으로 바꿔야 합니다. 그래서 이 칸은 값을 넣었어도 `missing_inputs`에 나올 수 있습니다. 앞 달을 넣지 않으면 바꾸지 마세요.

상환 배분(`pfv_build_repayment_waterfall`)은 대출마다 `interest_due_krw`와 `principal_due_krw`를 모두 적습니다. 빼면 0이 아니라 빈 입력으로 보아 `needs_information`입니다. 이자만 내는 달은 `principal_due_krw: 0`을 적습니다. 나누는 방식은 `by_rank`나 `interest_first`이고, 실제 약정과는 대조하지 않습니다.

### 오류의 위치 (딜 도구는 funds-pfv `9c707db`부터, 인출 점검·월간 모니터링·펀드 도구는 `1766df0`부터)

딜 완결성·지표·구조 도구(`pfv_check_pf_deal_completeness`, `pfv_compute_pf_deal_metrics`, `pfv_review_pf_structure`)는 입력이 틀리면 고정 코드 뒤에 어느 칸이 왜 틀렸는지 붙입니다. `1766df0`부터 인출 전 점검, 월간 모니터링, 펀드 도구 3개도 같습니다. 위치는 `/request`, `/deal`, `/evidence`처럼 도구의 인자 이름부터 적습니다. `1766df0` 전의 인출 전 점검과 월간 모니터링은 이름·번호 모양 ID가 틀렸을 때만 위치를 보냈고, 인출 전 점검의 위치에는 `/case/counterparty_ref`처럼 인자 이름이 없었습니다. 옛 버전을 연결해도 그 위치를 그대로 읽습니다. 이 서버는 코드를 `domain_error_code`로, 위치를 `domain_error_locations`로 옮깁니다. 위치마다 고치는 법을 적은 고정 한국어 안내가 `domain_error_guidance`로 함께 갑니다([소비자 연동 안내](CONSUMER_CONTRACT.md#결과-읽기)). 이 결과는 오류(`isError: true`)이고 점검 결과가 아닙니다. 넣은 값은 돌아오지 않고, 입력 필드 이름 목록에 없는 키는 `#key`로 가려집니다.

| 입력(합성) | `domain_error_code` | `domain_error_locations` |
|---|---|---|
| 이름 모양 당사자 ID(`GILDONG7`) | `pf_deal_invalid` | `/deal/parties/0/party_id` `NAME_SHAPED_ID` |
| 정의되지 않은 칸 | `pf_deal_invalid` | `/deal/#key` `extra_forbidden` |
| 당사자에 `name` 칸 | `pf_deal_invalid` | `/deal/parties/0/#key` `FORBIDDEN_FIELD` |
| 금액을 글자로(`"삼백억 원"`) | `pf_deal_invalid` | `/deal/cost_budget/land_krw` `int_type` |
| 같은 당사자 ID 두 번 / 인출액이 약정액보다 큼 | `pf_deal_invalid` | `/deal` `value_error` / `/deal/tranches/0` `value_error` |
| `cash_flows`의 기간 단위와 빈 금액 목록 | `pf_deal_metrics_invalid` | `/cash_flows/period_unit` `literal_error`, `/cash_flows/amounts_krw` `too_short` |
| 인출 점검의 금액을 글자로 | `precheck_loan_drawdown_invalid` | `/request/case/amount_krw` `int_type` |
| 인출 가능 기간의 끝이 시작보다 빠름 | `precheck_loan_drawdown_invalid` | `/request/facility/availability_start_on` `value_error`, `/request/facility/availability_end_on` `value_error` |
| 모니터링의 `evidence` 값이 예/아니요가 아님 | `build_project_monitoring_pack_invalid` | `/evidence/doc_progress_report` `bool_type` |
| 연결 검토에 정의되지 않은 칸 | `fund_consolidation_invalid` | `/request/#key` `extra_forbidden` |
| 손상 점검의 `kind`가 정해진 값이 아님 | `fund_impairment_invalid` | `/request/exposures/0/kind` `literal_error` |
| 평가 대조에 같은 자산 번호 두 번 | `fund_valuation_invalid` | `/request` `value_error` |
| 평가 대조에 기말 공정가치만 넣고 수준을 빠뜨림 | `fund_valuation_invalid` | `/request/assets/0/closing_level` `missing` |

사유는 Core 위치 코드(`NAME_SHAPED_ID`, `FORBIDDEN_FIELD` 등)나 pydantic 오류 종류(`missing`, `extra_forbidden`, `int_type`, `literal_error`, `too_short`, `value_error` 등 정해 둔 목록)입니다. 위치의 경로 마디는 이 서버에 둔 그 도메인의 입력 필드 이름 목록(이 저장소의 도구 설명·문서·E2E 요청에 이미 나온 입력 칸 이름만 고른 닫힌 목록이며 결과 키와 내부 키는 넣지 않음)에 있거나 도구의 최상위 인자 이름일 때만 그대로 나가고, 목록에 없는 이름은 모양과 관계없이 `#key`로 바뀝니다(예: `/request/case/hong_gildong` → `/request/case/#key`, `/HONG-GILDONG/counterparty_ref` → `/#key/counterparty_ref`). 배열 번호는 3자리까지 그대로 나가고, 1000 이상이면 자리만 `#n`으로 가립니다(예: `/researchers/#n/researcher_ref`). 한 경로의 숫자는 모두 합쳐 4자리까지이고 번호 두 개가 연달아 올 수 없습니다. 위치가 10개를 넘거나 전체 600자를 넘으면 앞의 것만 주고 `domain_error_locations_truncated: true`를 붙입니다. 돌려주는 위치 가운데 형식이나 사유가 맞지 않거나, 번호 규칙을 어기거나(`/010/1234/5678`, 앞자리 0), 마디가 8개를 넘는 것이 있으면 위치를 모두 버리고 코드만 남깁니다. 위치가 아닌 글이 섞여도 위치를 모두 버립니다. 도구 하나에만 공개한 이름(딜 도구 3개의 `vehicle_type`, `roles`, `tranche_class`와 위 표의 펀드 도구 칸, 평가 대조의 공정가치 금액과 수준 칸)은 그 도구의 위치에만 나오고 다른 도구에서는 `#key`입니다. `pfv_build_repayment_waterfall`과 `pfv_check_pfv_requirement_inputs`는 `request` 안쪽이 틀리면 위치 없이 코드만 보냅니다. 예전 도메인처럼 코드만 오는 경우(`pf_deal_invalid`)도 그대로 받습니다.

`pfv_build_repayment_waterfall`의 트랜치 금액(`interest_due_krw`, `principal_due_krw`)을 빼면 0원이 아니라 빈 입력입니다. 한 트랜치만 비워도 결과는 `needs_information`입니다. 이번 기에 낼 돈이 없으면 0을 적습니다. 이자만 내는 달의 예:

```json
{ "tranche_id": "T-A", "repayment_rank": 1, "interest_due_krw": 150000000, "principal_due_krw": 0 }
```

같은 버전부터 딜 완결성·지표·구조, PFV 요건, 펀드 연결·공정가치·손상 도구와 두 `search_sources`도 `result_state`를 냅니다. 검색 0건, 구조 0행, 계산하지 못한 지표, 부채를 넣지 않아 순자산을 못 낸 공정가치 대조는 `needs_information`이고 "문제 없음"이 아닙니다.

`deal`·`request`·`cash_flows` 객체의 내부 스키마는 도메인이 검증합니다(Pydantic strict). 브리지는 최상위 필드만 검사합니다. 알 수 없는 최상위 필드와 범위·타입 오류는 자식을 호출하기 전에 거부합니다. 문자 수는 Python과 같은 Unicode 코드 포인트 수입니다. 모든 인수에는 다음 검사를 적용하고, 하나라도 어기면 도메인 호출 전에 고정된 invalid-arguments 오류로 거부합니다.

- 문자열과 객체 키에 짝 없는 UTF-16 surrogate가 없을 것
- 컨테이너 깊이 20 이하
- `JSON.stringify` 결과 UTF-8 262,144바이트 이하
- 객체가 enumerable own `__proto__` 키를 갖지 않을 것

계약은 [`tests/funds-pfv/fixtures/domain-tools.7289abf.json`](../tests/funds-pfv/fixtures/domain-tools.7289abf.json)에 기록한 funds-pfv `7289abf`(Core 0.11.14)의 실제 `tools/list`와 호환되는지 테스트합니다. 지금 확인한 버전은 `9b86a2e`(Core 0.11.26)이고 도구 이름, 입력, annotation이 이 기록과 같습니다. 그 앞 버전 `a41aa3c`와 비교하면 펀드 도구 2개(`search_fund_rules`, `search_fund_standards`)가 더해졌고 나머지는 같습니다. `9c707db`와 비교하면 모든 도구에 선택 입력 `detail`이 더해졌고, 나머지 입력과 annotation은 같습니다. 결과 맨 앞의 한국어 결론 `answer`와 `detail`(`full` 기본값, `summary`)은 [소비자 연동 안내](CONSUMER_CONTRACT.md#결론answer과-짧은-결과detail)를 보세요. `1766df0`에서 달라진 점은 위 '오류의 위치'와 '도구 설명에서 옮긴 입력 규칙'에 적었습니다. `fbfc8b2`에서 계산이 달라진 점은 다음과 같습니다.

- 펀드 평가 대사에서 기말 공정가치를 비워 두면 0원으로 보지 않습니다. 순자산을 계산하지 않고(`null`) 빠진 입력으로 묻습니다. 기말 잔액이 정말 없으면 0을 적으세요.
- PF 구조 점검에서 책임준공의 불가항력 연장 여부를 비워 두면 "없음"으로 보지 않고 빠진 입력으로 묻습니다.

`9c707db`의 입력 스키마와 annotation은 `1eff285`(Core 0.11.5), `1791b28`(Core 0.11.4), `8ca414a`(Core 0.11.3)와 같습니다(바뀐 것은 설명, 결과, 딜 도구 오류 문구). `9c707db`에서는 딜 도구 오류에 위치가 붙고(위 '오류의 위치'), 서버 안내 문장에 ID 예와 오류 모양이 더해졌습니다. `1eff285`에서 결과가 바뀐 곳은 `ok`일 때의 `result_state.next_action_ko` 문장("결과를 원문·증빙과 대조하세요. 이 결과는 판정이 아닙니다.")뿐이고, 브리지는 이 문장을 고정하거나 해석하지 않습니다. PFV 11개, 펀드 8개, 모두 19개입니다. 이전 기록(0.1.0 @ `813e52d`)과 비교하면 기존 17개 도구의 입력 스키마와 annotation은 같고, PFV에 `precheck_loan_drawdown`·`build_project_monitoring_pack`이 더해졌습니다. 이 두 도구는 필수 도구이므로 이 두 도구가 없는 옛 도메인은 `PFV_DOMAIN_TOOL_MISSING`으로 연결되지 않습니다. 도메인 도구 목록이 바뀌면 이 기록, 도구 정의, 테스트를 함께 갱신하세요.

## 설치와 설정

도메인 패키지(Python 3.12, `mcp`, `pydantic`, Core `agentlink-processing==0.11.26`)를 접근 가능한 Python 환경에 설치합니다. Core는 패키지 색인에 없으므로 [agentlink-platform-core](https://github.com/capitalparser/agentlink-platform-core) `0dad761`의 `packages/agentlink-processing`을 먼저 설치합니다. 설치 대신 `*_PYTHONPATH`로 도메인의 `src`를 지정해도 됩니다. 브리지는 패키지를 자동으로 설치하거나 데이터를 내려받지 않습니다. 출처 팩은 패키지에 포함되어 있고 SHA-256으로 고정되어 있습니다.

| 환경 변수 | 설명 | 기본값 |
|---|---|---|
| `AGENTLINK_PFV_MCP_COMMAND` | Python 실행 파일 또는 stdio 명령 | `python3` |
| `AGENTLINK_PFV_MCP_ARGS` | 인자 JSON 문자열 배열 (형식 오류 시 `invalid` 상태) | `["-m","agentlink_domain_funds_pfv.pfv.server"]` |
| `AGENTLINK_PFV_MCP_PYTHONPATH` | 자식 PYTHONPATH override | 부모의 PYTHONPATH |
| `AGENTLINK_FUNDS_MCP_COMMAND` | Python 실행 파일 또는 stdio 명령 | `python3` |
| `AGENTLINK_FUNDS_MCP_ARGS` | 인자 JSON 문자열 배열 (형식 오류 시 `invalid` 상태) | `["-m","agentlink_domain_funds_pfv.funds.server"]` |
| `AGENTLINK_FUNDS_MCP_PYTHONPATH` | 자식 PYTHONPATH override | 부모의 PYTHONPATH |

예:

```sh
AGENTLINK_PFV_MCP_COMMAND=/path/to/venv/bin/python \
AGENTLINK_FUNDS_MCP_COMMAND=/path/to/venv/bin/python \
node dist/index.js
```

자식 프로세스에는 `PATH, HOME, LANG, LC_ALL, TZ, TMPDIR, PYTHONPATH`만 전달합니다. 자격 증명, `AGENTLINK_*`, 프록시 변수, 인증서 변수는 전달하지 않습니다.

## 응답·오류

성공하면 도메인의 객체 `structuredContent`와 text를 그대로 반환합니다.

프로세스·프로토콜 실패는 각각 `pfv-bridge-error.v1`·`funds-bridge-error.v1` 오류로 반환하며 `isError:true`입니다. 오류 코드는 `PFV_DOMAIN_*`·`FUNDS_DOMAIN_*` 형식이고 다음 중 하나입니다.

- `UNAVAILABLE`
- `TIMEOUT`
- `TOOL_ERROR`
- `ERROR`
- `TOOL_MISSING`
- `SCHEMA_MISMATCH`
- `TOOL_UNKNOWN`
- `CONFIG_INVALID`

메시지는 고정된 안전 문구이고, 경로·stderr·예외 원문은 노출하지 않습니다. 도메인 도구가 오류를 내면 `TOOL_ERROR`가 됩니다. 이때 도메인 오류 원문이 `Error executing tool <name>: <token>` 형식이고 `<token>`이 허용 목록에 있으면 그 token을 `domain_error_code`로 함께 돌려줍니다. Core 불투명 ID 경계의 거부(`OPAQUE_INPUT_BOUNDARY_VIOLATION: <경로> <코드>`)와 딜·인출 점검·모니터링·펀드 도구 오류(`pf_deal_invalid: <경로> <사유>, …`)는 그 코드를 `domain_error_code`로 돌려주고, 사유가 Core 위치 코드(`NAME_SHAPED_ID`, `INVALID_OPAQUE_ID`, `RESIDENT_REGISTRATION_NUMBER_PATTERN` 등)나 정해 둔 pydantic 오류 종류일 때만 `domain_error_locations`(`path`, `reason`)를 붙입니다. 위치의 경로 마디는 이 서버에 둔 그 도메인의 입력 필드 이름 목록(이 저장소의 도구 설명·문서·E2E 요청에 이미 나온 입력 칸 이름만 고른 닫힌 목록이며 결과 키와 내부 키는 넣지 않음)에 있거나 도구의 최상위 인자 이름일 때만 그대로 나가고, 목록에 없는 이름은 모양과 관계없이 `#key`로 바뀝니다(예: `/request/case/hong_gildong` → `/request/case/#key`, `/HONG-GILDONG/counterparty_ref` → `/#key/counterparty_ref`). 배열 번호는 3자리까지 그대로 나가고, 1000 이상이면 자리만 `#n`으로 가립니다(예: `/researchers/#n/researcher_ref`). 한 경로의 숫자는 모두 합쳐 4자리까지이고 번호 두 개가 연달아 올 수 없습니다. 위치가 10개를 넘거나 전체 600자를 넘으면 앞의 것만 주고 `domain_error_locations_truncated: true`를 붙입니다. 돌려주는 위치 가운데 형식이나 사유가 맞지 않거나, 번호 규칙을 어기거나(`/010/1234/5678`, 앞자리 0), 마디가 8개를 넘는 것이 있으면 위치를 모두 버리고 코드만 남깁니다. 그래도 목록에 있는 필드 이름과 4자리 이하 번호는 나갈 수 있으니 이름이나 번호를 키로 쓰지 마세요. 허용 목록의 예는 `pf_deal_invalid`, `precheck_loan_drawdown_invalid`, `build_project_monitoring_pack_invalid`, `fund_valuation_invalid`, `source_not_found`이고, 그 밖의 문자열은 버립니다.

호출 제한시간은 30초입니다. 크래시가 나면 해당 도메인 도구를 비활성화합니다. 다음 호출이 저절로 다시 연결하지는 않으니 `agentlink_bridge_status {"refresh": true}`로 다시 연결합니다([소비자 연동 안내](CONSUMER_CONTRACT.md#상태와-다시-연결)). 서버를 종료하면 두 자식도 닫습니다.

브리지는 입력을 로그에 남기거나 저장하지 않습니다. 이 연결은 로컬 전용입니다.

## 시험

- `tests/funds-pfv/bridge.test.mjs`: 기록한 `tools/list`와의 계약, 옵트인, 가짜 stdio 자식으로 발견·전달·안전한 오류, 딜 도구 오류 위치(funds-pfv PR #20 1절 표의 모든 행, 예전 코드만 오는 형식, 허용 목록 밖 경로·사유·글을 버리는 경우, `tests/fixtures/location-cases.mjs`의 이름·번호·지시문 모양 경로를 `#key`로 바꾸거나 버리는지, 위치 11개 이상과 1000 이상 번호. 같은 표를 국가연구개발·보조금·인사노무 시험도 씀), 인수 거부(빈 `topics` 포함), 자식 환경 변수 제한, 인출 점검·상환 배분 설명
- `tests/stdio/location-fields.test.mjs`: 오류 위치 필드 목록(`src/domains/stdio/location-fields.ts`)의 모든 이름이 그 도메인의 공개 파일(도구 설명, 문서, E2E 요청)에 이미 있는지, 도구 설명과 E2E 요청에 나온 입력 칸이 목록에서 빠지지 않았는지(입력 칸이 아닌 이름은 시험 안의 목록에 따로 적음). 다섯 stdio 도메인 공통.
- `tests/funds-pfv/e2e.test.mjs`: `AGENTLINK_FUNDS_PFV_E2E_PYTHON`(도메인 의존 패키지와 Core 0.11.26을 설치한 Python)과 `AGENTLINK_FUNDS_PFV_E2E_PYTHONPATH`(funds-pfv의 `src`)를 지정하면 실제 자식으로 실행합니다. 도메인의 합성 예시(`examples/pfv-loan-drawdown.synthetic.json`, `examples/pfv-project-monitoring.synthetic.json`)로 인출 전 점검과 월간 모니터링 자료를 만들고, 약정 값을 비운 인출 점검이 `not_supplied`·정보 요청·`needs_information`을 내는지, 기한을 비운 모니터링 자료가 `needs_information`인지, `P-BANK1`·`HONG-GILDONG`·`GILDONG7`·`hongkd01` 거래처 ID가 값 없이 거부되는지, 딜 도구와 인출 점검·모니터링·펀드 도구의 오류가 위 표의 코드와 위치를 값 없이 돌려주는지, 금액을 비운 트랜치가 `needs_information`이고 0을 채우면 `ok`인지, 검색 0건이 `needs_information`인지 확인합니다. 지정하지 않으면 건너뜁니다.
- `tests/consumer/wrong-inputs.e2e.test.mjs`: 같은 환경 변수로 인사노무, PFV, 펀드 도구에 틀린 입력을 하나씩 넣어, 직접 부른 결과와 이 서버를 거친 결과가 오류 위치의 `#key` 말고는 같은지, 넣은 값과 지어 넣은 칸 이름이 돌아오지 않는지 확인합니다. 칸은 `request` 같은 인자 안과 인자 옆(도구 인자 맨 위)에 모두 넣어 봅니다. 위치가 많거나 길 때도 봅니다.
