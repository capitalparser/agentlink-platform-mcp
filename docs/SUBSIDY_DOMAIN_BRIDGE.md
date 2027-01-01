# 보조금 도메인 브리지 (옵트인)

[agentlink-domain-subsidy](https://github.com/capitalparser/agentlink-domain-subsidy)의 stdio MCP를 로컬 자식으로 실행하고, 도구를 `subsidy_` 접두사로 보여 줍니다. `AGENTLINK_SUBSIDY_MCP_*` 환경 변수 중 하나라도 설정했을 때만 켜집니다. 설정하지 않으면 도구가 등록되지 않고 `agentlink_bridge_status`의 `subsidy`는 `not_configured`입니다. 세무와 다른 도메인에는 영향을 주지 않습니다.

기준 도메인은 `006ae40`(패키지 0.2.0, Core `agentlink-processing` 0.11.15)입니다. 앞 기준 `2ac8a14`와 도구 이름, 입력이 같고, 집행 기한과 반환 규칙에 세무의 손금산입 요건으로 가는 연결이 더해졌습니다. `2ac8a14`는 그 앞 기준 `2707170`과 도구 이름, 입력이 같고, `subsidy_search_rules`의 규칙에서 검증 기록 두 칸(`technical_validation`, `citation_review`)이 빠져 답이 절반 아래로 줄었습니다. 두 칸은 `subsidy_get_rule`에 있습니다. `2707170`은 `efea471`(Core 0.11.12)과 도구 이름, 입력이 같고 답마다 [어디서 온 자료인지](CONSUMER_CONTRACT.md#답이-어디서-온-자료인지)가 붙습니다. `efea471`은 앞 기준 `6534594`(Core 0.11.11)에 [부처마다 다른 규정](CONSUMER_CONTRACT.md#부처마다-다른-규정)을 찾고 견주는 도구 3개가 더해졌고, 나머지 16개의 이름과 인자는 같습니다.

`6534594`는 그 앞 기준 `3cf8a26`(Core 0.11.8)와 도구 이름, 도구 인자, annotation은 같습니다. `subsidy_search_rules`의 규칙마다 닿는 회계 주제(`accounting_topics`)와 업무 주제(`work_topics`)가 붙고, 검색어 `accounting:<주제>`, `work:<주제>`, `work:<업무>`로 이어진 규칙만 찾습니다([규칙이 닿는 주제](CONSUMER_CONTRACT.md#규칙이-닿는-주제)). `subsidy_get_rule`에는 [조문 사이의 관계](CONSUMER_CONTRACT.md#조문-사이의-관계)가 붙습니다. `6f93184`와 견주면 `subsidy_search_rules`는 카드의 점검 목록이나 칸 이름에만 있는 낱말로는 더는 찾지 않습니다. 그래서 주제가 다른 규칙이 덜 섞입니다.

`6f93184`는 그 앞 기준 `a7d5627`과 도구 이름, 도구 인자, annotation은 같고, 실무 낱말로 규칙을 찾는 시험에서 10개 중 10개를 찾습니다(앞 기준은 5개).

`a7d5627`은 `56284a3`과 비교하면 모든 도구에 선택 입력 `detail`이 더해졌고(그 밖에는 스키마 제목만 다름), 나머지 입력과 annotation은 같습니다. 결과 맨 앞의 한국어 결론 `answer`와 `detail`(`full` 기본값, `summary`)은 [소비자 연동 안내](CONSUMER_CONTRACT.md#결론answer과-짧은-결과detail)를 보세요. `a7d5627`에서 점검이 달라진 점은 다음과 같습니다.

- 정산 검토에서 비목에 연결되지 않은 집행은 비목 합계에서 말없이 빠지지 않고 따로 검토할 점으로 나옵니다.
- 예산이 연결되지 않은 비목은 예산 0원으로 비교하지 않고 비교하지 못한 상태로 표시합니다. 그 비목에 교부액이 있으면 전체 결과는 `ok`가 아니라 `needs_information`이고, `current.budgets`를 빠진 입력으로 묻습니다. 교부액이 0원인 비목은 묻지 않습니다. 예산을 없앤 비목이면 0원을 적으세요.

`56284a3`은 Core 고정만 올리고 시험을 더한 판이라 `tools/list`(도구 이름·입력 스키마·annotation)와 결과 형식이 `43cf0a8`과 같고, 이 서버에서 바꾼 것은 없습니다. Core 0.11.6부터는 공백으로 나눈 주민등록번호·전화번호(`010 1234 5678`, `900101 1234567`)도 개인정보 모양으로 보고 값 없이 거부합니다. 아래는 `43cf0a8`(Core 0.11.5)에서 바뀐 것입니다. `tools/list`의 도구 이름·annotation은 그 전 기준 `55d0095`(Core 0.11.4)와 같고, 입력 스키마는 목록 도구 6개의 스키마 제목(`search_sources_toolArguments` → `search_sources_rowsArguments` 등)만 바뀌었습니다. 바뀐 동작은 두 가지입니다. 지출 사전 점검의 `case.counterparty_ref`가 엄격 ID 칸이 되었고(아래 '응답, 오류, 개인정보'), 블록이 `ok`일 때 `result_state.next_action_ko`가 "결과를 원문·증빙과 대조하세요. 이 결과는 판정이 아닙니다."로 바뀌었습니다. `55d0095`부터 붙은 `result_state`는 아래 '결과 읽기'를 보세요.

## 일상 실무 흐름

보조사업 담당자가 반복하는 일과 도구입니다. `subsidy_status` 설명에는 지출 전, 매월, 정산 때 쓰는 도구만 적어 두었습니다.

| 누가 | 언제 | 하는 일 | 도구 |
|---|---|---|---|
| 보조사업자 | 신청 준비 | 준비할 정보 확인, 준비 상태 대조 | `subsidy_get_workflow_guide`(`recipient.application`) → `subsidy_check_workflow_readiness` |
| 보조사업자 | 지출할 때마다(결제 전) | 기간·예산 잔액·금액 기준·증빙 계획 확인 | `subsidy_precheck_subsidy_expense` |
| 보조사업자 | 매월·분기 | 예산과 집행, 집행과 증빙 금액 대조 | `subsidy_reconcile_workflow_finances`, 안내 `recipient.execution` |
| 보조사업자 | 정산 | 비목별 집행률, 빠진 증빙 종류, 반납 후보 정리 후 점검 보고서 | `subsidy_review_settlement_finances` → `subsidy_build_verification_report`(`recipient.settlement`) |
| 교부기관 | 신청·정산 검토 | 검토 항목 대조와 기간별 보고서 | `subsidy_get_workflow_guide`(`grantor.application_review`, `grantor.settlement_review`) → `subsidy_check_workflow_readiness` 또는 `subsidy_build_verification_report` |
| 국가연구개발 과제 | 신청 준비 | 안내 `rnd.application_preparation`은 국가연구개발 도메인으로 넘깁니다 | `rnd_` 도구([국가연구개발 도메인 브리지](RND_DOMAIN_BRIDGE.md)) |

## 결과 읽기

`55d0095`부터 다음 다섯 도구에도 Core `result_state`가 붙습니다(지출 사전 점검은 전부터 있었습니다). 먼저 `result_state`를 보고, 그다음 각 도구의 `report_status`·`status`를 봅니다. 브리지는 이 값을 해석하거나 바꾸지 않고 그대로 전달합니다.

| 도구 | `ok`가 아닌 경우(모두 `needs_information`) |
|---|---|
| `subsidy_reconcile_workflow_finances` | 빈 목록(예산·집행·증빙 금액 중 하나라도 0건), `population_state`가 `partial`·`unknown` |
| `subsidy_review_settlement_finances` | 빈 예산·집행, 일부 자료, 배분 방식 빈칸(`settlement_inputs.allocation_method`), 사업비 0원인데 비례 배분. 정산보고서 초안(`report_draft.markdown`)의 첫 줄에 "결과 상태: …"가 붙습니다 |
| `subsidy_check_workflow_readiness` | 보고하지 않은 항목, `missing`·`not_applicable` 항목 |
| `subsidy_build_verification_report` | 위와 같고, `provided`인데 확인일이 기간 밖인 항목 |
| `subsidy_query_edition_history`(요약 모드만) | 0건("묶음 자료 범위에 0건"이며 그런 판이 없다는 확인이 아님), 뒤에 읽을 쪽이 남은 쪽 |

개정 이력 요약은 쪽 단위로 읽습니다. 예를 들어 전체 47건 중 첫 20건을 받은 쪽은 `ok`가 아니고, `result_state.information_requests`에 `request_id: "next_page"` 요청이 붙습니다. 요청 문장은 "이 쪽은 전체 47건 중 20건(1~20번째)입니다. 남은 27건은 offset=20과 이 응답의 snapshot_id로 다음 쪽을 불러 읽으세요." 같은 모양입니다. 응답의 `pagination.next_offset`과 `pagination.snapshot_id`를 그대로 넣어 다시 부르면 되고, 마지막 쪽만 `ok`가 될 수 있습니다. 전체 응답(`response_mode` 생략)에는 `result_state`가 없습니다.

`get_workflow_guide`는 입력을 점검하지 않는 고정 안내라 `result_state`가 없습니다. Core 카탈로그 도구 9개(`search_sources` 등)도 `result_state`가 없고, 0건 검색은 빈 목록(`{"result": []}`)만 돌려줍니다. 빈 목록을 "근거 없음"으로 읽지 마세요. 묶음 자료에서 맞는 것을 찾지 못했다는 뜻일 뿐, 그런 출처나 규칙이 없다는 확인이 아닙니다. 목록을 돌려주는 6개 도구(`subsidy_search_sources`, `subsidy_list_programs`, `subsidy_list_review_queue`, `subsidy_search_rules`, `subsidy_get_source_evidence`, `subsidy_list_review_tasks`)의 설명에도 0건이 '없다'는 뜻이 아니라고 짧게 적었습니다.

근거를 찾을 때는 `subsidy_search_sources`·`subsidy_get_source_evidence`(해시로 고정한 조문 발췌), `subsidy_search_rules`·`subsidy_get_rule`(규칙 카드, 모두 결정 사용 차단 상태), `subsidy_query_edition_history`(지침·법령 개정 이력)를 씁니다.

### 결과 읽기: "문제 없음"이 아닌 경우

- `subsidy_precheck_subsidy_expense`: `result_state`(`ok`·`needs_information`·`stopped`)를 먼저 봅니다. 빈 입력이나 멈춘 점검이 있으면 `ok`가 아닙니다.
- `subsidy_reconcile_workflow_finances`·`subsidy_review_settlement_finances`: `result_state`를 먼저 보고, 그다음 `report_status`를 봅니다. 넣은 목록 중 하나라도 0행이면 `population_empty`입니다. 대조는 `budgets`·`expenses`·`supporting_amounts`를 보고, 정산은 `current`의 `budgets`·`expenses`를 봅니다. 어느 목록이 비었는지는 예외 작업표의 `empty_collections`에 나옵니다. 그래서 집행이 있어도 `supporting_amounts`가 비어 있으면 대조 결과는 `population_empty`입니다. `population_state`를 `partial`이나 `unknown`으로 보고하면 `population_incomplete`입니다. 둘 다 기간 일부만 본 결과이므로 "예외 없음"으로 읽으면 안 됩니다. 예외가 0건이어도 넣은 숫자끼리 차이가 없다는 뜻일 뿐, 증빙 내용·승인·비용 인정을 확인한 것은 아닙니다.
- `subsidy_check_workflow_readiness`: 보고하지 않은 항목은 `unknown`으로 셉니다. 아무것도 보고하지 않으면 `follow_up_needed`입니다. 모두 `provided`라고 보고해도(`all_items_reported_present`) 호출한 쪽의 말을 되풀이할 뿐이며 `submission_ready`는 항상 `false`입니다.
- `subsidy_query_edition_history`: `no_records_in_bundled_scope`는 번들에 든 범위에서 찾지 못했다는 뜻이고, 그런 지침이 없다는 뜻이 아닙니다. 어느 판이 적용되는지(`selected_governing_edition`)는 고르지 않습니다.
- 모든 결과는 `decision_use_allowed=false`입니다. 자격, 비용 인정, 사전 승인 필요 여부, 기한, 제출 가능 여부를 판단하지 않습니다.

## 도구

| 상위 도구 | 도메인 도구 | 입력 |
|---|---|---|
| `subsidy_status` | `status` | 없음 |
| `subsidy_search_sources` | `search_sources` | 선택 `query`(최대 500자), nullable `filters`(문자열→문자열), `limit` 1–100 |
| `subsidy_get_source` | `get_source` | `source_id` 1–200자 |
| `subsidy_list_programs` | `list_programs` | 선택 `limit` 1–500 |
| `subsidy_list_review_queue` | `list_review_queue` | 선택 `limit` 1–500, `offset` 0 이상 |
| `subsidy_get_rule` | `get_rule` | `card_id` 1–200자 |
| `subsidy_search_rules` | `search_rules` | 선택 `query`(최대 500자), `limit` 1–100 |
| `subsidy_get_source_evidence` | `get_source_evidence` | `source_id` 1–200자, 선택 `limit` 1–200(설치된 Core 0.11.6은 100까지만 받음) |
| `subsidy_list_review_tasks` | `list_review_tasks` | nullable `status`·`kind`(최대 80자), 선택 `limit` 1–500, `offset` |
| `subsidy_query_edition_history` | `query_edition_history` | nullable `family_id`·`kind`·`edition_id`, 선택 `response_mode`(`full`·`summary`), nullable `limit` 1–50, 선택 `offset`, nullable `snapshot_id`(최대 64자) |
| `subsidy_get_workflow_guide` | `get_workflow_guide` | `workflow_id`(1–80자). 안내 6개: `recipient.application`, `recipient.execution`, `recipient.settlement`, `grantor.application_review`, `grantor.settlement_review`, `rnd.application_preparation` |
| `subsidy_check_workflow_readiness` | `check_workflow_readiness` | `workflow_id`, `evidence` 최대 30개 `{item_id, state}`(`provided`·`missing`·`unknown`·`not_applicable`) |
| `subsidy_build_verification_report` | `build_verification_report` | `workflow_id`, `period_start`, `period_end`, `as_of`(`YYYY-MM-DD`), `evidence` 최대 30개 `{item_id, state, observed_on?, due_on?}` |
| `subsidy_precheck_subsidy_expense` | `precheck_subsidy_expense` | `request` 객체(`subsidy-expense-precheck-input.v1`) |
| `subsidy_reconcile_workflow_finances` | `reconcile_workflow_finances` | `request` 객체(`workflow_id`, `current`, 선택 `previous`) |
| `subsidy_review_settlement_finances` | `review_settlement_finances` | `request` 객체(`subsidy-settlement-review-input.v1`) |
| `subsidy_search_agency_rules` | `search_agency_rules` | `query` 1–200자, 선택 nullable `agency`(최대 40자)·`as_of`(`YYYY-MM-DD`), `limit` 1–30 |
| `subsidy_compare_agency_rules` | `compare_agency_rules` | `topic` 1–200자, 선택 nullable `agencies`(최대 20곳)·`as_of`, `include_programs`, `limit` 1–30, `offset` 0 이상 |
| `subsidy_get_agency_rule` | `get_agency_rule` | `article_id` 1–80자, 선택 nullable `as_of` |

도구 설명은 언제 쓰는지, 예시 질문, 꼭 필요한 입력, 하지 않는 것만 짧게 적습니다(도구마다 300자 이하). 칸 이름과 고를 수 있는 값은 입력 설명에, 그 밖의 자세한 규칙은 이 문서에 있습니다.

| 입력 | 규칙 |
|---|---|
| 지출 사전 점검 `case.category_id` | `personnel`, `travel`, `meeting`, `event`, `outsourcing`, `materials`, `asset_acquisition`, `other` |
| 지출 사전 점검의 선택 칸 | `execution_facts`, `evidence_held`, `award_terms`(정산 검토와 같은 모양), `award_category_code`, `held_evidence_kinds` |
| 대조·정산의 `current` | `scope`, `as_of`, `population_state`(`complete_reported`·`partial`·`unknown`), `budgets`, `expenses`, `supporting_amounts`. 목록마다 최대 200줄, 한 기간은 최대 366일, 금액은 원 단위 정수, ID는 영문·숫자 |
| 정산의 선택 칸 | `evidence_kinds`, `settlement_inputs`, `include_report_draft`. 교부 조건을 교부 결정서와 대조하거나 반납액을 정하지는 않습니다 |
| 점검 보고서의 `due_on` | 내부 마감일이며 법정 기한이 아닙니다 |

`request` 안의 필드 규칙은 도메인이 검증합니다. 브리지는 최상위 필드의 형식·범위, 짝 없는 UTF-16 surrogate, 객체의 enumerable own `__proto__` 키, 중첩 깊이 20, 인수 크기 256 KiB(UTF-8)를 먼저 검사하고, 어기면 자식을 부르지 않고 고정 문구로 거부합니다. 문자 수는 Python과 같은 Unicode 코드 포인트 수입니다.

## 발견 계약

연결할 때 자식의 `tools/list`를 읽어 위 표의 앞 16개 도구가 모두 있고 입력 스키마가 호환되는지 확인합니다. 도메인 고유 도구 7개(`query_edition_history`부터 `review_settlement_finances`까지)는 annotation이 정확히 `readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false`여야 합니다. Core 카탈로그 도구 9개는 도메인이 annotation을 내지 않으므로 확인하지 않습니다(국가연구개발 브리지와 같음). 하나라도 빠지거나 맞지 않으면 `SUBSIDY_DOMAIN_TOOL_MISSING` 또는 `SUBSIDY_DOMAIN_SCHEMA_MISMATCH`로 표시하고 모든 `subsidy_` 도구를 비활성으로 둡니다.

부처별 규정 도구 3개(`search_agency_rules`, `compare_agency_rules`, `get_agency_rule`)는 선택 도구입니다. 입력 스키마가 호환되고 annotation이 위 값과 같을 때만 보이고, 없으면 그 도구만 숨기고 나머지 16개는 그대로 씁니다. 도메인 `efea471`부터 있습니다.

계약은 [`tests/subsidy/fixtures/domain-tools.efea471.json`](../tests/subsidy/fixtures/domain-tools.efea471.json)에 기록한 실제 `tools/list`(`efea471`, Core 0.11.12)와 비교해 시험합니다. 도메인 도구 목록이 바뀌면 이 기록, 도구 정의, 시험을 함께 갱신하세요.

## 예전 도구에서 바뀐 점

이 브리지는 전에는 예전 `agentlink-domain-subsidy-rnd`(`regulation_reference.server`)를 연결했습니다. 그 도메인과 새 도메인은 도구 구성이 달라서, 예전 공개 도구 7개는 **없어졌습니다**. 예전 도메인을 그대로 쓰면 이제 `SUBSIDY_DOMAIN_TOOL_MISSING`으로 연결되지 않습니다. 참고로 예전 도메인 최신판(`c5ccb87`)은 이 변경 전에도 4개 도구가 스키마 불일치라 보조금 도구가 하나도 보이지 않았습니다.

| 없어진 도구 | 가까운 새 도구 |
|---|---|
| `subsidy_list_workflows` | `subsidy_get_workflow_guide`(안내 ID는 위 표) |
| `subsidy_list_practitioner_topics` | `subsidy_get_workflow_guide`, `subsidy_list_programs` |
| `subsidy_search_references` | `subsidy_search_sources`, `subsidy_search_rules` |
| `subsidy_get_reference` | `subsidy_get_source`, `subsidy_get_rule` |
| `subsidy_get_official_text` | `subsidy_get_source_evidence`(해시로 고정한 조문 발췌만, 로컬 법령 원문 전체 읽기는 없음) |
| `subsidy_get_reference_bundle` | 없음 |
| `subsidy_answer_practitioner_question` | 없음(질문 답변 대신 위 실무 도구를 씀) |

같은 이름으로 이어 주는 별칭은 두지 않았습니다. 새 도메인에는 같은 뜻의 도구가 없어서, 이름만 이으면 다른 결과를 같은 도구처럼 보이게 하기 때문입니다. 예전 `REGULATION_*` 환경 변수도 더는 자식에게 넘기지 않습니다.

## 설치와 설정

Core 0.11.15는 패키지 색인에 없으므로 도메인 패키지보다 먼저 설치합니다. 두 저장소를 먼저 내려받은 뒤, 검증한 커밋의 파일만 꺼내 설치합니다.

```sh
git clone https://github.com/capitalparser/agentlink-platform-core.git /path/to/agentlink-platform-core
git clone https://github.com/capitalparser/agentlink-domain-subsidy.git /path/to/agentlink-domain-subsidy
python3.12 -m venv /path/to/subsidy-venv
mkdir -p /path/to/core-src /path/to/subsidy-src
git -C /path/to/agentlink-platform-core archive e2e6687 packages/agentlink-processing | tar -xf - -C /path/to/core-src
/path/to/subsidy-venv/bin/python -m pip install "/path/to/core-src/packages/agentlink-processing[mcp]"
git -C /path/to/agentlink-domain-subsidy archive 006ae40 | tar -xf - -C /path/to/subsidy-src
/path/to/subsidy-venv/bin/python -m pip install "/path/to/subsidy-src[mcp]"
```

| 환경 변수 | 설명 | 기본값 |
|---|---|---|
| `AGENTLINK_SUBSIDY_MCP_COMMAND` | Python 또는 설치된 `agentlink-subsidy-domain` 실행 파일 | `python3` |
| `AGENTLINK_SUBSIDY_MCP_ARGS` | 인자 JSON 문자열 배열. 형식이 틀리면 설정 오류(`SUBSIDY_DOMAIN_CONFIG_INVALID`) | `["-m","agentlink_domain_subsidy"]` |
| `AGENTLINK_SUBSIDY_MCP_PYTHONPATH` | 자식 `PYTHONPATH` override | 부모의 `PYTHONPATH` |
| `AGENTLINK_SUBSIDY_MCP_STATE_ROOT` | 자식의 `AGENTLINK_SOURCE_MAINTENANCE_ROOT`로 넘기는 보조금 전용 상태 폴더 | 없음(번들 카탈로그 사용) |

```sh
AGENTLINK_SUBSIDY_MCP_COMMAND=/path/to/subsidy-venv/bin/agentlink-subsidy-domain \
AGENTLINK_SUBSIDY_MCP_ARGS='[]' \
node dist/index.js
```

자식 환경에는 `PATH, HOME, LANG, LC_ALL, TZ, TMPDIR, PYTHONPATH`와 위 상태 폴더만 넘깁니다. 부모의 `AGENTLINK_SOURCE_MAINTENANCE_ROOT`, 자격 증명, 프록시·인증서 변수는 넘기지 않으므로 국가연구개발 도메인과 상태 폴더를 공유하지 않습니다.

## 응답, 오류, 개인정보

성공하면 도메인의 `structuredContent`와 text를 그대로 돌려줍니다. 목록 결과의 `{ "result": [...] }` 감싸기도 그대로입니다.

프로세스·프로토콜 실패와 자식의 `isError`는 `subsidy-bridge-error.v1`의 `SUBSIDY_DOMAIN_*` 코드와 고정 안전 문구로 바꿉니다. 자식의 `isError`는 `SUBSIDY_DOMAIN_TOOL_ERROR`가 됩니다. 도메인이 값 없이 고정 코드만 준 경우에는 그 코드를 `domain_error_code`로 함께 줍니다.

| 도메인 오류 | 브리지 응답 |
|---|---|
| `workflow_invalid`, `workflow_evidence_invalid`, `workflow_finance_invalid`, `settlement_review_invalid`, `subsidy_expense_precheck_invalid`, `domain_rule_pack_unknown_rule` | `domain_error_code`에 그 코드 |
| Core 불투명 ID 거부 `OPAQUE_INPUT_BOUNDARY_VIOLATION: /case/counterparty_ref INVALID_OPAQUE_ID` | `domain_error_code: "OPAQUE_INPUT_BOUNDARY_VIOLATION"`와 `domain_error_locations: [{ "path": "/case/counterparty_ref", "reason": "INVALID_OPAQUE_ID" }]`. `reason`은 Core의 고정 사유 코드입니다(Core 0.11.4부터의 `NAME_SHAPED_ID` 포함). 일반 필드에 개인정보 모양 값을 넣으면 `RESIDENT_REGISTRATION_NUMBER_PATTERN`, `BUSINESS_REGISTRATION_NUMBER_PATTERN`, `PHONE_NUMBER_PATTERN`, `EMAIL_ADDRESS_PATTERN`, `CARD_NUMBER_PATTERN` 중 하나가 나옵니다(예: `/execution_facts/stage`의 `PHONE_NUMBER_PATTERN`). 값의 종류만 알려 주고 값은 담지 않습니다 |
| 위 거부인데 경로에 보조금 입력 필드 이름 목록에 없는 마디가 있음(예: `/HONG-GILDONG/ref`, `/case/hong_gildong`) | 그 마디를 `#key`로 바꿔 전달(`/#key/#key`, `/case/#key`) |
| 위 거부인데 번호 규칙(배열 번호 3자리, 경로당 숫자 4자리, 번호 연달아 금지)이나 개수·길이 상한을 어김(예: `/010/1234/5678`) | `domain_error_code`만, 위치는 뺌 |
| 입력 값을 되풀이할 수 있는 문구(`source_catalog_unknown_source:<id>`, 자유 문장 오류) | 고정 문구만 |

위치마다 고치는 법을 적은 고정 한국어 안내가 `domain_error_guidance`로 함께 갑니다([소비자 연동 안내](CONSUMER_CONTRACT.md#결과-읽기)). 거부된 값은 돌아가지 않고, 공개된 입력 필드 이름 목록에 없는 키는 `#key`로 바뀝니다. 위치가 10개를 넘으면 앞의 10개와 `domain_error_locations_truncated: true`를, 1000 이상 배열 번호는 자리를 가린 `#n`을 줍니다. 필드 이름 목록에 있는 이름과 4자리 이하 번호는 위치에 나갈 수 있으니 이름이나 번호를 키로 쓰지 마세요. 경로·stderr·예외 원문은 노출하지 않습니다. 호출 제한시간은 30초입니다. 제한시간만 넘으면 자식을 유지하고, 자식이 죽으면 도구를 비활성화합니다. 다음 호출이 저절로 다시 연결하지는 않으니 `agentlink_bridge_status {"refresh": true}`로 다시 연결합니다([소비자 연동 안내](CONSUMER_CONTRACT.md#상태와-다시-연결)).

지출 사전 점검은 거래처와 사람을 가명 ID(`case_ref`, `counterparty_ref`)로만 받습니다. 이름, 주민등록번호·사업자등록번호·전화번호·계좌·카드 번호 모양의 값은 도메인이 Core 불투명 ID 경계로 값 없이 거부하고, 이 브리지는 위 표의 코드와 값 없는 위치만 돌려주므로 입력 값이 대화로 돌아가지 않습니다. 받지 않는 키는 이름을 `#key`로 가려 거부하고 쓸 수 있는 칸 이름을 알려 줍니다(키에 이름이나 번호를 넣는 실수에 대비). JSON 스키마에는 그대로 `additionalProperties: false`가 남습니다. 브리지는 입력과 출력을 로그에 남기지 않습니다. 이 연결은 로컬 전용입니다.

`43cf0a8`(Core 0.11.5)부터 `case.counterparty_ref`는 엄격 ID 칸입니다. 이름으로 읽히는 값은 `domain_error_locations: [{ "path": "/case/counterparty_ref", "reason": "NAME_SHAPED_ID" }]`로 값 없이 거부됩니다. 회사 이름이나 약칭으로 만든 코드도 로마자로 적은 한국어 음절처럼 읽히면 이름으로 봅니다. 회사 이름을 따로 알아보는 검사는 아니라서 `HYUNDAI-01`, `KAKAO-01`, `NAVER-01`, `COUPANG-01`, `SK-01`은 통과합니다.

| 받음 | 거부(`NAME_SHAPED_ID`) |
|---|---|
| 짧은 영문 접두어 + 번호: `V-017`, `V-1`, `VENDOR-001`, `CP-0001`, `cp-a1`, `INV-20260710-01` | 로마자 이름: `HONG-GILDONG`, 이름 + 숫자: `GILDONG7`, `hongkd01`, `vendor-park-2` |
| | 한국어 음절처럼 읽히는 회사 이름·약칭: `SAMSUNG-01`, `SAMSUNG`, `HANA-BANK`, `HANA-BANK-01`, `LOTTE-01`, `ACME` |

거래처는 `V-017`, `CP-0001`처럼 기관 안 거래처 대장 번호로 넣고, 번호와 실제 회사의 대조는 기관 안에서 하세요. 모양만 보는 검사라 성 + 이니셜 + 번호(`choi-ys-3`)나 위의 통과하는 회사 이름처럼 걸리지 않는 이름도 있으니, 통과 여부와 관계없이 사람·회사 이름을 ID에 넣지 마세요.

## 시험

- `tests/subsidy/bridge.test.mjs`: 기록한 `tools/list`와의 계약, 옵트인과 설정, 가짜 stdio 자식으로 발견·전달, 도구 누락(예전 도메인 포함) 시 비활성, 인수 거부, 개인정보 값을 되풀이하는 도메인 오류의 차단, 자식 환경 변수 제한, 재연결·제한시간
- `tests/subsidy/e2e.test.mjs`: `AGENTLINK_SUBSIDY_E2E_PYTHON`에 `agentlink-domain-subsidy[mcp]`(`2ac8a14` 이상)와 Core 0.11.15를 설치한 Python을 지정하면 실제 자식으로 19개 도구 연결, 업무 안내와 준비 대조(`result_state` 포함), 빈 지출 점검(`needs_information`), 집행 0건 대조·정산(`population_empty`, `result_state=needs_information`), 점검 보고서, 개정 이력 요약(첫 쪽이 `needs_information`이고 `next_page` 요청이 붙음)과 0건, 잘못된 입력의 `domain_error_code`, 주민등록번호 모양 거래처 ID 거부의 위치(`/case/counterparty_ref`)와 값 미노출, 이름·회사 약칭 거래처 ID(`HONG-GILDONG`, `GILDONG7`, `SAMSUNG-01`, `HANA-BANK`)의 `NAME_SHAPED_ID` 거부와 `V-017` 통과, 일반 필드의 전화번호 모양 값 거부 위치(`PHONE_NUMBER_PATTERN`), 집행이 있어도 보조 금액 목록이 비면 `population_empty`, 개인정보를 키로 넣은 경우 키 미노출을 확인합니다. 지정하지 않으면 건너뜁니다.
