# 국가연구개발 도메인 브리지 (옵트인)

`agentlink-domain-rnd`의 stdio MCP를 상위 서버에 `rnd_` 접두사로 노출합니다. 보조금 브리지(`docs/SUBSIDY_DOMAIN_BRIDGE.md`)를 복제한 구조이며, `AGENTLINK_RND_MCP_*` 환경 변수 중 하나라도 설정했을 때만 켜집니다. 설정하지 않으면 도구가 등록되지 않고 `agentlink_bridge_status`의 `rnd`는 `not_configured`입니다. 세무·보조금 도구와 상태에는 영향을 주지 않습니다.

## 도구

| 상위 도구 | 도메인 도구 | 입력 |
| --- | --- | --- |
| `rnd_status` | `status` | 없음 |
| `rnd_search_sources` | `search_sources` | 선택 `query`(최대 500자), nullable `filters`(문자열→문자열), `limit` 1–100 |
| `rnd_get_source` | `get_source` | `source_id` 1–200자 |
| `rnd_list_programs` | `list_programs` | 선택 `limit` 1–500 |
| `rnd_list_review_queue` | `list_review_queue` | 선택 `limit` 1–500, `offset` 0 이상 |
| `rnd_get_rule` | `get_rule` | `card_id` 1–200자 |
| `rnd_search_rules` | `search_rules` | 선택 `query`(최대 500자), `limit` 1–100 |
| `rnd_get_source_evidence` | `get_source_evidence` | `source_id` 1–200자, 선택 `limit` 1–200(설치된 Core 0.11.6은 100까지만 받음) |
| `rnd_list_review_tasks` | `list_review_tasks` | nullable `status`·`kind`(최대 80자), 선택 `limit` 1–500, `offset` |
| `rnd_review_settlement_finances` | `review_settlement_finances` | `request` 객체(`rnd-settlement-review-input.v1`) |
| `rnd_precheck_equipment_purchase` | `precheck_equipment_purchase` | `request` 객체(`rnd-equipment-precheck-input.v1`) |
| `rnd_precheck_rnd_expense` | `precheck_rnd_expense` | `request` 객체(`rnd-expense-precheck-input.v1`) |
| `rnd_review_researcher_payroll` | `review_researcher_payroll` | `request` 객체(`rnd-researcher-payroll-input.v1`) |
| `rnd_get_workflow_guide`(선택) | `get_workflow_guide` | nullable `workflow_id`(최대 80자), nullable `as_of_date`(`YYYY-MM-DD`) |
| `rnd_search_agency_rules` | `search_agency_rules` | `query` 1–200자, 선택 nullable `agency`(최대 40자)·`as_of`(`YYYY-MM-DD`), `limit` 1–30 |
| `rnd_compare_agency_rules` | `compare_agency_rules` | `topic` 1–200자, 선택 nullable `agencies`(최대 20곳)·`as_of`, `include_programs`, `limit` 1–30, `offset` 0 이상 |
| `rnd_get_agency_rule` | `get_agency_rule` | `article_id` 1–80자, 선택 nullable `as_of` |

### 일상 실무 흐름

처음이라면 `rnd_get_workflow_guide`로 시작하세요(domain-rnd `f4e3542`부터). `workflow_id` 없이 부르면 네 흐름(`rnd.practice.expense_precheck`, `rnd.practice.researcher_payroll`, `rnd.practice.equipment_purchase`, `rnd.practice.settlement_preparation`)을 보여 주고, 하나를 골라 부르면 모을 자료·순서·다음에 부를 도구를 알려 줍니다. 아래 표도 같은 흐름입니다.

| 언제 | 담당자가 하는 일 | 도구 |
|---|---|---|
| 연구비를 쓸 때마다(결제 전이나 직후) | 연구재료비·연구활동비·위탁연구개발비·수당·간접비 한 건의 기간·잔액·결제 수단·증빙 확인 | `rnd_precheck_rnd_expense` |
| 장비를 살 때 | 사전 승인이 필요한지, 완료 기한이 언제인지 확인 | `rnd_precheck_equipment_purchase` |
| 매월 인건비를 줄 때 | 연구원별 참여율 합계(월 상한), 동시 수행 과제 수, 참여율 기준 금액과 지급액, 현금·현물 예산 잔액 확인 | `rnd_review_researcher_payroll` |
| 집행 점검과 연차 정산 | 비목별 집행률, 빠진 증빙, 반납 후보 정리 | `rnd_review_settlement_finances` |

