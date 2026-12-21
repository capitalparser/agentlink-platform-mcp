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
| `rnd_get_source_evidence` | `get_source_evidence` | `source_id` 1–200자, 선택 `limit` 1–200 |
| `rnd_list_review_tasks` | `list_review_tasks` | nullable `status`·`kind`(최대 80자), 선택 `limit` 1–500, `offset` |
| `rnd_review_settlement_finances` | `review_settlement_finances` | `request` 객체(`rnd-settlement-review-input.v1`) |
| `rnd_precheck_equipment_purchase` | `precheck_equipment_purchase` | `request` 객체(`rnd-equipment-precheck-input.v1`) |
| `rnd_precheck_rnd_expense` | `precheck_rnd_expense` | `request` 객체(`rnd-expense-precheck-input.v1`) |
| `rnd_review_researcher_payroll` | `review_researcher_payroll` | `request` 객체(`rnd-researcher-payroll-input.v1`) |

### 일상 실무 흐름

국가연구개발 도메인에는 업무 안내 도구(`get_workflow_guide`)가 없어서, 어떤 도구를 언제 쓰는지는 각 도구 설명과 `rnd_status` 설명에 적어 두었습니다.

| 언제 | 담당자가 하는 일 | 도구 |
|---|---|---|
| 연구비를 쓸 때마다(결제 전이나 직후) | 연구재료비·연구활동비·위탁연구개발비·수당·간접비 한 건의 기간·잔액·결제 수단·증빙 확인 | `rnd_precheck_rnd_expense` |
| 장비를 살 때 | 사전 승인이 필요한지, 완료 기한이 언제인지 확인 | `rnd_precheck_equipment_purchase` |
| 매월 인건비를 줄 때 | 연구원별 참여율 합계(월 상한), 동시 수행 과제 수, 참여율 기준 금액과 지급액, 현금·현물 예산 잔액 확인 | `rnd_review_researcher_payroll` |
| 집행 점검과 연차 정산 | 비목별 집행률, 빠진 증빙, 반납 후보 정리 | `rnd_review_settlement_finances` |

결과를 읽을 때는 `result_state`와 `precheck_outcome`·`payroll_outcome`을 먼저 봅니다. 법정 숫자(참여율 상한, 동시 수행 과제 수 등)가 그 날짜에 등록되어 있지 않으면 그 점검은 멈추고(`stopped_legal_figure_missing`), 검토할 점이 함께 있어도 결과는 `ok`가 아닙니다. 연구원을 하나도 넣지 않은 인건비 점검은 `needs_information`(연구원 입력 없음)입니다. 0건이나 멈춘 결과를 "문제 없음"으로 읽지 마세요.

### 급여 개인정보

`rnd_review_researcher_payroll`과 `rnd_precheck_rnd_expense`는 사람과 거래처를 가명 ID(`researcher_ref`, `counterparty_ref`, `case_ref`)와 숫자로만 받습니다. 도메인은 Core 불투명 ID 경계(`opaque-input-boundary.v1`)로 이름 필드, 주민등록번호·사업자등록번호·전화번호·계좌·카드 번호 모양의 값을 거부하며, 거부할 때 값을 되풀이하지 않습니다. 이 서버는 그 거부를 고정 문구의 `RND_DOMAIN_TOOL_ERROR`로 바꾸므로, 도메인이 오류 문구에 무엇을 적든 대화(LLM 문맥)로 돌아가지 않습니다. 거부 종류만 `domain_error_code`로 붙습니다. 개인정보 모양 입력이면 `OPAQUE_INPUT_BOUNDARY_VIOLATION`(어느 필드인지는 호출한 쪽이 정한 키 이름이라 붙이지 않음), 형식 오류면 `rnd_expense_precheck_invalid`·`rnd_researcher_payroll_invalid`·`rnd_settlement_review_invalid`·`rnd_equipment_precheck_invalid`입니다. 그 밖의 오류 문구는 버립니다. 이 경계는 번호 모양 값과 이름 필드를 찾는 구조 검사라서, ID 자리에 넣은 로마자 이름(예: `HONG-GILDONG`)은 걸러지지 않고 결과에 그대로 나옵니다. ID에는 `R-001`처럼 기관 안에서만 뜻이 통하는 코드를 쓰세요. 입력과 출력은 로그에 남기지 않습니다. 결과에는 가명 ID와 금액만 들어 있으므로, ID와 실제 사람의 대조는 기관 안 급여대장에서 하고 대화에 옮기지 마세요. 이 동작은 `tests/rnd/bridge.test.mjs`(R9, 값을 되풀이하는 가짜 도메인)와 `tests/rnd/e2e.test.mjs`(실제 도메인에 주민등록번호 모양 ID와 이름 필드를 넣어 봄)로 확인합니다.

`request`의 필드 규칙(연구개발 비목 코드 12개, 다년 과제는 연차마다 한 번 호출 등)은 도메인 리포가 검증합니다. 브리지는 객체 여부, 잘못된 UTF-16, 중첩 깊이 20, 인수 크기 256 KiB만 먼저 거부합니다. 정산 요청은 비용 행이 최대 200개라 보조금 브리지(64 KiB)보다 크게 잡았습니다.

## 발견 계약

연결 시 `tools/list`로 위 13개 도메인 도구가 모두 있고 입력 스키마가 호환되는지 확인합니다. 네 계산 도구는 annotation(`readOnlyHint:true`, `destructiveHint:false`, `idempotentHint:true`, `openWorldHint:false`)도 일치해야 합니다. 하나라도 빠지거나 맞지 않으면 `RND_DOMAIN_TOOL_MISSING` 또는 `RND_DOMAIN_SCHEMA_MISMATCH`로 표시하고 모든 `rnd_` 도구를 비활성으로 둡니다. 따라서 자식은 정산 검토·장비 사전점검·연구비 집행 사전점검·인건비 점검 도구가 모두 있는 `agentlink-domain-rnd`(main `bd75ea8` 이상)여야 합니다. 계산 도구가 두 개뿐인 이전 버전은 연결되지 않습니다.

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

## 시험

- `tests/rnd/bridge.test.mjs`: 옵트인, 설정 파싱, 가짜 stdio 자식 발견·전달, 도구 누락 시 비활성, 자식 불가 시 세무 유지, 인수 거부
- `tests/rnd/e2e.test.mjs`: `AGENTLINK_RND_E2E_PYTHON`에 `agentlink-domain-rnd[mcp]`를 설치한 Python을 지정하면 실제 자식으로 발견과 네 계산 도구를 확인합니다. 집행 0건 정산 검토가 `no_expenses_in_supplied_data`이고 `completed_count`가 전달되는지, 사실이 빈 집행 사전점검과 연구원 0명 인건비 점검이 `ok`가 아닌지, 개인정보 모양 입력이 값 없이 거부되는지도 봅니다. 지정하지 않으면 건너뜁니다.
