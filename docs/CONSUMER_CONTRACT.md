# 소비자 연동 안내 (consumer-v1)

이 서버를 부르는 제품이 볼 문서입니다. 실행 방법, 상태를 읽는 규칙, 다시 연결하는 조건, 되돌리는 방법을 모았습니다.

- 예제와 기대값: [`tests/fixtures/consumer-v1/`](../tests/fixtures/consumer-v1/README.md)
- 기계가 읽는 호환 목록: [`compatibility.json`](../tests/fixtures/consumer-v1/compatibility.json). 커밋, 휠 해시, 실제 도구 이름, 필수·선택, 입력 스키마, 읽기 전용 표시, 예제 위치가 들어 있습니다.

## 부르는 순서

1. `node dist/index.js`를 stdio로 시작하고 `initialize`를 보냅니다.
2. `tools/list`를 `nextCursor`가 없을 때까지 모두 읽습니다.
3. `agentlink_bridge_status`를 부릅니다.
4. 도메인의 `state`가 `ready`이고, 부르려는 도구가 `verified_tool_names`에 있을 때만 `tools/call`을 보냅니다.

`ready`는 도메인을 시작했고 도구 이름·입력 형식·읽기 전용 표시가 맞는다는 뜻입니다. **기관 API에 연결됐거나 인증키가 있다는 뜻이 아닙니다.** 그것은 실제 호출 결과로만 알 수 있습니다(예: 세무 `status: credential_missing`). 상태 조회는 업무 수행으로 세지 않습니다.

선택 도구가 빠져도 도메인은 `ready`입니다. 개수나 `state`만 보지 말고 이름을 확인하세요.

## 상태와 다시 연결

| 상황 | `state` / 오류 코드 끝부분 | `refresh: true`로 풀리나 | 할 일 |
|---|---|---|---|
| 환경 변수를 설정하지 않음(세무 제외) | `not_configured` | 아니요 | 설정하고 서버 재시작 |
| 세무를 설정하지 않음 | `unavailable` / `UNAVAILABLE` | 아니요 | 세무는 기본값 `python3`로 연결을 시도합니다. 쓰려면 설정하고 서버 재시작 |
| 설정 형식 오류(예: `ARGS`가 JSON이 아님) | `invalid` / `CONFIG_INVALID` | 아니요 | 고치고 서버 재시작 |
| 도메인이 시작하지 못함 | `unavailable` / `UNAVAILABLE` | 예, 원인이 없어졌고 설정이 그대로일 때 | 원인을 고치고 `refresh` |
| 도메인이 시작 중에 응답하지 않음 | `unavailable` / `TIMEOUT` | 예, 원인이 없어졌을 때 | 원인을 고치고 `refresh` |
| 필수 도구 없음 | `invalid` / `TOOL_MISSING` | 예, 같은 경로의 패키지를 바꿨을 때 | 맞는 버전 설치 후 `refresh` |
| 필수 도구의 형식이 다름 | `invalid` / `SCHEMA_MISMATCH` | 예, 같은 경로의 패키지를 바꿨을 때 | 맞는 버전 설치 후 `refresh` |
| 쓰는 중에 도메인이 죽음 | `unavailable` | 예 | `refresh` |
| 이미 `ready`인데 패키지를 바꿈 | `ready` 그대로 | 아니요 | 서버 재시작 |

서버는 도메인 확인을 모두 마친 뒤에 `initialize`에 답합니다. 응답 없는 도메인이 하나 있으면 서버 전체의 시작이 22초쯤까지 늦어지니, `initialize` 제한시간은 30초 이상으로 잡으세요.

도메인마다 시작을 기다리는 시간을 따로 정할 수 있습니다. `AGENTLINK_<도메인>_MCP_CONNECT_TIMEOUT_MS`(예: `AGENTLINK_RND_MCP_CONNECT_TIMEOUT_MS=10000`)에 밀리초를 1부터 600000 사이의 정수로 적습니다. 정하지 않으면 20초입니다(예전 판은 30초). 실제 도메인 6개를 함께 띄우면 보통 1.5초, CPU 1개에서 설치 뒤 처음 띄울 때 9.1초였습니다(2026-12-26, Linux). 이보다 훨씬 느린 컴퓨터라면 늘려 잡으세요. 이 시간 안에 답하지 않은 도메인은 `unavailable` / `..._TIMEOUT`으로 보이고, 서버는 그만큼만 기다린 뒤 나머지 도메인의 도구를 가지고 시작합니다(멈춘 프로그램을 끝내는 데 2초쯤 더 걸릴 수 있습니다). 그 도메인의 실제 프로그램이 정상적으로 뜨는 시간보다 넉넉하게 잡으세요. 이 값은 시작과 `refresh`에만 쓰이고, 도구 호출 제한시간(30초, 법령 도메인만 55초)은 바뀌지 않습니다. 이 변수만으로는 도메인이 켜지지 않으며, 값이 틀리면 그 도메인은 `invalid` / `..._CONFIG_INVALID`입니다.

환경 변수는 서버를 시작할 때 한 번만 읽습니다. 명령 경로나 인자를 바꿨다면 `refresh`가 아니라 서버 재시작이 필요합니다.

도메인이 죽으면 그 도메인의 도구가 목록에서 사라지고, 다른 도메인은 계속 쓸 수 있습니다. **다음 호출이 저절로 다시 연결하지는 않습니다.** 사라진 도구를 부르면 `structuredContent` 없이 `isError: true`가 옵니다. `agentlink_bridge_status`를 `{"refresh": true}`로 부른 다음 `tools/list`를 다시 읽으세요. 호출이 제한시간(30초, 법령 도메인만 55초)을 넘기면 `..._TIMEOUT`이 오지만 이때는 연결이 유지됩니다.

### 기본은 안내 도구만(`AGENTLINK_TOOLSET`)