업무 안내의 출력은 `pfv_get_workflow_guide`·`funds_get_workflow_guide`와 모양이 다릅니다. 펀드·PFV 안내는 `{workflows: [{steps…}]}` 목록이고, 국가연구개발 안내는 Core 실무 답변 `practitioner-answer.v1`입니다.

- `workflow_id` 없이 부르면 `answer_status=needs_need_selection`이고 `candidate_needs`에 네 흐름이 있습니다.
- 흐름을 고르면 `evidence_checklist`(누구에게 무엇을 받을지), `procedure_steps`, `next_actions`를 읽습니다.
- `next_actions[].tool.name`은 도메인 이름(예: `precheck_rnd_expense`)입니다. 이 서버에서는 앞에 `rnd_`를 붙여 `rnd_precheck_rnd_expense`로 부릅니다. 브리지는 이름을 바꾸지 않고 그대로 전달합니다.
- `next_actions`의 `request` 뼈대에는 `schema_version`, `workflow_id`, `as_of_date`만 채워져 있습니다. 뼈대를 그대로 보내면 연구비·인건비·정산 도구는 `*_invalid` 오류를 냅니다. 사실을 채운 뒤 부르세요.
- 안내는 아무것도 점검하지 않으므로 `answer_status`는 `needs_facts`나 `needs_need_selection`이고 `result_state`는 `may_read_as_ok=false`입니다. 안내 결과를 "준비 끝"으로 읽지 마세요.

결과를 읽을 때는 `result_state`와 `precheck_outcome`·`payroll_outcome`을 먼저 봅니다. 법정 숫자(참여율 상한, 동시 수행 과제 수 등)가 그 날짜에 등록되어 있지 않으면 그 점검은 멈추고(`stopped_legal_figure_missing`), 검토할 점이 함께 있어도 결과는 `ok`가 아닙니다. 연구원을 하나도 넣지 않은 인건비 점검은 `needs_information`(연구원 입력 없음)입니다. 0건이나 멈춘 결과를 "문제 없음"으로 읽지 마세요.

### 급여 개인정보

네 계산 도구(`rnd_review_researcher_payroll`, `rnd_precheck_rnd_expense`, `rnd_review_settlement_finances`, `rnd_precheck_equipment_purchase`)는 모두 사람과 거래처를 가명 ID(`researcher_ref`, `counterparty_ref`, `case_ref`)·문서번호와 숫자로만 받습니다. 정산 검토와 장비 사전점검은 domain-rnd `6106e77`(Core 0.11.6)부터 이 경계를 거칩니다. 도메인은 Core 불투명 ID 경계(`opaque-input-boundary.v1`)로 이름 필드, 주민등록번호·사업자등록번호·전화번호·계좌·카드 번호 모양의 값(공백으로 나눈 `010 1234 5678`, `900101 1234567` 포함)을 거부하며, 거부할 때 값을 되풀이하지 않습니다. 이 서버는 그 거부를 고정 문구의 `RND_DOMAIN_TOOL_ERROR`로 바꾸고, 도메인의 오류 문구는 그대로 옮기지 않습니다. 대화(LLM 문맥)로 돌아가는 것은 허용 목록의 코드(`domain_error_code`)와 아래 규칙으로 다시 만든 위치(`domain_error_locations`), 그 위치에 붙는 고정 한국어 안내(`domain_error_guidance`)뿐입니다. 거부 종류는 `domain_error_code`로 붙습니다. 개인정보 모양 입력이면 `OPAQUE_INPUT_BOUNDARY_VIOLATION`, 형식 오류면 `rnd_expense_precheck_invalid`·`rnd_researcher_payroll_invalid`·`rnd_settlement_review_invalid`·`rnd_equipment_precheck_invalid`·`rnd_workflow_guide_invalid`입니다. 그 밖의 오류 문구는 버립니다.

`OPAQUE_INPUT_BOUNDARY_VIOLATION`에는 어느 칸이 왜 거부됐는지가 `domain_error_locations`로 붙습니다(예: `[{ "path": "/researchers/0/researcher_ref", "reason": "NAME_SHAPED_ID" }]`). 위치의 경로 마디는 이 서버에 둔 그 도메인의 입력 필드 이름 목록(이 저장소의 도구 설명·문서·E2E 요청에 이미 나온 입력 칸 이름만 고른 닫힌 목록이며 결과 키와 내부 키는 넣지 않음)에 있거나 도구의 최상위 인자 이름일 때만 그대로 나가고, 목록에 없는 이름은 모양과 관계없이 `#key`로 바뀝니다(예: `/case/hong_gildong` → `/case/#key`, `/HONG-GILDONG/counterparty_ref` → `/#key/counterparty_ref`). 배열 번호는 3자리까지 그대로 나가고, 1000 이상이면 자리만 `#n`으로 가립니다(예: `/researchers/#n/researcher_ref`). 한 경로의 숫자는 모두 합쳐 4자리까지이고 번호 두 개가 연달아 올 수 없습니다. 위치가 10개를 넘거나 전체 600자를 넘으면 앞의 것만 주고 `domain_error_locations_truncated: true`를 붙입니다. 돌려주는 위치 가운데 형식이나 사유가 맞지 않거나, 번호 규칙을 어기거나(`/010/1234/5678`, 앞자리 0), 마디가 8개를 넘는 것이 있으면 위치를 모두 버리고 코드만 남깁니다. 도메인은 위치에 값을 싣지 않고, 이 서버도 목록 밖 이름을 지우므로 거부된 값과 호출한 쪽이 정한 키는 돌아가지 않습니다. 그래도 목록에 있는 필드 이름과 4자리 이하 번호는 나갈 수 있으니 이름이나 번호를 키로 쓰지 마세요.

### 연구원·거래처 ID 형식

domain-rnd `f4e3542`(Core 0.11.4)부터 `researcher_ref`와 `counterparty_ref`는 엄격 ID 칸입니다. domain-rnd `3b8ea06`(Core 0.11.5)부터는 이 칸이 구조가 아니라 "이름으로 읽히는지"를 봅니다. 그래서 0.11.4가 거부하던 낱말 접두어 코드(`researcher-001`, `ext-expert-3`, `LG-ELEC-01`)는 이제 받고, 0.11.4가 통과시키던 이름 + 숫자(`GILDONG7`, `hongkd01`)는 거부합니다. 지금 받는 모양과 거부하는 모양은 다음과 같습니다.

| 받음 | 거부(`NAME_SHAPED_ID`, 값은 오류에 나오지 않음) |
|---|---|
| 영문 접두어 + 선택 구분자(`-` `_` `.` `:`) + 숫자가 든 부분: `R-001`, `R001`, `EMP-0001`, `V-0007`, `CP-2026-0001`, `researcher-001`, `ext-expert-3`, `LG-ELEC-01` | 로마자 이름: `HONG-GILDONG`, `kim_cheolsu`, `HongGildong` |
| 접두어 + 구분자 + 16진 8자 이상(`py-e545e86321bae63b`), uuid(숫자로 시작해도 받음) | 이름 + 숫자: `GILDONG7`, `hongkd01`, `kim-1-bae` |
| | 숫자 뒤의 이름 `R-001-HONG`, 다른 낱말 뒤의 성 `emp-kim-01`·`vendor-park-2`, 한국어 음절처럼 읽히는 회사 이름 `CPTY_SAMSUNG_01`·`HANA-BANK` |