**기본 목록이 줄어드는 변경입니다.** 예전 판은 모든 도구를 처음부터 보여 줬지만, 이번 판부터는 아무것도 설정하지 않으면 안내 도구만 보입니다([도구 목록](TOOLS.md#안내와-초안-묶음)). 작업표, 계산, 점검 초안 도구를 부르는 제품은 서버를 `AGENTLINK_TOOLSET=all`로 시작하세요. 그러면 `tools/list`와 상태 조회 결과가 예전과 같고, 아래 `toolset` 줄도 없습니다.

초안 도구가 가려진 동안에는 상태 조회 결과에 `toolset` 줄이 하나 더 있습니다. 분야 줄이 아니므로 분야를 돌며 읽는 코드는 이 이름을 건너뛰세요.

```json
"toolset": {
  "selected": "guide",
  "state": "ok",
  "hidden_tool_count": 38,
  "message": "안내 도구만 켜져 있습니다(기본값). 지금 연결된 분야의 작업표·계산·점검 초안 도구 38개는 가려져 있습니다. 초안 도구까지 쓰려면 AGENTLINK_TOOLSET=all로 서버를 다시 시작하세요."
}
```

- 분야 줄의 `verified_tool_names`와 `verified_tool_count`는 지금 `tools/list`에 보이는 도구만 셉니다. 가려진 도구는 `hidden_tool_count`에 셉니다.
- 가려진 도구를 부르면 없는 도구를 부른 것과 같은 답이 옵니다. `refresh`로는 돌아오지 않습니다.
- 값이 `all`도 `guide`도 아니면 `state`가 `invalid`, `error_code`가 `TOOLSET_CONFIG_INVALID`이고 안내 도구만 보입니다. 값을 고치고 서버를 다시 시작하세요.
- [`compatibility.json`](../tests/fixtures/consumer-v1/compatibility.json)의 도구 목록은 `AGENTLINK_TOOLSET=all`로 받은 것입니다. 기본 목록에서 빠지는 도구 이름은 `upper.toolset.hidden_by_default`에 있습니다.

### AI에게 주는 안내문(`instructions`)

`initialize` 응답의 `instructions`에 짧은 한국어 안내문이 들어 있습니다. 어떤 질문에 이 서버를 먼저 쓰는지, 근거 조문과 링크, 확인 상태를 어떻게 전하는지, 찾지 못했을 때 일수나 금액을 기억으로 적지 말라는 점, 분야마다 어느 도구부터 부르는지 적혀 있습니다. 설정한 분야의 줄만 나오고, 초안 도구가 꺼져 있으면 켜는 방법이 한 줄 붙습니다. 직접 만든 AI 연결 프로그램이라면 이 글을 모델에 함께 넘기세요. 글은 바뀔 수 있으니 내용을 읽어 동작을 정하지 마세요.

## 결과 읽기

| 도메인 | 목록 위치 | 먼저 볼 상태 |
|---|---|---|
| 세무 `tax_search_interpretations` | `structuredContent.results[]` | `status` |
| 세무 `tax_get_law_article` | 목록 아님 | `status`, `parts_status`, `result_state` |
| 국가연구개발·보조금의 검색·근거 도구 | `structuredContent.result[]` | `decision_use_status`, `review` |

목록은 한 키에만 있습니다. 두 키를 번갈아 찾아 0건으로 처리하지 말고, 기대한 키가 없으면 "응답 형식 불일치"로 다루세요.

네 가지 실패는 서로 다릅니다.

| 종류 | 모양 | 예제 |
|---|---|---|
| 도구 실패 | 결과의 `isError: true`. 도메인 실패면 `structuredContent.error_code`가 있고, 입력 형식 오류면 글만 있습니다 | `N01-tool-error`, `N01-timeout`, `E01-invalid-argument` |
| JSON-RPC 오류 | 결과가 아니라 `error.code` | `E02-json-rpc-error` |
| 업무 정보 부족 | `isError: false`이고 `result_state.state`가 `needs_information` | `E03-needs-information`, `T01` |
| 정상 0건 | `isError: false`이고 목록이 빈 배열 | `N01-empty` |

도메인 실패의 문구(`message`와 `content`의 첫 항목)는 무슨 일이 있었고 무엇을 할지 적은 고정된 한국어 문장입니다. 예전에는 영어였고, 앞으로도 바뀔 수 있습니다. 프로그램은 문장이 아니라 `error_code`로 판단하세요. 넣은 값, 경로, 도메인이 보낸 오류 원문은 들어가지 않습니다.

도메인 실패에 칸 위치(`domain_error_locations`)가 있으면 고치는 법을 적은 한국어 안내 `domain_error_guidance`가 함께 옵니다. 위치마다 한 줄이고 순서가 같습니다. 같은 글이 `content`의 두 번째 항목에도 들어 있어, 글만 보여 주는 화면에서도 읽을 수 있습니다. 첫 번째 항목은 전과 같은 고정 문구입니다. 위치가 없는 오류에는 안내도 두 번째 항목도 없습니다.

```json
{
  "domain_error_locations": [{ "path": "/case/counterparty_ref", "reason": "NAME_SHAPED_ID" }],
  "domain_error_guidance": ["거래처 번호(/case/counterparty_ref): 이름처럼 보이거나 내부 번호 모양이 아닌 값입니다. 사람 이름이나 회사 이름은 줄여서도 넣지 말고, 기관에서 쓰는 내부 번호를 V-0007 같은 모양으로 넣으세요. 번호를 모르면 지어내지 말고 확인하세요."]
}
```

- 안내는 사람에게 그대로 보여 줘도 됩니다. 프로그램은 안내 문장이 아니라 `reason`으로 판단하세요. 문장은 바뀔 수 있습니다.
- 안내는 이유 코드가 말하는 것까지만 적습니다. 거절된 값은 안내에도 들어가지 않습니다.
- 위치가 시작하는 곳은 도메인마다 다릅니다. PFV와 펀드는 `/request/case/counterparty_ref`처럼 도구의 인자 이름부터 적고, 국가연구개발과 보조금은 위 예처럼 인자 이름 없이 그 안쪽부터 적습니다.
- 위치의 번호는 0부터, 안내의 "1번째 항목"은 1부터 셉니다. `#key`는 이름을 가린 칸, `#n`은 순서를 가린 항목입니다.
- `V-0007`은 모양을 보여 주는 예시입니다. 그대로 넣지 말고 기관 안에서 쓰는 번호를 넣으세요. 모르는 번호는 지어내지 말고 확인하세요.

이 서버가 도메인을 부르기 전에 거부하는 입력 형식 오류(`E01-invalid-argument`)는 글만 있습니다. 도구의 인자 이름, 문제 종류, 고를 수 있는 값은 나오고, 넣은 값과 도구에 없는 칸 이름은 나오지 않습니다. 모든 도구가 없는 칸을 거부합니다. 이름은 `#key`로 가리고 쓸 수 있는 칸을 알려 주며, 여럿이면 몇 곳인지 적습니다.

```text
꼭 필요한 칸이 빠졌습니다. 숫자를 넣으세요. at year
글을 넣어야 하는데 숫자를 넣었습니다. at question
"full", "summary" 가운데 하나를 넣으세요. at detail
도구에 없는 칸이 있습니다: "#key" (이름은 가림. 쓸 수 있는 칸: request, detail)
깨진 글자 없이 200자까지 넣을 수 있습니다. at filters.#key (3곳, 이름은 가림)
```

- 무엇을 고칠지는 한국어로 나옵니다. 한 줄에 한 가지이고, `at` 뒤가 고칠 칸입니다. 맨 앞의 `Input validation error: Invalid arguments for tool <도구 이름>:`은 MCP 라이브러리가 붙이는 영어 문구입니다.
- 문장은 바뀔 수 있습니다. 예전에는 `Invalid input`, `Too big`, `Unrecognized key` 같은 영어였습니다. 프로그램은 문장을 비교하지 말고 `isError: true`이고 `structuredContent`가 없는지로 판단하세요.
- 글 한 개를 넣을 칸에 목록을 넣으면 종류가 다르다는 줄과 목록이 길다는 줄이 함께 나올 수 있습니다. 목록 칸에 긴 글을 넣거나 숫자가 아주 클 때도 두 줄이 나올 수 있습니다. 종류부터 고치고, 범위가 두 가지면 더 좁은 쪽에 맞추세요.
- 시험용 데모 도구(`AGENTLINK_DEMO_TOOLS=1`)의 문구에는 영어가 남아 있습니다.

세무 도구와 `agentlink_bridge_status`는 예전에 인자 옆의 없는 칸을 버리고 답했습니다. `as_of`를 `as_off`로 잘못 적으면 날짜 없이 조회한 답이 정상처럼 나왔습니다. 이제는 거부하므로, 도구에 없는 칸을 함께 보내던 프로그램은 그 칸을 빼야 합니다. 도구에 있는 칸만 보내던 호출은 그대로입니다.

`tax_verify_citations`의 `citations`는 항목 안쪽도 검사합니다. 한 항목은 `law_name`과 `article`을 함께 넣거나 `number`만 넣습니다. 다른 칸이 있거나, 두 가지를 섞거나, 하나가 빠지면 몇 번째 항목인지와 함께 거부합니다. 예전에는 연결한 세무 도메인에 따라 모르는 칸을 버리거나, 위치 없이 `invalid_input`으로 답했습니다. 빈 글과 `null`은 넣지 않은 것으로 봅니다.

```text
도구에 없는 칸이 있습니다: "#key" (이름은 가림. 쓸 수 있는 칸: law_name, article, number) at citations[0]
항목마다 law_name과 article을 함께 넣거나 number만 넣으세요. at citations[1]
```

없는 도구 이름을 부르면 MCP 라이브러리가 `Tool <부른 이름> not found`로 답해 부른 이름이 그대로 나옵니다. 도구 이름 자리에 사람 이름이나 번호를 넣지 마세요.

0건은 "찾지 못함"입니다. 그런 규칙이 없다는 확인이 아닙니다. 규칙과 근거를 이을 때는 `candidate_evidence_ids`와 `evidence_id`, 두 쪽의 `article_key`가 모두 같아야 합니다. 하나라도 다르면 "연결 미확인"으로 두세요.

### 정해진 값을 고르는 칸

아래 칸은 이름이 `_id`로 끝나더라도 내부 번호가 아니라 정해진 영문 값 가운데 하나를 넣습니다.

| 칸 | 도구 | 쓸 수 있는 값 |
|---|---|---|
| `category_id`(비목) | `rnd_precheck_rnd_expense` | `research_material`, `research_activity`, `commissioned_rnd`, `international_joint_rnd`, `rnd_burden`, `research_allowance`, `security_allowance`, `research_innovation`, `indirect` |
| `category_id`(비목) | `subsidy_precheck_subsidy_expense` | `personnel`, `travel`, `meeting`, `event`, `outsourcing`, `materials`, `asset_acquisition`, `other` |
| `category_id`(비목) | `pfv_precheck_loan_drawdown` | `construction`, `land`, `interest`, `fees`, `mixed`, `other` |
| `workflow_id`(업무 종류) | `rnd_review_settlement_finances` | `rnd.recipient.execution`, `rnd.recipient.settlement`, `rnd.agency.settlement_review` |
| `workflow_id`(업무 종류) | `rnd_get_workflow_guide` | `rnd.practice.expense_precheck`, `rnd.practice.researcher_payroll`, `rnd.practice.equipment_purchase`, `rnd.practice.settlement_preparation` |
| `workflow_id`(업무 종류) | `subsidy_reconcile_workflow_finances`, `subsidy_review_settlement_finances` | `recipient.execution`, `recipient.settlement`, `grantor.settlement_review` |
| `workflow_id`(업무 종류) | 그 밖의 `subsidy_` 도구 | 위 세 값과 `recipient.application`, `grantor.application_review`, `rnd.application_preparation` |
| `workflow_id`(업무 종류) | `pfv_get_workflow_guide` | `pf.structure_review`, `pfv.establishment`, `pf.construction_period`, `pfv.operation` |
| `workflow_id`(업무 종류) | `funds_get_workflow_guide` | `fund.setup`, `fund.operation_accounting`, `fund.daily_operation`, `fund.audit_reporting` |
| `workflow_id`(업무 종류) | `labor_get_workflow_contract` | `labor_list_labor_hr_workflows` 결과에 나온 값 |
| `vehicle_type`(사업 주체) | `pfv_check_pf_deal_completeness`, `pfv_compute_pf_deal_metrics`, `pfv_review_pf_structure` | `pfv`, `developer_corporation`(시행법인), `land_trust_project`(토지신탁), `other_spc`, `unknown`(모름) |
| `parties`의 `roles`(역할 목록) | 위와 같은 세 도구 | `developer`, `contractor`, `lender`, `lender_agent`, `trustee`, `asset_manager`, `fund_administrator`, `guarantor`, `equity_investor`, `arranger`, `other` |
| `tranches`의 `tranche_class`(대출 순위 구분) | 위와 같은 세 도구 | `senior`, `mezzanine`, `subordinated` |
| `facts`의 `reporting_entity_role`(우리 회사의 역할) | `funds_review_fund_consolidation_inputs` | `investor`, `asset_manager`, `investor_and_asset_manager` |
| `exposures`의 `kind`(자산 종류) | `funds_list_impairment_indicators` | `pf_loan`, `equity_method_investment`, `fvpl_units`, `guarantee_commitment` |
| `plan_type`(퇴직급여 제도) | `labor_prepare_labor_audit_workpaper` | `severance_pay`, `defined_benefit`, `defined_contribution`, `mixed`, `unknown` |
| `period_unit`(기간 단위) | `pfv_compute_pf_deal_metrics`의 `cash_flows` | `month`, `quarter`, `year` |
| `topic`(주제) | `tax_calculate_tax` | `entertainment`, `depreciation`, `bad_debt_allowance`, `donation`, `retirement`, `loss_carryforward`, `tax_deadline`, `unlisted_stock_value`, `estate_gift_filing` |
| `topic`(주제) | `tax_check_tax_requirements` | `bad_debt_write_off`, `rnd_credit`, `employment_credit`, `employment_credit_followup`, `startup_reduction`, `credit_asset_disposal`, `amended_claim`, `tax_appeal`, `pre_assessment_review`, `tax_audit_procedure`, `stock_valuation_method`, `business_succession_deduction`, `business_succession_followup`, `business_succession_gift`, `business_succession_gift_followup`, `public_interest_corporation` |
| `schema_version`(입력 형식 버전) | `request`나 `deal`을 받는 도구 | 각 도구의 입력 설명에 적힌 `.v1`로 끝나는 이름(예: `pf-deal-input.v1`) |

### 결론(`answer`)과 짧은 결과(`detail`)

새 도메인은 결과 맨 앞에 한국어 결론 `answer`를 붙입니다. 다만 검색, 목록, 근거 조회, 규칙 카드 내보내기처럼 자료를 그대로 돌려주는 일부 도구는 `detail`이 `full`이면 `answer` 없이 자료만 주고, `summary`일 때만 붙입니다. 이 서버는 `answer`를 만들거나 고치지 않고 그대로 전달합니다.

- `answer` 안의 `failed`가 `true`이면 도메인이 결론 문장을 만들지 못한 것입니다. 이때는 나머지 자료를 직접 읽으세요. 오류 결과와 `tax_answer_practitioner_question`에는 `answer`가 없을 수 있습니다.
- `detail`은 결과의 양을 고르는 선택 입력입니다. `full`(기본값)은 전체, `summary`는 결론과 상태, 경고, 질문, 핵심 값만 돌려줍니다. `summary`의 글(`content`)은 JSON이 아니라 읽는 문장이니, 값은 `structuredContent`에서 읽으세요.
- `detail`이 없는 옛 도메인도 그대로 연결됩니다. 이때 `full`은 빼고 전달하고, `summary`는 무시하지 않고 `..._DOMAIN_OPTION_UNSUPPORTED`로 거부합니다.
- `tax_answer_practitioner_question`과 세금계산서 준비 도구 세 개, 회계·감사, 공시, 법령 도구는 `detail`을 받지 않습니다. 이 세 도메인의 결과에는 `answer`도 없으니 규칙의 요약(`summary_ko`)과 상태 칸을 읽으세요.

### 설치된 도메인이 더 좁게 받는 값

공개 입력 형식은 아래 값을 허용하지만, 지금 Core(0.11.14, 0.11.15)를 쓰는 도메인은 거부하고 `..._DOMAIN_TOOL_ERROR`를 돌려줍니다. v1 입력 형식은 바꾸지 않았으니 부르는 쪽에서 지켜 주세요.

| 도구(`rnd_`, `subsidy_` 공통) | 공개 형식 | 실제로 되는 값 |
|---|---|---|
| `get_source_evidence`의 `limit` | 200까지 | 100까지 |
| `list_programs`, `list_review_queue`, `list_review_tasks`의 `limit` | 500까지 | 100까지 |
| `search_rules`, `search_sources`의 `query` | 500자까지 | 200자까지 |

### 인증키가 없으면 멈추는 기능

`tax_plan_work`의 원천징수 세액 계산은 인증키가 없으면 `calculation_status: blocked`로 멈춥니다. 이때 세액을 표시하지 마세요. 예제는 `T03-withholding-blocked`입니다.

### 2027년 지급분의 세율 구분

2027-01-01 이후 지급하는 사업소득은 지급 사실에 `business_rate_category`가 있어야 계산합니다. 없거나 `unknown`이면 금액 칸이 모두 `null`이고 질문이 나옵니다. `general`(일반, 국세 2%)은 사용자가 직접 확인한 때만 넣고 짐작해서 채우지 마세요. 세율은 용역 제공일이 아니라 지급일로 정합니다. 예제는 `T03-rate-category-question`입니다.

## 실행에 필요한 것

- Node 18 이상, Python 3.12 이상, 도메인마다 따로 만든 가상환경
- Core와 도메인 저장소를 내려받을 권한(비공개 저장소)

### 설치

Core와 도메인 패키지는 패키지 색인에 없습니다. 가상환경마다 Core를 **먼저** 설치하고 그다음 도메인을 설치합니다. 국가연구개발과 보조금은 Core와 도메인을 모두 `[mcp]`로 설치해야 합니다. `[mcp]`를 빼면 설치는 되지만 `No module named 'pydantic'`으로 시작하지 못합니다. 나머지 도메인은 필요한 패키지가 함께 설치되므로 `[mcp]`가 필요 없습니다.

`/path/to/agentlink`를 비어 있는 폴더 경로로 바꿔 실행하세요. Core는 한 번만 받고, 도메인은 쓸 것만 설치하면 됩니다.

```sh
# Core 0.11.15 (국가연구개발, 보조금), 0.11.20 (공시, 법령), 0.11.21 (비영리·공공 감사), 0.11.24 (세무), 0.11.25 (외국환), 0.11.26 (회계·감사, 딜·기업법, 거래 규제)과 0.11.14 (나머지 도메인)
mkdir -p /path/to/agentlink/core-0.11.26-src /path/to/agentlink/core-0.11.25-src /path/to/agentlink/core-0.11.24-src /path/to/agentlink/core-0.11.21-src /path/to/agentlink/core-src /path/to/agentlink/core-0.11.15-src /path/to/agentlink/core-0.11.20-src
git clone https://github.com/capitalparser/agentlink-platform-core.git /path/to/agentlink/core
git -C /path/to/agentlink/core archive e2e6687 packages/agentlink-processing | tar -xf - -C /path/to/agentlink/core-0.11.15-src
git -C /path/to/agentlink/core archive d8b92be packages/agentlink-processing | tar -xf - -C /path/to/agentlink/core-0.11.20-src
git -C /path/to/agentlink/core archive 0e36064 packages/agentlink-processing | tar -xf - -C /path/to/agentlink/core-0.11.21-src
git -C /path/to/agentlink/core archive 8596d6f packages/agentlink-processing | tar -xf - -C /path/to/agentlink/core-0.11.24-src
git -C /path/to/agentlink/core archive 981ee64 packages/agentlink-processing | tar -xf - -C /path/to/agentlink/core-0.11.25-src
git -C /path/to/agentlink/core archive 0dad761 packages/agentlink-processing | tar -xf - -C /path/to/agentlink/core-0.11.26-src
git -C /path/to/agentlink/core archive fe40eee packages/agentlink-processing | tar -xf - -C /path/to/agentlink/core-src
```

```sh
# 국가연구개발
mkdir -p /path/to/agentlink/rnd-src
git clone https://github.com/capitalparser/agentlink-domain-rnd.git /path/to/agentlink/rnd
git -C /path/to/agentlink/rnd archive 0fa4dbf | tar -xf - -C /path/to/agentlink/rnd-src
python3.12 -m venv /path/to/agentlink/rnd-venv
/path/to/agentlink/rnd-venv/bin/python -m pip install "/path/to/agentlink/core-0.11.15-src/packages/agentlink-processing[mcp]"
/path/to/agentlink/rnd-venv/bin/python -m pip install "/path/to/agentlink/rnd-src[mcp]"
```

```sh
# 보조금
mkdir -p /path/to/agentlink/subsidy-src
git clone https://github.com/capitalparser/agentlink-domain-subsidy.git /path/to/agentlink/subsidy
git -C /path/to/agentlink/subsidy archive 2ac8a14 | tar -xf - -C /path/to/agentlink/subsidy-src
python3.12 -m venv /path/to/agentlink/subsidy-venv
/path/to/agentlink/subsidy-venv/bin/python -m pip install "/path/to/agentlink/core-0.11.15-src/packages/agentlink-processing[mcp]"
/path/to/agentlink/subsidy-venv/bin/python -m pip install "/path/to/agentlink/subsidy-src[mcp]"
```

```sh
# 인사노무
mkdir -p /path/to/agentlink/labor-src
git clone https://github.com/capitalparser/agentlink-domain-labor-hr.git /path/to/agentlink/labor
git -C /path/to/agentlink/labor archive a64d60d | tar -xf - -C /path/to/agentlink/labor-src
python3.12 -m venv /path/to/agentlink/labor-venv
/path/to/agentlink/labor-venv/bin/python -m pip install /path/to/agentlink/core-src/packages/agentlink-processing
/path/to/agentlink/labor-venv/bin/python -m pip install /path/to/agentlink/labor-src/services/labor-hr-mcp
```

```sh
# PFV와 펀드 (패키지 하나를 같이 씀)
mkdir -p /path/to/agentlink/funds-src
git clone https://github.com/capitalparser/agentlink-domain-funds-pfv.git /path/to/agentlink/funds
git -C /path/to/agentlink/funds archive 7289abf | tar -xf - -C /path/to/agentlink/funds-src
python3.12 -m venv /path/to/agentlink/funds-venv
/path/to/agentlink/funds-venv/bin/python -m pip install /path/to/agentlink/core-src/packages/agentlink-processing
/path/to/agentlink/funds-venv/bin/python -m pip install /path/to/agentlink/funds-src
```

```sh
# 회계·감사
mkdir -p /path/to/agentlink/accounting-src
git clone https://github.com/capitalparser/agentlink-domain-accounting-finance.git /path/to/agentlink/accounting
git -C /path/to/agentlink/accounting archive bb38e69 | tar -xf - -C /path/to/agentlink/accounting-src
python3.12 -m venv /path/to/agentlink/accounting-venv
/path/to/agentlink/accounting-venv/bin/python -m pip install /path/to/agentlink/core-0.11.26-src/packages/agentlink-processing
/path/to/agentlink/accounting-venv/bin/python -m pip install /path/to/agentlink/accounting-src/services/accounting-mcp
```

```sh
# 공시
mkdir -p /path/to/agentlink/disclosure-src
git clone https://github.com/capitalparser/agentlink-domain-disclosure.git /path/to/agentlink/disclosure
git -C /path/to/agentlink/disclosure archive 9a331bb | tar -xf - -C /path/to/agentlink/disclosure-src
python3.12 -m venv /path/to/agentlink/disclosure-venv
/path/to/agentlink/disclosure-venv/bin/python -m pip install /path/to/agentlink/core-0.11.20-src/packages/agentlink-processing
/path/to/agentlink/disclosure-venv/bin/python -m pip install /path/to/agentlink/disclosure-src/services/disclosure-mcp
```

```sh
# 법령
mkdir -p /path/to/agentlink/law-src
git clone https://github.com/capitalparser/agentlink-domain-regulation.git /path/to/agentlink/law
git -C /path/to/agentlink/law archive 41bc386 | tar -xf - -C /path/to/agentlink/law-src
python3.12 -m venv /path/to/agentlink/law-venv
/path/to/agentlink/law-venv/bin/python -m pip install /path/to/agentlink/core-0.11.20-src/packages/agentlink-processing
/path/to/agentlink/law-venv/bin/python -m pip install /path/to/agentlink/law-src/services/law-mcp
```

```sh
# 딜·기업법
mkdir -p /path/to/agentlink/deal-src
git clone https://github.com/capitalparser/agentlink-domain-deal-corporate.git /path/to/agentlink/deal
git -C /path/to/agentlink/deal archive 96e93f7 | tar -xf - -C /path/to/agentlink/deal-src
python3.12 -m venv /path/to/agentlink/deal-venv
/path/to/agentlink/deal-venv/bin/python -m pip install /path/to/agentlink/core-0.11.26-src/packages/agentlink-processing
/path/to/agentlink/deal-venv/bin/python -m pip install /path/to/agentlink/deal-src/services/deal-corporate-mcp
```

```sh
# 비영리·공공 감사
mkdir -p /path/to/agentlink/nonprofit-src
git clone https://github.com/capitalparser/agentlink-domain-nonprofit-public-audit.git /path/to/agentlink/nonprofit
git -C /path/to/agentlink/nonprofit archive 40e00ce | tar -xf - -C /path/to/agentlink/nonprofit-src
python3.12 -m venv /path/to/agentlink/nonprofit-venv
/path/to/agentlink/nonprofit-venv/bin/python -m pip install /path/to/agentlink/core-0.11.21-src/packages/agentlink-processing
/path/to/agentlink/nonprofit-venv/bin/python -m pip install /path/to/agentlink/nonprofit-src/services/nonprofit-public-audit-mcp
```

```sh
# 외국환
mkdir -p /path/to/agentlink/finance-src
git clone https://github.com/capitalparser/agentlink-domain-accounting-finance.git /path/to/agentlink/finance
git -C /path/to/agentlink/finance archive 290fc2b | tar -xf - -C /path/to/agentlink/finance-src
python3.12 -m venv /path/to/agentlink/finance-venv
/path/to/agentlink/finance-venv/bin/python -m pip install /path/to/agentlink/core-0.11.25-src/packages/agentlink-processing
/path/to/agentlink/finance-venv/bin/python -m pip install /path/to/agentlink/finance-src/services/finance-mcp
```

```sh
# 거래 규제
mkdir -p /path/to/agentlink/trade-src
git clone https://github.com/capitalparser/agentlink-domain-regulation.git /path/to/agentlink/trade
git -C /path/to/agentlink/trade archive 5e48065 | tar -xf - -C /path/to/agentlink/trade-src
python3.12 -m venv /path/to/agentlink/trade-venv
/path/to/agentlink/trade-venv/bin/python -m pip install /path/to/agentlink/core-0.11.26-src/packages/agentlink-processing
/path/to/agentlink/trade-venv/bin/python -m pip install /path/to/agentlink/trade-src/services/trade-mcp
```

세무는 소스가 아니라 **전달받은 휠**로 설치합니다. 휠에 맞는 레지스트리가 함께 들어 있습니다. 자세한 절차는 [세무 단독 설치 안내](TAX_ONLY_SETUP.md)에 있습니다.

```sh
# 세무
python3.12 -m venv /path/to/agentlink/tax-venv
/path/to/agentlink/tax-venv/bin/python -m pip install /path/to/agentlink/core-0.11.24-src/packages/agentlink-processing
/path/to/agentlink/tax-venv/bin/python -m pip install /path/to/authorized/tax-domain.whl
```

받은 휠은 `compatibility.json`의 `wheel_sha256`과 대조할 수 있습니다. 다만 **세무와 인사노무는 같은 커밋이라도 다시 빌드할 때마다 해시가 달라집니다.** 이 두 곳은 해시가 다르다고 다른 코드라고 보지 말고 커밋으로 확인하세요(`wheel_rebuild_reproducible: false`). Core, 국가연구개발, 보조금, PFV·펀드, 회계·감사, 공시, 법령, 딜·기업법, 비영리·공공 감사, 외국환, 거래 규제는 두 번 빌드한 해시가 같았습니다.

### 실행

`..._MCP_COMMAND`에는 그 가상환경의 Python 절대경로를 넣습니다. 인자는 아래가 기본값이라 보통 넣지 않아도 됩니다.

| 도메인 | 명령 변수 | 기본 인자 | 선택 변수 |
|---|---|---|---|
| 세무 | `AGENTLINK_TAX_MCP_COMMAND` | `-m agentlink_tax.server` | `AGENTLINK_TAX_MCP_ARGS`, `AGENTLINK_CREDENTIALS_PATH` |
| 국가연구개발 | `AGENTLINK_RND_MCP_COMMAND` | `-m agentlink_domain_rnd` | `AGENTLINK_RND_MCP_ARGS`, `AGENTLINK_RND_MCP_STATE_ROOT` |
| 보조금 | `AGENTLINK_SUBSIDY_MCP_COMMAND` | `-m agentlink_domain_subsidy` | `AGENTLINK_SUBSIDY_MCP_ARGS`, `AGENTLINK_SUBSIDY_MCP_STATE_ROOT` |
| 인사노무 | `AGENTLINK_LABOR_HR_MCP_COMMAND` | `-m agentlink_labor_hr.server --no-ledger-input` | `AGENTLINK_LABOR_HR_MCP_ARGS` |
| PFV | `AGENTLINK_PFV_MCP_COMMAND` | `-m agentlink_domain_funds_pfv.pfv.server` | `AGENTLINK_PFV_MCP_ARGS` |
| 펀드 | `AGENTLINK_FUNDS_MCP_COMMAND` | `-m agentlink_domain_funds_pfv.funds.server` | `AGENTLINK_FUNDS_MCP_ARGS` |
| 회계·감사 | `AGENTLINK_ACCOUNTING_MCP_COMMAND` | `-m agentlink_accounting.server` | `AGENTLINK_ACCOUNTING_MCP_ARGS` |
| 공시 | `AGENTLINK_DISCLOSURE_MCP_COMMAND` | `-m agentlink_disclosure.server` | `AGENTLINK_DISCLOSURE_MCP_ARGS`, `OPENDART_API_KEY` |
| 법령 | `AGENTLINK_LAW_MCP_COMMAND` | `-m agentlink_law.server` | `AGENTLINK_LAW_MCP_ARGS`, `LAW_GO_KR_OC` 또는 `AGENTLINK_LAW_SOURCE` |
| 딜·기업법 | `AGENTLINK_DEAL_MCP_COMMAND` | `-m agentlink_deal_corporate.server` | `AGENTLINK_DEAL_MCP_ARGS` |
| 비영리·공공 감사 | `AGENTLINK_NONPROFIT_MCP_COMMAND` | `-m agentlink_nonprofit_audit.server` | `AGENTLINK_NONPROFIT_MCP_ARGS` |
| 외국환 | `AGENTLINK_FINANCE_MCP_COMMAND` | `-m agentlink_finance.server` | `AGENTLINK_FINANCE_MCP_ARGS` |
| 거래 규제 | `AGENTLINK_TRADE_MCP_COMMAND` | `-m agentlink_trade.server` | `AGENTLINK_TRADE_MCP_ARGS` |

`..._MCP_ARGS`는 JSON 문자열 배열입니다. 소스 폴더에서 돌릴 때만 `..._MCP_PYTHONPATH`를 씁니다.

상위 서버는 이 저장소에서 `npm ci && npm run build`로 만듭니다. 아래는 열세 도메인을 모두 켜는 예시입니다. 쓰지 않는 도메인의 줄은 빼세요.

```sh
AGENTLINK_TAX_MCP_COMMAND=/path/to/agentlink/tax-venv/bin/python \
AGENTLINK_RND_MCP_COMMAND=/path/to/agentlink/rnd-venv/bin/python \
AGENTLINK_SUBSIDY_MCP_COMMAND=/path/to/agentlink/subsidy-venv/bin/python \
AGENTLINK_LABOR_HR_MCP_COMMAND=/path/to/agentlink/labor-venv/bin/python \
AGENTLINK_PFV_MCP_COMMAND=/path/to/agentlink/funds-venv/bin/python \
AGENTLINK_FUNDS_MCP_COMMAND=/path/to/agentlink/funds-venv/bin/python \
AGENTLINK_ACCOUNTING_MCP_COMMAND=/path/to/agentlink/accounting-venv/bin/python \
AGENTLINK_DISCLOSURE_MCP_COMMAND=/path/to/agentlink/disclosure-venv/bin/python \
AGENTLINK_LAW_MCP_COMMAND=/path/to/agentlink/law-venv/bin/python \
AGENTLINK_DEAL_MCP_COMMAND=/path/to/agentlink/deal-venv/bin/python \
AGENTLINK_NONPROFIT_MCP_COMMAND=/path/to/agentlink/nonprofit-venv/bin/python \
AGENTLINK_FINANCE_MCP_COMMAND=/path/to/agentlink/finance-venv/bin/python \
AGENTLINK_TRADE_MCP_COMMAND=/path/to/agentlink/trade-venv/bin/python \
node dist/index.js
```

초안 도구까지 쓰려면 위 줄들에 `AGENTLINK_TOOLSET=all \`를 더합니다. 없으면 안내 도구만 보입니다.

국가연구개발과 보조금은 상태 폴더(`..._MCP_STATE_ROOT`)를 설정하지 않으면 패키지에 든 카탈로그를 씁니다. 설정한다면 두 폴더를 반드시 서로 다르게 둡니다.

### 운영체제

| 운영체제 | 상태 |
|---|---|
| macOS (arm64) | 확인함. 버전은 `compatibility.json`의 `runtime`. 세무의 지금 버전은 macOS에서 확인하지 않음 |
| Linux (x86_64) | 확인함. 버전은 `compatibility.json`의 `runtime.linux_checked`. 열세 분야의 지금 버전을 2026-12-31에 확인함 |
| Windows | 확인하지 않음. Core가 Windows에 없는 Python 모듈 `fcntl`을 불러오므로 시작하지 못할 수 있습니다 |

## 바뀌거나 없어진 도구

예전 보조금 도구 7개는 없어졌고 별칭도 없습니다. 가까운 새 도구는 [보조금 문서의 표](SUBSIDY_DOMAIN_BRIDGE.md#예전-도구에서-바뀐-점)에 있습니다. 이번 consumer-v1에서 새로 없어지거나 이름이 바뀐 도구는 없습니다.

## 규칙이 닿는 주제

Core 0.11.10 묶음부터 `tax_search_rules`, `labor_search_rules`, `subsidy_search_rules`, `rnd_search_rules`의 규칙마다 두 칸이 붙습니다. 다른 분야의 규칙을 같은 이름으로 함께 읽기 위한 것입니다. 입력 형식은 그대로입니다.

| 칸 | 뜻 | 찾는 말 |
|---|---|---|
| `accounting_topics: [{id, label_ko}]` | 닿는 회계 주제(정부보조금, 이연법인세 등) | `accounting:government_grant` |
| `work_topics: [{id, label_ko, works}]` | 닿는 업무 주제(우발부채, 급여 지급 등)와 그 주제를 보는 업무 | `work:contingent_liability`, 업무 전체는 `work:audit`, `work:deal`, `work:tax` |

- 이름은 Core `accounting_topics`, `work_topics`의 닫힌 목록입니다. 목록에 없는 이름으로 찾으면 0건입니다.
- 함께 볼 규칙이라는 뜻입니다. 회계처리, 감사 절차, 실사 결과, 세무 처리나 적용 여부를 말하지 않습니다. AI가 적었고 사람이 확인하기 전입니다.
- 이 서버 도구의 `limit` 안에서만 돌려줍니다. 보조금의 `detail=summary`는 `works`를 뺍니다.
- PFV·펀드, 회계·감사, 공시의 규칙에는 아직 이 칸이 없습니다.

## 조문 사이의 관계

Core 0.11.11 묶음부터 `subsidy_get_rule`, `rnd_get_rule`, `labor_search_rules`의 규칙과 `tax_check_subsidy_deduction` 결과에 `knowledge_links`가 붙을 수 있습니다. 이어진 것이 없으면 칸이 없습니다. 입력 형식은 그대로입니다.

| 칸 | 뜻 |
|---|---|
| `relation`, `relation_ko` | 관계의 이름. 위임(`delegates_to`), 예외(`exception_to`), 적용 조건(`applies_when`), 다룸(`about`), 대응(`corresponds_to`) 등 |
| `from`, `to` | 잇는 두 항목(`id`, `name_ko`) |
| `quotes` | 관계를 말하는 조문의 문구. 인사노무의 `detail=summary`는 뺍니다 |
| `state`, `state_ko` | `confirmed_in_text`(문구가 조문에 있음), `attached`(붙인 관계), `candidate`(후보) |
| `supports_conclusion` | 결론의 근거로 써도 되는 관계인지. 회계와의 연결은 늘 `false`입니다 |
| `human_checked` | 사람이 확인했는지. 지금은 모두 `false`입니다 |

- 이름은 Core `knowledge_links`의 닫힌 목록입니다. `supports_conclusion`이 `false`인 것은 함께 볼 자리로만 보여 주세요.
- 문구가 조문에 있다는 것까지만 확인했습니다. 그 문구가 관계의 뜻과 맞는지는 사람이 봐야 합니다.

## 부처마다 다른 규정

보조금 `efea471`과 국가연구개발 `6277ea8`(둘 다 Core 0.11.12)부터 부처와 전문기관의 지침, 규정, 훈령, 고시를 조문 단위로 찾고 견줄 수 있습니다. 세 도구는 두 분야에 같은 입력으로 있으며 선택 도구입니다. 앞 버전 도메인을 연결하면 이 도구만 보이지 않습니다.

| 도구(`subsidy_`, `rnd_`) | 하는 일 | 입력 |
|---|---|---|
| `search_agency_rules` | 낱말로 조문 찾기 | `query`(1~200자), 선택 `agency`(40자까지), `as_of`, `limit`(1~30) |
| `compare_agency_rules` | 한 주제를 부처별로 견주기 | `topic`(1~200자), 선택 `agencies`(20곳까지), `include_programs`, `as_of`, `limit`(1~30), `offset` |
| `get_agency_rule` | 조문 하나의 전문과 예외, 위임 관계 | `article_id`(1~80자), 선택 `as_of` |

세 도구 모두 `detail`(`full`, `summary`)도 받습니다.

| | 보조금·정부지원사업 | 국가연구개발 |
|---|---:|---:|
| 문서 | 98 | 78 |
| 조문 | 3,158 | 3,282 |
| 기관 | 29 | 28 |
| 조문 사이의 관계(예외, 위임, 적용) | 192 | 164 |

- 모르는 부처나 주제를 넣으면 `needs_information`과 함께 아는 이름을 `unmatched.known`으로 돌려줍니다.
- 0건이나 "조문을 찾지 못한 규정"은 규정이 없다는 뜻이 아닙니다. 별표와 서식의 내용, 해마다 나오는 공고, 전문기관이 안에서만 쓰는 지침은 담지 않았습니다.
- 어느 규정이 그 사업에 적용되는지는 정하지 않습니다. `decision_use_allowed`는 늘 `false`이고 사람이 확인하기 전입니다.
- 원문은 국가법령정보센터에서 받아 묶어 둔 것입니다. `as_of`를 빼면 오늘을 기준으로 시행 여부를 가리지만, 묶은 뒤에 바뀐 내용은 들어 있지 않으니 원문 링크로 확인하세요.

### 근거 조문이 바뀐 규칙

`subsidy_get_rule`, `rnd_get_rule`과 `subsidy_search_rules`, `rnd_search_rules`의 규칙에는 근거 조문이 바뀌었을 때만 다음 칸이 붙습니다. 없으면 담아 둔 판 안에서는 바뀐 것이 없다는 뜻입니다.

| 칸 | 뜻 |
|---|---|
| `needs_recheck` | 규칙을 쓴 뒤 근거 조문이 바뀌어 이미 시행 중입니다. 사람이 다시 볼 때까지 그대로 결론에 쓰지 마세요 |
| `changes_ahead` | 공포된 새 판에서 근거 조문이 바뀝니다. `effective_from`부터 `needs_recheck`로 옮겨 갑니다 |

줄마다 `title`(문서), `locator`(조문), `change_ko`(무엇이 바뀌었는지), `effective_from`(시행일), `official_url`(원문)이 있습니다. 같은 내용이 `answer`에도 문장으로 나옵니다.

## 답이 어디서 온 자료인지

세무, 인사노무, PFV·펀드, 회계·감사는 Core 0.11.14 묶음부터, 보조금과 국가연구개발은 0.11.15 묶음부터, 공시와 법령은 처음 연결한 판부터 도구의 답마다 `data_basis`가 붙습니다. 도메인이 저장해 둔 자료인지, 물을 때마다 외부 API에 묻는 자료인지를 나눠 보여 줍니다. 도구 이름과 입력은 그대로입니다.

| 칸 | 뜻 |
|---|---|
| `source`, `label_ko` | 자료의 이름 |
| `path`, `path_ko` | `stored`(저장한 자료) 또는 `live`(API로 바로 확인) |
| `as_of` | 저장한 자료에만 있습니다. 받았거나 마지막으로 확인한 날이며, 적어 둔 날이 없으면 `null`입니다 |
| `asked_at`, `state` | API 자료에만 있습니다. 물은 시각과 결과(`answered`, `partly_failed`, `failed`) |

- API 자료는 그 답에서 실제로 물었을 때만 나옵니다. 인증키가 없어 묻지 못했으면 줄이 없습니다. 잠깐 갖고 있던 응답을 다시 쓰면 처음 받은 시각을 적습니다.
- 답이 목록인 도구(`rnd_search_rules` 등)와 닫힌 계약인 `tax_answer_practitioner_question`, `tax_export_rule_cards`는 같은 줄을 결과의 `_meta`에 `agentlink/data_basis`로 둡니다. 이 서버는 그대로 넘깁니다.
- 어디서 온 자료인지만 말합니다. 지금도 시행 중이라거나 결론에 충분하다는 뜻이 아닙니다.

## 되돌리기

상위 서버, Core, 도메인은 **한 묶음으로** 되돌립니다. 도메인마다 Core 버전을 정확히 고정하므로 하나만 되돌리면 시작하지 못하거나 점검이 멈춥니다.

| | 지금 묶음 | 직전 묶음 |
|---|---|---|
| 상위 서버 | `8e4cb5b` 다음 판부터 | `8e4cb5b` |
| Core | 보조금·국가연구개발 0.11.15 `e2e6687`, 공시·법령 0.11.20 `d8b92be`, 비영리·공공 감사 0.11.21 `0e36064`, 세무 0.11.24 `8596d6f`, 외국환 0.11.25 `981ee64`, 회계·감사, 딜·기업법, 거래 규제 0.11.26 `0dad761`, 나머지 0.11.14 `fe40eee` | 딜·기업법만 0.11.21 `0e36064`, 나머지는 같음 |
| 세무 | `af7721c` | `071c021` |
| 보조금 | `2ac8a14` | `2707170` |
| 국가연구개발 | `0fa4dbf` | 같음 |
| 인사노무 | `a64d60d` | 같음 |
| PFV·펀드 | `7289abf` | 같음 |
| 회계·감사 | `bb38e69` | 같음 |
| 공시 | `9a331bb` | 같음 |
| 법령 | `41bc386` | 같음 |
| 딜·기업법 | `96e93f7` | `7e426ca` |
| 비영리·공공 감사 | `40e00ce` | 같음 |
| 외국환 | `290fc2b` | 없음 |
| 거래 규제 | `5e48065` | 없음 |

1. 직전 묶음을 **새 가상환경**에 설치합니다. 지금 가상환경은 지우지 않습니다.
2. 상위 서버를 `8e4cb5b`에서 `npm ci && npm run build`로 만듭니다.
3. `..._MCP_COMMAND`를 새 가상환경으로 바꾸고 서버를 재시작합니다. `refresh`로는 바뀌지 않습니다.
4. `agentlink_bridge_status`가 `ready`이고 필요한 도구가 `verified_tool_names`에 있는지 확인합니다.

직전 묶음은 그 커밋의 README에 적힌 조합입니다. 이번 작업에서 다시 설치해 보지는 않았습니다.