모양만 보는 검사라서 성만 붙인 번호(`KIM01`), 이니셜(`hkd01`), 한국어 음절로 읽히지 않는 회사 이름(`HYUNDAI-01`, `KAKAO-01`, `LG-ELEC-01`)은 통과합니다. 이런 값도 넣지 말고 `R-001`처럼 기관 안에서만 뜻이 통하는 번호를 쓰세요. Core 0.11.4가 접두어 + 16진 16자 참조의 약 5%를 잘못 거부하던 한계는 0.11.5에서 약 3%로 줄었습니다(숫자 10자리 이상이 이어지는 무작위 16진은 계좌번호와 모양으로 구별할 수 없어 여전히 거부). 거부를 피해야 하면 16진 32자 이상이나 uuid를 쓰세요. 입력과 출력은 로그에 남기지 않습니다. 결과에는 가명 ID와 금액만 들어 있으므로, ID와 실제 사람의 대조는 기관 안 급여대장에서 하고 대화에 옮기지 마세요. 이 동작은 `tests/rnd/bridge.test.mjs`(R9 값을 되풀이하는 가짜 도메인, R10 위치 전달과 호출자 키를 `#key`로 바꿈, R10b 이름·번호·지시문 모양 경로)와 `tests/rnd/e2e.test.mjs`(실제 도메인에 주민등록번호 모양 ID, 이름 필드, 로마자 이름 ID를 넣어 봄)로 확인합니다.

### 도구 설명에서 옮긴 입력 규칙

도구 설명은 언제 쓰는지, 예시 질문, 꼭 필요한 입력, 하지 않는 것만 짧게 적습니다(도구마다 300자 이하). 칸 이름과 고를 수 있는 값은 입력 설명에, 그 밖의 자세한 규칙은 이 문서에 있습니다. `/`로 나눈 것은 고를 수 있는 값입니다.

연구비 집행 사전점검(`rnd_precheck_rnd_expense`)의 `category_id`는 `research_material`, `research_activity`, `commissioned_rnd`, `international_joint_rnd`, `rnd_burden`, `research_allowance`, `security_allowance`, `research_innovation`, `indirect`입니다. 장비는 `rnd_precheck_equipment_purchase`, 인건비와 학생인건비는 `rnd_review_researcher_payroll`로 봅니다. 사실 값은 참·거짓, 원 단위 정수, 짧은 코드, 날짜이거나 `{"status": "verified" / "unverified" / "conflict", "value": ...}`입니다.

| 묶음 | 칸 |
|---|---|
| `case` | `{case_ref, category_id, amount_krw, occurred_on, counterparty_ref}` |
| `agreement_facts` | `{period_start, period_end, category_budget_krw, category_spent_krw, institution_act_art2_item3_letter, simplified_inspection_rule_adopted, simplified_inspection_used_this_project_year_krw}` |
| `payment_facts` | `{payment_method (research_card / corporate_card_before_research_card / bank_transfer / cash), cash_reason_code, post_period_cost_kind, activity_kind (meeting / travel / service / other), material_purchase}` |
| `evidence_facts` | `{purchase_request_or_quote, tax_invoice_or_card_slip, transaction_statement, inspection_record, meeting_minutes_with_attendee_refs, travel_order_and_report, contract_or_agreement, post_period_basis_document}` |

인건비 점검(`rnd_review_researcher_payroll`)의 칸입니다. `rate_percent`는 정수나 소수 둘째 자리까지의 문자열입니다.

| 묶음 | 칸 |
|---|---|
| `personnel_budget` | `{cash_budget_krw, cash_spent_before_month_krw, in_kind_budget_krw, in_kind_spent_before_month_krw, planned_cash_total_krw}` |
| `researchers` | `[{researcher_ref, role (pi / participant / student / support), employment (existing / new_hire), monthly_base_pay_krw, assignments [{project_ref, rate_percent, role_in_project (pi / participant), national_rnd (bool), starts_on, ends_on}], planned_cash_krw, planned_in_kind_krw, paid_cash_krw, paid_in_kind_krw}]` |
| `evidence_facts` | `{participation_registration_record, payroll_ledger, payment_transfer_record, in_kind_basis_document, other_project_participation_list, plan_change_approval}` |

정산 검토(`rnd_review_settlement_finances`)의 `category_code`는 `PERSONNEL`, `STUDENT_PERSONNEL`, `EQUIPMENT`, `RESEARCH_MATERIAL`, `COMMISSIONED_RND`, `INTERNATIONAL_JOINT_RND`, `RND_BURDEN`, `RESEARCH_ACTIVITY`, `RESEARCH_ALLOWANCE`, `SECURITY_ALLOWANCE`, `RESEARCH_INNOVATION`, `INDIRECT`입니다. 여러 해 협약은 그해 금액과 기간으로 연차마다 한 번씩 부릅니다(한 번에 최대 366일, 연차를 넘는 합계는 내지 않음).

장비 사전점검(`rnd_precheck_equipment_purchase`)에는 납품 예정일이나 계약일을 완료 사실로 넣지 않습니다. 모든 결과는 `final_decision=not_issued`, `decision_use_allowed=false`입니다.

`request`의 필드 규칙(연구개발 비목 코드 12개, 다년 과제는 연차마다 한 번 호출 등)은 도메인 리포가 검증합니다. 브리지는 객체 여부, 잘못된 UTF-16, 중첩 깊이 20, 인수 크기 256 KiB만 먼저 거부합니다. 정산 요청은 비용 행이 최대 200개라 보조금 브리지(64 KiB)보다 크게 잡았습니다.

## 발견 계약

연결 시 `tools/list`로 위 13개 필수 도메인 도구가 모두 있고 입력 스키마가 호환되는지 확인합니다. 네 계산 도구는 annotation(`readOnlyHint:true`, `destructiveHint:false`, `idempotentHint:true`, `openWorldHint:false`)도 일치해야 합니다. 하나라도 빠지거나 맞지 않으면 `RND_DOMAIN_TOOL_MISSING` 또는 `RND_DOMAIN_SCHEMA_MISMATCH`로 표시하고 모든 `rnd_` 도구를 비활성으로 둡니다. 따라서 자식은 정산 검토·장비 사전점검·연구비 집행 사전점검·인건비 점검 도구가 모두 있는 `agentlink-domain-rnd`(main `bd75ea8` 이상)여야 합니다. 계산 도구가 두 개뿐인 이전 버전은 연결되지 않습니다.

`rnd_get_workflow_guide`는 선택 도구입니다. 자식 `tools/list`에 같은 이름으로 있고 입력 스키마가 호환되며 annotation이 위 읽기 전용 값과 같을 때만 보입니다. 없으면 이 도구만 숨기고 나머지 13개는 그대로 씁니다. 이 도구는 domain-rnd main `f4e3542`부터 있습니다. 부처별 규정 도구 3개(`search_agency_rules`, `compare_agency_rules`, `get_agency_rule`)도 같은 방식의 선택 도구이고 `6277ea8`부터 있습니다. 지금 검증한 기준은 domain-rnd `642c43f`(Core `agentlink-processing` 0.11.15, [agentlink-platform-core](https://github.com/capitalparser/agentlink-platform-core) `e2e6687`)이고, 이때 17개 도구가 모두 보입니다. `642c43f`의 `tools/list` 입력 스키마와 annotation은 브리지 계약과 맞습니다(실제 자식으로 확인). `6106e77`과 비교하면 모든 도구에 선택 입력 `detail`이 더해졌습니다. 결과 맨 앞의 한국어 결론 `answer`와 `detail`(`full` 기본값, `summary`)은 [소비자 연동 안내](CONSUMER_CONTRACT.md#결론answer과-짧은-결과detail)를 보세요.

## 설정

| 환경 변수 | 설명 | 기본값 |
| --- | --- | --- |
| `AGENTLINK_RND_MCP_COMMAND` | Python 또는 설치된 `agentlink-rnd-domain` 실행 파일 | `python3` |
| `AGENTLINK_RND_MCP_ARGS` | 인자 JSON 문자열 배열. 형식이 틀리면 설정 오류 | `["-m","agentlink_domain_rnd"]` |
| `AGENTLINK_RND_MCP_PYTHONPATH` | 자식 `PYTHONPATH` override | 부모의 `PYTHONPATH` |
| `AGENTLINK_RND_MCP_STATE_ROOT` | 자식의 `AGENTLINK_SOURCE_MAINTENANCE_ROOT`로 전달하는 연구개발 전용 상태 루트 | 없음(번들 카탈로그 사용) |

```sh
AGENTLINK_RND_MCP_COMMAND=/path/to/rnd-venv/bin/agentlink-rnd-domain \
AGENTLINK_RND_MCP_ARGS='[]' \
AGENTLINK_RND_MCP_STATE_ROOT=/path/to/rnd-state \
node dist/index.js
```

자식 환경은 `PATH, HOME, LANG, LC_ALL, TZ, TMPDIR, PYTHONPATH`와 위 상태 루트만 전달합니다. 부모의 `AGENTLINK_SOURCE_MAINTENANCE_ROOT`는 넘기지 않으므로 보조금과 상태 루트를 공유하지 않습니다.

## 응답과 오류

성공 응답은 도메인의 `structuredContent`와 text를 그대로 전달합니다. 목록 결과는 FastMCP 형식 `{ "result": [...] }`를 유지합니다. 프로세스·프로토콜 실패와 자식의 `isError`는 `rnd-bridge-error.v1`의 `RND_DOMAIN_*` 코드와 고정 안전 메시지로 바꿉니다. 도메인의 `rnd_settlement_review_invalid` 같은 형식 오류 코드와 Core 개인정보 거부 코드는 `domain_error_code`로 함께 돌려줍니다(위 '급여 개인정보' 참고). 경로·stderr·예외 원문은 노출하지 않습니다. 호출 제한시간은 30초이며 생명주기는 보조금 브리지와 같습니다.

## 결과 읽기

네 계산 도구의 결과에는 Core `result_state`가 붙고, 브리지는 이를 해석하지 않고 그대로 전달합니다. domain-rnd `bd75ea8`(Core 0.11.3)부터 달라진 점은 다음과 같습니다.

- `result_state.completed_count`: 끝까지 한 점검 수. `checked_count`(시도한 점검 수)보다 작으면 상태 라벨 끝에 "; 끝까지 한 점검 M건(시도 N건)"이 붙고, 결과는 `ok`가 아닙니다.
- `rnd_review_settlement_finances`: 집행 내역이 0건이면 반납 후보 같은 다른 workpaper가 있어도 `report_status=no_expenses_in_supplied_data`이고 `ok`가 아닙니다(전에는 `exceptions_present`).
- `rnd_precheck_equipment_purchase`: `completed_count`는 결론까지 간 계산만 셉니다. 규정 적용 기간 밖이라 멈춘 계산이 있으면 `precheck_outcome=indeterminate_source_window`입니다.

domain-rnd `f4e3542`(Core 0.11.4)부터 달라진 점은 다음과 같습니다.

- `rnd_precheck_equipment_purchase`: 기본사업·긴급·시설 주목적 같은 예외에 기댄 계산은 그 근거를 `{"status": "verified"}`로 표시해야 끝까지 갑니다. 근거를 `true`나 `unverified`로만 넣으면 그 점검이 멈추고(`stops`에 "기한 분기 근거 미확보" 등) 결과는 `needs_information`입니다. 이때 `precheck_outcome`은 `completion_exception_evidence_required`나 `conditional_exception_candidate_evidence_required`입니다. 브리지는 이 값들을 고정 목록으로 보지 않고 그대로 전달합니다.
- `researcher_ref`·`counterparty_ref` 엄격 ID(위 '연구원·거래처 ID 형식').
- `rnd_get_workflow_guide` 추가(위 '일상 실무 흐름').

domain-rnd `3b8ea06`(Core 0.11.5)부터 달라진 점은 다음과 같습니다.

- `researcher_ref`·`counterparty_ref`: 낱말 접두어 + 번호는 받고 이름 + 숫자는 거부(위 '연구원·거래처 ID 형식').
- `rnd_precheck_equipment_purchase`: 늘어난 완료 기한에 기대고 그 근거가 `verified`이면 검토할 점(`review_point_count`)이 1건 붙고 '사람 확인 필요'에 `completion_deadline` 줄이 생깁니다. 상태는 `ok`일 수 있지만 사람이 근거를 확인해야 한다는 표시입니다.
- 결과가 `ok`일 때 `result_state.next_action_ko`는 Core 문장("결과를 원문·증빙과 대조하세요. 이 결과는 판정이 아닙니다.")입니다.

domain-rnd `6106e77`(Core 0.11.6)부터 달라진 점은 다음과 같습니다.

- `rnd_review_settlement_finances`와 `rnd_precheck_equipment_purchase`도 위 개인정보 경계를 거칩니다. 오류는 이 순서로 납니다. (1) 요청에 모르는 키가 있으면 키를 되풀이하지 않고 고정 `rnd_settlement_review_invalid`·`rnd_equipment_precheck_invalid`(`vendor_name`·`counterparty` 같은 이름 칸도 여기). (2) 알려진 칸에 번호 모양 값이 있으면 `OPAQUE_INPUT_BOUNDARY_VIOLATION`과 알려진 필드 경로만 담은 `domain_error_locations`. (3) 그다음 계산. 장비 사실을 `{"status": ..., "value": ...}`로 감싸면 경로 끝이 `/value`입니다.
- 정산 ID 칸(`expense_id`, `terms_id`, `evidence_id`, `project_id`, `budget_id`, `basis_id` 등)은 연구비 집행·인건비 도구와 같은 규칙을 씁니다. 영문자로 시작해야 하고, `-`·`.`·공백으로 이어진 숫자가 모두 합쳐 9자리 이상이면 `INVALID_OPAQUE_ID`입니다(`YYYYMMDD` 한 덩어리 날짜는 예외). 예전에 받던 문서번호 일부가 이제 거부되니 아래처럼 바꿔 넣으세요.

| 이제 거부 | 바꿔 넣는 예(통과) |
|---|---|
| `2026-0001`(숫자로 시작) | `EXP-2026-0001` |
| `A-123456789`(숫자 9자리) | `A-12345678`, `A-2026-0001` |
| `DOC-2026-03-15-0007`(대시로 나눈 날짜 + 일련번호) | `DOC-20260315-0007` |
| `TAX2026031500012`(날짜와 일련번호를 붙여 씀) | `TAX-20260315-00012` |
| `EXP-2026-03-15-01` | `EXP-20260315-01` |

  `E1`, `INV-20260315-0001`, `PO-26-000123`은 그대로 통과합니다. 이전에는 붙여 쓴 주민등록번호·전화번호(`9001011234567`)가 정산 ID로 받아들여져 작업표에 그대로 되풀이됐는데, 이제는 값 없이 거부됩니다. 정산의 사람·거래처 ID는 엄격 ID 칸이 아니라서 `HONG-GILDONG` 같은 이름 모양 값은 막지 않으니 이름을 넣지 마세요.
- 장비 사전점검의 코드 칸에 9자리 넘게 이어진 숫자를 담은 문자열(`DOC-2026-03-15-0007`)도 `LONG_DIGIT_RUN_PATTERN`으로 거부됩니다.
- 장비 완료일이 일반 기한보다 앞서면 예외 근거가 `verified`든 아니든 '늘어난 완료 기한 … 기댐' 줄과 검토할 점이 붙지 않고, 근거 미확인으로 멈추지도 않습니다.

domain-rnd `642c43f`(Core 0.11.15)는 앞 기준 `270522b`와 도구 이름, 입력이 같고 세무의 연구ㆍ인력개발비 세액공제로 가는 연결이 더해졌습니다. `270522b`(Core 0.11.15)는 그 앞 기준 `0fa4dbf`와 도구 이름, 입력이 같고 규칙과 회계 기준서를 잇는 표시만 바뀌었습니다. `0fa4dbf`(Core 0.11.15)는 그 앞 기준 `6277ea8`과 도구 이름, 입력이 같고 답마다 [어디서 온 자료인지](CONSUMER_CONTRACT.md#답이-어디서-온-자료인지)가 붙습니다. `6277ea8`(Core 0.11.12)은 그 앞 기준 `ff44dcf`에 [부처마다 다른 규정](CONSUMER_CONTRACT.md#부처마다-다른-규정)을 찾고 견주는 도구 3개가 더해졌고, 나머지 14개의 이름과 인자는 같습니다. 연구개발비 사용 기준(제2026-82호)의 시행일을 발령일로 잘못 적던 것도 2027-01-01로 고쳤습니다.

domain-rnd `ff44dcf`(Core 0.11.11)는 그 앞 기준 `dd3b541`(Core 0.11.8)와 도구 이름, 도구 인자가 같습니다. `rnd_search_rules`의 규칙마다 닿는 회계 주제(`accounting_topics`)와 업무 주제(`work_topics`)가 붙고, 검색어 `accounting:<주제>`, `work:<주제>`, `work:<업무>`로 이어진 규칙만 찾습니다([규칙이 닿는 주제](CONSUMER_CONTRACT.md#규칙이-닿는-주제)). `rnd_get_rule`에는 [조문 사이의 관계](CONSUMER_CONTRACT.md#조문-사이의-관계)가 붙습니다.

domain-rnd `dd3b541`(Core 0.11.8)는 앞 기준 `29833aa`와 도구 이름, 도구 인자가 같습니다. `rnd_search_rules`는 카드의 점검 목록이나 칸 이름에만 있는 낱말로는 더는 찾지 않습니다. 예를 들어 "입찰"은 이제 0건이며, 규칙이 없다는 확인이 아닙니다.

domain-rnd `29833aa`(Core 0.11.6)는 바로 앞 기준 `ce24ca1`과 도구 이름, 도구 인자가 같고, 실무 낱말로 규칙을 찾는 시험에서 10개 중 10개를 찾습니다(앞 기준은 7개).

domain-rnd `ce24ca1`(Core 0.11.6)부터 `rnd_search_rules`의 제재부가금 상한 규칙이 이미 공포된 개정(국가연구개발혁신법 제32조, 2027-03-16 시행)도 함께 알립니다. 지금 기준과 바뀔 내용을 나눠 적으며, 사람이 원문과 대조하기 전입니다. 다른 규칙에 안내가 없다고 해서 개정이 없다는 뜻은 아닙니다. 도구 이름, 인자, 계산은 `1f83dc0`과 같습니다.

domain-rnd `1f83dc0`(Core 0.11.6)부터 달라진 점은 다음과 같습니다.

- 장비 사전점검의 기준일이 2028-01-01 이후이면 등록된 금액 기준이 없으므로 금액을 보는 요건만 멈춥니다. 금액을 보지 않는 요건은 그대로 점검하고, 멈춘 요건이 있으면 결과는 `ok`가 아닙니다.
- 인건비 점검에서 참여율로 계산한 금액과 지급액을 비교하려면 `researchers.assignments`의 역할(`role_in_project`), 시작일(`starts_on`), 종료일(`ends_on`)과 계획 금액(`planned_cash_krw`, `planned_in_kind_krw`)이 필요합니다. 비우면 빠진 입력으로 묻습니다.
- 정산 금액이 전체인지, 입력한 집행만 더한 것인지 구분해 알려 줍니다. 비목이 없는 집행은 따로 표시합니다.

## 시험

- `tests/rnd/bridge.test.mjs`: 옵트인, 설정 파싱, 가짜 stdio 자식 발견·전달, 도구 누락 시 비활성, 자식 불가 시 세무 유지, 인수 거부, 오류 위치 전달(R10), 업무 안내가 없는 옛 자식(R11), 업무 안내 설명과 전달(R12), 설명과 문서에 남긴 ID 규칙(R13)
- `tests/rnd/e2e.test.mjs`: `AGENTLINK_RND_E2E_PYTHON`에 `agentlink-domain-rnd[mcp]`(`0fa4dbf` 이상)와 Core 0.11.15를 설치한 Python을 지정하면 실제 자식으로 17개 도구 발견과 네 계산 도구를 확인합니다. 집행 0건 정산 검토가 `no_expenses_in_supplied_data`이고 `completed_count`가 전달되는지, 사실이 빈 집행 사전점검과 연구원 0명 인건비 점검이 `ok`가 아닌지, 개인정보 모양 입력과 로마자 이름·이름 + 숫자 ID(`HONG-GILDONG`, `GILDONG7`, `hongkd01`: `NAME_SHAPED_ID`, 위치만 전달)가 값 없이 거부되고 낱말 접두어 ID(`researcher-001`)는 통과하는지, 업무 안내가 `practitioner-answer.v1`이고 `ok`가 아니며 `next_actions`의 도구가 모두 `rnd_` 이름으로 있는지, 정산 문서번호(`EXP-2026-0001` 통과, `2026-0001`·`DOC-2026-03-15-0007` 거부)와 장비 사실의 전화번호가 값 없이 거부되고 모르는 키가 고정 코드로만 돌아오는지도 봅니다. 지정하지 않으면 건너뜁니다.
