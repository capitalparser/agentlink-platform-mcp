# 인사노무 도메인 브리지

[agentlink-domain-labor-hr](https://github.com/capitalparser/agentlink-domain-labor-hr)의 인사노무 MCP를 로컬 stdio 자식으로 연결합니다. 선택 사항입니다. `AGENTLINK_LABOR_HR_MCP_*` 변수가 하나라도 설정된 경우에만 자식을 실행하고 `labor_` 도구를 등록합니다. 설정하지 않으면 기존 시작과 같고 `agentlink_bridge_status`는 `labor_hr`를 `not_configured`로 표시합니다.

공용 stdio 클라이언트(`src/domains/stdio`)를 그대로 씁니다. 자식의 `tools/list`를 읽어 입력 스키마가 계약과 호환되고 annotation이 정확히 `readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false`일 때만 도구를 표시합니다. 검증 중이거나 실패하면 도구는 비활성 상태로 남고, 다른 도메인 도구에는 영향이 없습니다.

## 급여대장 입력은 연결하지 않음

- 자식은 항상 `--no-ledger-input`으로 실행합니다. `AGENTLINK_LABOR_HR_MCP_ARGS`에 이 인자가 없으면 브리지가 끝에 붙입니다. 이 인자로 실행된 자식은 급여대장 원본 입력 도구 `extract_payroll_facts`를 등록하지 않습니다.
- 자식이 그 도구를 내놓더라도 브리지 계약에 없으므로 상위 서버에 표시되지 않습니다(테스트로 확인).
- `build_payroll_facts`도 연결하지 않습니다. 이 도구는 로컬 세션에서 만든 작업 ID와 검토된 사실이 필요하므로 직접 연결된 로컬 세션에서만 씁니다.
- 자식에게는 `PATH, HOME, LANG, LC_ALL, TZ, TMPDIR, PYTHONPATH`만 전달합니다. `LABOR_HR_LEDGER_DIR`도 전달하지 않습니다.
- 인자와 별도로 자식 환경에 `LABOR_HR_MCP_LEDGER_INPUT=off`를 항상 넣습니다(부모 값보다 우선). 인자나 환경 중 하나만 지켜져도 자식은 급여대장 입력 도구를 등록하지 않습니다.
- 위 인자와 환경은 자식 프로세스 단위이므로 `labor_draft_pay_statements`를 포함한 모든 `labor_` 도구 호출에 똑같이 적용됩니다(테스트로 확인).

## 도구

모든 결과는 `decision_use_allowed=false`인 사람 검토용 workpaper 초안입니다. 법정 숫자는 사람이 확인하기 전까지 `legal_figures_status=pending_human_check`입니다. 입력에는 성명·주민등록번호 대신 가명 `payee_ref`만 넣습니다.

| 우산 도구 | 도메인 도구 | 입력 |
|---|---|---|
| `labor_health` | `health` | 없음 |
| `labor_list_labor_hr_workflows` | `list_labor_hr_workflows` | 없음 |
| `labor_get_workflow_contract` | `get_workflow_contract` | `workflow_id` 1–80자 |
| `labor_check_payroll_facts` | `check_payroll_facts` | `document` (payroll-payment-facts v1/v2, JSON UTF-8 262,144바이트 이하) |
| `labor_prepare_social_insurance_report` | `prepare_social_insurance_report` | `report_kind` (`acquisition`·`loss`·`annual_remuneration`), `payment_facts` 객체, 선택 `events` 객체 배열(최대 5000, 기본 `[]`), 선택 nullable `report_year` 2000–2100 |
| `labor_list_external_labor_sources` | `list_external_labor_sources` | 없음 |
| `labor_review_pay_components` | `review_pay_components` | `workplace_size` (`five_or_more`·`under_five`·`unknown`), `workers` 객체 배열 1–5000(아래 '꼭 필요한 칸'), 선택 `difference_tolerance_krw` (`0`–`99999`, 기본 `"0"`) |
| `labor_prepare_severance_leave_workpaper` | `prepare_severance_leave_workpaper` | `request` 객체 |
| `labor_prepare_labor_audit_workpaper` | `prepare_labor_audit_workpaper` | `request` 객체 |
| `labor_draft_employment_contract` (선택) | `draft_employment_contract` | `request` 객체. 꼭 필요한 칸은 `employee_ref`, `employment_type`(고용 형태), `workplace_size`(사업장 규모: `five_or_more`, `under_five`, 모르면 `unknown`)입니다. `regular`는 기간을 정하지 않은 고용이며, 다른 형태이거나 모르면 `regular`로 적지 말고 사용자에게 알립니다 |
| `labor_build_onboarding_offboarding_checklist` (선택) | `build_onboarding_offboarding_checklist` | `request` 객체. 꼭 필요한 칸은 `kind`(`onboarding`, `offboarding`), `employee_ref`, `employment_type`(고용 형태), `event_date`(입사일 또는 마지막 근무일)입니다 |
| `labor_draft_pay_statements` (선택) | `draft_pay_statements` | `payment_facts` 객체(검토를 마친 payroll-payment-facts.v2), 선택 `statements` 객체 배열(최대 5000, 기본 `[]`). 초안의 칸은 근로기준법 제48조 제2항과 같은 법 시행령 제27조의2의 기재 사항 순서입니다 |
| `labor_search_rules` (선택) | `search_rules` | `query` 1~200자, 선택 `workplace_size`(`five_or_more`, `under_five`, 기본 `unknown`), 선택 `as_of`(`YYYY-MM-DD`, 달력에 있는 날짜), 선택 `limit` 1~10(기본 4). 주제어로 규칙을 찾습니다. labor-hr `94215aa`부터 있습니다. 그 전 버전을 연결하면 나머지 도구만 보입니다 |

(선택) 도구는 선택 릴레이입니다. 자식 `tools/list`에 같은 이름으로 있고, 입력 스키마가 계약과 호환되며, annotation이 위 읽기 전용 값과 정확히 같을 때만 표시합니다. 없거나 다르면 그 도구만 숨기고 나머지 9개 도구와 `labor_hr` 상태(`ready`)는 그대로입니다. 그래서 labor-hr `bf4dab5` 이전 자식에서도 기존 도구는 계속 동작합니다. 세 도구 모두 사용자가 넣은 값이나 검토를 마친 사실만 받고 급여대장 파일이나 작업 ID를 받지 않습니다.

`document`·`request`·`payment_facts`·`statements` 항목의 내부 스키마는 도메인이 검증하고, 실패하면 값 없이 코드와 경로만 담은 `status: invalid` 결과를 돌려줍니다. 브리지는 최상위 필드와 공용 인수 검사(짝 없는 surrogate, 깊이 20, 262,144바이트, own `__proto__`)만 합니다.

지금 확인한 버전은 labor-hr `0786f93`(Core 0.11.14)입니다. 앞 기준 `7dca198`과 도구 이름, 입력이 같고, 임금명세서와 퇴직금 규칙에 세무의 원천징수 규칙으로 가는 연결이 더해졌습니다. `7dca198`은 그 앞 기준 `6995058`과 도구 이름, 입력이 같고, 육아휴직 규칙에 세무 규칙으로 가는 연결이 더해졌습니다. `6995058`은 그 앞 기준 `a64d60d`와 도구 이름, 입력이 같고, 2027-01-01부터의 고용보험 가입 기준과 고용·산재 보수 신고 규칙이 더해졌습니다. `a64d60d`는 `abc067c`(Core 0.11.8)와 도구 목록이 같습니다. `labor_search_rules`의 규칙마다 닿는 회계 주제(`accounting_topics`)와 업무 주제(`work_topics`)가 붙고, 검색어 `accounting:<주제>`, `work:<주제>`, `work:<업무>`로 이어진 규칙만 찾습니다([규칙이 닿는 주제](CONSUMER_CONTRACT.md#규칙이-닿는-주제)). `labor_search_rules`의 규칙에는 [조문 사이의 관계](CONSUMER_CONTRACT.md#조문-사이의-관계)가 붙습니다. `6420525`와 도구 이름·입력·annotation이 같고 `search_rules`가 더해졌으며, 그 입력은 [호환 목록](../tests/fixtures/consumer-v1/compatibility.json)에 있습니다. 계약은 [`tests/labor-hr/fixtures/domain-tools.6420525.json`](../tests/labor-hr/fixtures/domain-tools.6420525.json)에 기록한 labor-hr `6420525`(Core 0.11.6)의 실제 `tools/list`(`--no-ledger-input`)와 호환되는지 테스트합니다. `tools/list`는 `99a5904`와 같습니다. `ceaf370`과 비교하면 모든 도구에 선택 입력 `detail`이 더해졌고, 나머지 입력과 annotation은 같습니다. `6420525`부터는 `request` 같은 인자 안쪽에 사용자가 지어낸 칸 이름을 결과의 오류 위치에서 `#key`로 가립니다. 그 전 버전은 넣은 칸 이름을 그대로 돌려줍니다. 인자 옆(도구 인자 맨 위)에 지어 넣은 칸은 이 서버의 입력 검사가 `#key`로 가립니다. 결과 맨 앞의 한국어 결론 `answer`와 `detail`(`full` 기본값, `summary`)은 [소비자 연동 안내](CONSUMER_CONTRACT.md#결론answer과-짧은-결과detail)를 보세요. `99a5904`에서 점검이 달라진 점은 다음과 같습니다.

- 월 기준시간을 0시간으로 적으면 계산하지 않고 `status: invalid`로 칸 위치만 돌려줍니다. 모르면 0 대신 비워 두세요.
- 급여 지급 건의 퇴사일이 달력에 없는 날짜이면 4대보험 신고 준비가 `status: invalid`로 멈춥니다.
- 같은 줄 번호(`line_id`)의 지급 건이 두 번 들어 있거나 합계를 바꾸는 칸이 비어 있으면 정상으로 읽지 않고 묻습니다. 이때 결과는 `needs_information`입니다.

`ceaf370`까지의 기록은 다음과 같습니다. `ceaf370`의 도구 이름·입력 스키마·annotation은 처음 기록한 `bf4dab5`와 같습니다(`354a1c9`·`98b842e`·`ceaf370`에서 바뀐 것은 설명, 결과, 실행할 때 하는 입력 검사뿐). 기존 9개 도구와 `build_payroll_facts`의 스키마·annotation은 이전 기록(`2fabb03`)과 같습니다. labor-hr main `70b80f1`(Core 0.9.0), `e3cf0d5`(Core 0.10.0), `3e02e41`(Core 0.11.0), `040805f`(Core 0.11.1), `274a6e6`(Core 0.11.2)의 `tools/list`도 이 기록과 바이트 단위로 같고, `24d3911`(Core 0.11.3), `354a1c9`(Core 0.11.4), `98b842e`(Core 0.11.5), `ceaf370`(Core 0.11.6)도 도구 이름·입력 스키마·annotation이 이 기록과 같습니다. 도메인 도구 목록이 바뀌면 이 기록, 도구 정의, 테스트를 함께 갱신하세요. `health` 결과에는 `legal_figures_registry` 키가 있고, 브리지는 이 값을 그대로 전달합니다.

## 설치와 설정

실행 Python(`AGENTLINK_LABOR_HR_MCP_COMMAND`)은 Python 3.12입니다. labor-hr main `70b80f1`부터 업무 등록부와 vendor 데이터가 패키지 데이터에 들어 있으므로, 도메인 패키지를 일반(non-editable) 설치해 그대로 실행합니다. 도메인 패키지는 다음에 의존합니다.

- `mcp>=1.30,<2`, `pydantic>=2.7`, `jsonschema>=4.23`
- Core `agentlink-processing==0.11.14`. [agentlink-platform-core](https://github.com/capitalparser/agentlink-platform-core) `fe40eee`의 `packages/agentlink-processing`에서 설치합니다. 같은 이름의 다른 패키지는 쓰지 않습니다. Core는 패키지 색인에 없으므로 도메인 패키지보다 먼저 설치합니다.

```sh
python3.12 -m venv /path/to/labor-venv
git -C /path/to/agentlink-platform-core archive fe40eee packages/agentlink-processing | tar -xf - -C /path/to/core-src
git -C /path/to/agentlink-domain-labor-hr archive 0786f93 services/labor-hr-mcp | tar -xf - -C /path/to/labor-src
/path/to/labor-venv/bin/python -m pip install /path/to/core-src/packages/agentlink-processing
/path/to/labor-venv/bin/python -m pip install /path/to/labor-src/services/labor-hr-mcp
```

이렇게 설치하면 `AGENTLINK_LABOR_HR_MCP_PYTHONPATH`는 설정하지 않습니다. 소스 체크아웃에서 실행하려면 대신 `AGENTLINK_LABOR_HR_MCP_PYTHONPATH`로 `services/labor-hr-mcp/src`를 지정하고, 같은 의존 패키지와 Core를 Python에 설치합니다. Core를 설치하지 않고 PYTHONPATH에 Core의 `packages/agentlink-processing/src`를 경로 구분자(`:`)로 이어 붙여도 됩니다. 이때 Core 의존성 `referencing>=0.37.0`은 Python에 있어야 합니다(`jsonschema`가 함께 설치함).

Core가 없거나 0.11.14보다 옛 버전(예: 0.11.6)이어도 자식은 뜨고 브리지 상태도 `ready`입니다. 이때 점검 도구는 값 없이 `status: stopped`로 멈추고, 기본 도구는 그대로 동작합니다. 정지 결과는 오류(`isError`)가 아니라 정상 응답이며, 브리지는 이를 그대로 전달합니다.

| 도구 | Core 0.11.14 | Core 없음 | Core 버전 불일치(0.11.14보다 옛 Core, 예: 0.11.6) |
|---|---|---|---|
| 기본 도구: `labor_health`, `labor_list_labor_hr_workflows`, `labor_get_workflow_contract`, `labor_list_external_labor_sources` | 동작 | 동작 | 동작 |
| 법정 숫자를 쓰는 점검 도구(예: `labor_prepare_severance_leave_workpaper`, `labor_build_onboarding_offboarding_checklist`, 근로개시일이나 작성일이 있는 `labor_draft_employment_contract`) | 동작 | `stopped`, `LEGAL_FIGURE_REGISTRY_UNAVAILABLE`, `legal_figure_stop.stop_reason=core_package_missing` | `stopped`, `LEGAL_FIGURE_REGISTRY_UNAVAILABLE`, `legal_figure_stop.stop_reason=core_version_mismatch` |
| 그 밖의 점검 도구(예: `labor_check_payroll_facts`, `labor_draft_pay_statements`, `labor_prepare_social_insurance_report`, 두 날짜가 모두 없는 `labor_draft_employment_contract`) | 동작 | `stopped`, `CORE_PACKAGE_UNAVAILABLE`, `core_stop.stop_reason=core_package_missing` | `stopped`, `CORE_VERSION_MISMATCH`, `core_stop.stop_reason=core_version_mismatch` |

labor-hr `354a1c9`부터 근로계약서는 날짜가 있느냐에 따라 위 두 줄 중 하나로 멈춥니다. 그래서 브리지나 호출하는 쪽은 `LEGAL_FIGURE_REGISTRY_UNAVAILABLE`과 `CORE_VERSION_MISMATCH`(또는 `CORE_PACKAGE_UNAVAILABLE`)를 모두 정지로 받아야 합니다. 이 브리지는 정지 코드를 해석하지 않고 그대로 전달합니다.

입력 형식이 틀리면 Core 확인보다 먼저 `status: invalid`를 돌려줍니다. `labor_health`의 `status`는 Core와 관계없이 `ok`이고, Core 상태는 `legal_figures_registry`로 확인합니다.

| 값 | 뜻 | 조치 |
|---|---|---|
| `available` | Core 0.11.14이 연결됨 | 없음 |
| `unavailable_core_package_missing` | Core가 설치되지 않음 | Core 설치나 PYTHONPATH 확인 |
| `unavailable_core_version_mismatch` | 설치된 Core가 0.11.14보다 옛 버전(예: 0.11.6)임 | Core를 `fe40eee`의 0.11.14로 교체 |

법정 숫자를 쓰는 결과에는 사용한 숫자를 정리한 `legal_figures_table_md`가 들어갑니다.

### 점검 결과 상태(`result_state`)

Core 0.10.0부터 점검 결과에는 Core `result-state.v1` 계약의 `result_state` 객체가 붙고, 최상위 `status`는 `result_state.state`와 같습니다. Core가 없거나 버전이 맞지 않아 멈춘 결과에는 `result_state` 대신 위 표의 `legal_figure_stop` 또는 `core_stop`이 붙습니다. 정지, 빈 입력, 0건, 열린 질문, 끝까지 하지 못한 점검이 하나라도 있으면 `ok`가 아닙니다. 예를 들어 체크리스트는 `as_of_date`가 없으면 기한 경과 점검을 하지 못하므로 `missing_inputs`에 `기준일`을 넣습니다(labor-hr `24d3911` 전에는 `as_of_date`라는 이름이었습니다). labor-hr `3e02e41`(Core 0.11.0)부터는 받음(`received`)이나 필요 없음(`not_applicable`)으로 입력하지 않은 서류(입력 없음, 확인 필요, 없음)도 '증빙' 절의 빈 입력이 되어 `missing_inputs`에 서류 이름으로 붙고 `open_documents`에 남습니다. 그래서 `as_of_date`만 넣으면 여전히 `needs_information`이고, `as_of_date`와 함께 필요한 서류를 모두 받음이나 필요 없음으로 넣어야 `ok`입니다. 서류 질문의 선택지는 "받음, 없음, 필요 없음"입니다. 입력 값 `not_applicable`은 그대로이고, 화면에 보이는 이름만 labor-hr `24d3911`에서 '해당 없음'에서 '필요 없음'으로 바뀌었습니다. 주요 필드는 다음과 같습니다.

- `state`, `state_label_ko`, `next_action_ko`: 상태와 다음에 할 일
- `checked_count`, `completed_count`, `review_point_count`, `empty_result`, `empty_reason_ko`: 시도한 점검 수, 끝까지 한 점검 수(labor-hr `24d3911`, Core 0.11.3부터), 검토할 점, 빈 결과 여부. 예를 들어 5인 미만 사업장의 연장·야간·휴일 근로는 가산수당을 계산하지 않으므로 끝까지 한 점검에 들어가지 않고 결과는 `needs_information`입니다. 이때 `labor_review_pay_components`의 해당 행에는 `applicability: exclusion_candidate_small_workplace`와 근거 조문이 붙습니다
- `stopped_checks`, `stops`, `missing_inputs`, `missing_input_questions_ko`, `information_requests`: 멈춘 점검과 더 필요한 자료
- `human_check_required=true`, `decision_use_allowed=false`: 항상 사람 검토용 초안

labor-hr `cc95aea`(Core 0.11.5)부터 결과가 `ok`일 때 `next_action_ko`는 Core 문장("결과를 원문·증빙과 대조하세요. 이 결과는 판정이 아닙니다.")입니다.

`ok`도 판정이 아니라 받은 자료 기준으로 점검을 마쳤다는 뜻입니다. 브리지는 `result_state`를 해석하거나 바꾸지 않고 그대로 전달합니다.

점검 결과의 `report_status`는 검토할 점이 있는지를 요약합니다. labor-hr `24d3911`(Core 0.11.3)부터 `report_status`는 `status`보다 좋게 읽히지 않습니다. `status`가 `ok`가 아니면 검토할 점이 있어도 `report_status=checks_incomplete_see_result_state`이고(전에는 `exceptions_present`), 이때는 `result_state`의 `missing_inputs`·`stops`를 먼저 확인합니다. 요약 건수 줄은 "점검 시도 N건(끝까지 한 점검 M건)" 형식입니다. 법정 숫자 표(`legal_figures_table_md`)의 '근거' 칸은 원문 링크이고, URL이 없는 행은 "(링크 없음)"으로 적습니다. 사람이 확인하기 전의 법정 숫자는 "원문 대조 대기(사람 확인 전)"로 표시됩니다.

### 급여 항목 점검과 결산 점검의 꼭 필요한 칸

| 도구 | 꼭 필요한 칸 | 함께 넣으면 좋은 칸 |
|---|---|---|
| `labor_review_pay_components` | `workers`마다 `payee_ref`, `month`(YYYY-MM), `overtime_hours`, `night_hours`, `holiday_hours_within_8`(휴일 8시간까지), `holiday_hours_over_8`(휴일 8시간 초과) | `minimum_wage_included_pay_krw`(최저임금에 넣는 임금)와 `minimum_wage_hours_basis`(월 기준시간). 없으면 최저임금을 점검하지 않습니다 |
| `labor_prepare_labor_audit_workpaper` | `request`에 `as_of_date`, `plan_type`, `employees`(하나 이상, 각각 `payee_ref`와 `start_date`), `ledger`(모르면 `{}`) | 직원마다 `basis_daily_wage_krw`(하루 기준임금). 없으면 그 직원은 퇴직금 추계에서 빠집니다 |

금액과 시간은 `"100000"`, `"10"`처럼 문자로 적습니다. 시간을 모르면 0으로 채우지 말고 먼저 확인하세요. `plan_type`에 쓸 수 있는 값은 [소비자 연동 안내](CONSUMER_CONTRACT.md#정해진-값을-고르는-칸)에 있습니다. 칸이 빠지거나 틀리면 `status: invalid`이고, 결과에 `workers/0/night_hours`처럼 칸 위치만 나옵니다. 도구가 받지 않는 칸은 이름 대신 `#key`로 나옵니다. 넣은 값은 나오지 않습니다.

### 사람 참조(`payee_ref`, `employee_ref`)

사람은 가명 참조로만 넣습니다. 형식은 `py-`(급여 받는 사람) 또는 `ee-`(직원) 뒤에 16진 16자입니다(예: `py-e545e86321bae63b`, `ee-1a1a1a1a1a1a1a1a`). labor-hr `98b842e`부터는 형식이 맞아도, 16진 안의 숫자가 주민등록번호·외국인등록번호(생년월일 6자리 + 성별 자리 1~8 + 6자리)나 전화번호(휴대전화 010·011·016~019, 서울 02, 지역 031~064, 인터넷 070)로 읽히면 거부합니다. 숫자를 16진 칸에 숨겨 넣으면 결과에 다시 실리기 때문입니다.

| 값(모두 합성) | 결과 | 이유 |
|---|---|---|
| `py-e545e86321bae63b`, `ee-1a1a1a1a1a1a1a1a`, `py-0000000000000001` | 받음 | 번호 모양이 아님 |
| `ee-1111111111111111` | `invalid` | `111111-1111111`로 읽힘(주민등록번호 모양). 같은 숫자를 16번 쓴 값도 걸립니다 |
| `py-a01012345678bcde` | `invalid` | `010-1234-5678`을 품음(휴대전화 모양) |
| `py-ab0212345678cdef` | `invalid` | `02-1234-5678`을 품음(서울 유선전화 모양) |
| `py-a9013321234567bc` | `invalid`(labor-hr `ceaf370`부터) | 숫자 13자리가 이어짐. 날짜가 맞지 않아도 주민등록번호 자리 수와 같으면 거부합니다 |

거부되면 도구 입력의 칸은 `*_REQUEST_INVALID`, 급여 사실 문서(`lines[].payee_ref`)는 `PAYROLL_FACTS_INVALID`로 `status: invalid`이고, 칸 경로만 담고 값은 담지 않습니다. 급여대장 추출이 만드는 참조는 앞 16자가 번호 모양이면 다음 16자를 쓰므로, 같은 사람의 참조가 이전 판과 다를 수 있습니다(약 0.3%, 참조는 원래 작업마다 다름). labor-hr `ceaf370`(Core 0.11.6)은 번호 판별을 Core로 옮겨, 0.11.5 때 만든 참조의 약 0.15%가 이제 번호 모양으로 거부됩니다. **0.11.5 때 만들어 보관한 급여 사실 문서**를 다시 `labor_check_payroll_facts`나 임금명세서 도구에 넣으면 드물게(행의 약 0.16%) `PAYROLL_FACTS_INVALID`로 거부될 수 있습니다. 그러면 같은 급여대장에서 문서를 다시 추출하세요. 새로 추출한 참조는 항상 통과합니다. 알려진 한계: 계좌번호·사업자등록번호처럼 정해진 모양이 없는 긴 숫자는 막지 못합니다. 실제 식별번호에서 참조를 만들지 마세요.

### 자유 기재 칸의 숫자 줄

근로계약서의 `calculation_method`(계산 방법)·`other_terms`(기타 조건)와 임금명세서의 `calculation_method` 칸은 번호를 숨겨 넣지 못하도록 숫자 줄을 검사합니다. 날짜를 점으로 쓰고 수량과 쉼표 없는 금액을 이어 쓴 줄은 전화번호 같은 식별번호로 보고 `IDENTIFIER_IN_FREE_TEXT`(`status: invalid`, 값 없음)로 거부합니다. 날짜를 하이픈으로 쓰거나 금액에 쉼표를 넣거나 단위를 붙이면 통과합니다.

| 예(합성) | 결과 |
|---|---|
| `2026.12.22 12 1200000` | 거부 |
| `2026-12-22 12 1200000`, `2026.12.22 12 1,200,000`, `209시간 × 10030원 = 2096270원`, `12,000원 × 8시간` | 통과 |

labor-hr `ceaf370`부터는 점으로 나눈 번호(`010.1234.5678`, `900101.1234567`)와 괄호 지역번호(`(02) 123-4567`)도 거부합니다. 업무 내용에 `Windows 10.0.19045.3803` 같은 점 구분 버전 번호를 적어도 거부될 수 있으니 이런 번호는 빼고 적으세요.

### 근로계약서 기준일(`drafting_date`)

labor-hr `354a1c9`(Core 0.11.4)부터 `labor_draft_employment_contract`는 법정 숫자(최저임금, 법정 근로시간, 휴게 등)를 찾을 날짜를 서버 시계로 정하지 않습니다. 날짜는 입력에서만 옵니다.

| 넣은 날짜 | 법정 숫자 기준일(`legal_figures_basis`) | 결과 |
|---|---|---|
| `start_date`(근로개시일) | `{"basis_date": "<start_date>", "basis": "start_date"}` | 전과 같음 |
| `start_date` 없이 `drafting_date`(작성일)만, 예: `"drafting_date": "2026-12-21"` | `{"basis_date": "2026-12-21", "basis": "drafting_date_start_date_blank"}` | 작성일 기준으로 대조. 근로개시일은 여전히 빈 입력이라 `needs_information` |
| 둘 다 없음 | `{"basis_date": null, "basis": "basis_date_missing"}` | 대조를 멈춤: `result_state.stops` 1건, `uncounted_stop_checks=["legal_figure_comparison"]`, `legal_figures=[]`, `legal_figures_status="not_used"`, `legal_figures_all_confirmed`·`legal_figures_table_md`는 `null`. 결과는 `needs_information`이고 "문제 없음"이 아닙니다 |

전에는 날짜가 없으면 실행한 날로 조회해 결과를 냈습니다. 근로개시일이 있는 호출의 출력은 그대로입니다. 브리지는 `request` 객체를 그대로 전달하므로 `drafting_date`를 따로 다루지 않습니다.

`labor_build_onboarding_offboarding_checklist`의 `markdown`에서는 비어 있던 '## 멈춘 점검 (0건)' 절이 빠졌습니다(요약 줄은 그대로). 절 이름을 파싱하는 곳은 확인하세요. 이 브리지는 파싱하지 않습니다.

`build_payroll_facts`는 이 브리지에 연결하지 않지만, 로컬 세션에서 직접 쓸 때는 다음을 알아 두세요. labor-hr `24d3911`부터 이 도구의 `status`는 붙은 점검(`check_status`)보다 좋게 읽히지 않고, Core가 없으면 문서는 그대로 주되 `status=stopped`입니다(전에는 `ok`).

브리지는 패키지를 설치하거나 데이터를 내려받지 않습니다.

| 환경 변수 | 설명 | 기본값 |
|---|---|---|
| `AGENTLINK_LABOR_HR_MCP_COMMAND` | Python 실행 파일 또는 stdio 명령 | `python3` |
| `AGENTLINK_LABOR_HR_MCP_ARGS` | 인자 JSON 문자열 배열 (형식 오류 시 `invalid` 상태). `--no-ledger-input`은 항상 붙음 | `["-m","agentlink_labor_hr.server","--no-ledger-input"]` |
| `AGENTLINK_LABOR_HR_MCP_PYTHONPATH` | 자식 PYTHONPATH override | 부모의 PYTHONPATH |

```sh
AGENTLINK_LABOR_HR_MCP_COMMAND=/path/to/venv/bin/python node dist/index.js
```

실제 서버 E2E는 `AGENTLINK_LABOR_HR_E2E_PYTHON`(도메인 패키지와 Core 0.11.14를 설치한 Python)을 설정하면 `node --test tests/labor-hr/e2e.test.mjs`로 실행됩니다. 소스 체크아웃으로 실행할 때만 `AGENTLINK_LABOR_HR_E2E_PYTHONPATH`(labor-hr `src`, 필요하면 Core `src`를 이어 붙임)를 함께 설정합니다. 이 테스트는 13개 도구가 모두 표시되는지, `legal_figures_registry=available`, 퇴직금 후보 값과 `legal_figures_table_md`, `result_state`, 체크리스트가 `as_of_date`와 서류 입력이 없을 때 `needs_information`(빈 입력에 `기준일`과 서류 이름 포함, `report_status=checks_incomplete_see_result_state`, `completed_count=0`), `as_of_date`와 서류를 모두 받음으로 넣었을 때 `ok`인지, 선택 도구 3개의 실제 호출 결과(합성 입력), 근로계약서의 위 기준일 표 세 경우, 주민등록번호·휴대전화·유선전화 숫자를 품은 `employee_ref`·`payee_ref`가 값 없이 `invalid`인지를 확인합니다. 그래서 Core가 없거나 버전이 다른 Python에서는 실패합니다. `AGENTLINK_LABOR_HR_E2E_NO_CORE_PYTHON`(Core 없음)과 `AGENTLINK_LABOR_HR_E2E_CORE_MISMATCH_PYTHON`(0.11.14보다 옛 Core, 예: 0.11.5)을 지정하면, 위 표대로 점검 도구는 멈추고 기본 도구는 동작하며 health가 맞는 값을 보이는지, 근로계약서가 날짜에 따라 두 정지 코드로 멈추는지도 확인합니다. 이런 Python은 도메인 패키지를 `pip install --no-deps`로 설치하고 `mcp`·`pydantic`·`jsonschema`를 따로 설치해 만듭니다. 버전 불일치용 Python에는 여기에 옛 Core(예: `ab9e2ec`의 0.11.5)를 더 설치합니다. 설정하지 않은 테스트는 건너뜁니다. CI는 Python 자식을 띄우지 않으므로 이 E2E는 로컬에서 실행합니다.

## 응답·오류

성공하면 도메인의 `structuredContent`와 text를 그대로 반환합니다. 프로세스·프로토콜 실패는 `labor-hr-bridge-error.v1` 오류(`LABOR_HR_DOMAIN_UNAVAILABLE`·`TIMEOUT`·`TOOL_ERROR`·`ERROR`·`TOOL_MISSING`·`SCHEMA_MISMATCH`·`TOOL_UNKNOWN`·`CONFIG_INVALID`, `isError:true`)로 반환합니다. 메시지는 고정 문구이며 경로·stderr·예외 원문은 노출하지 않습니다. 인사노무 도구는 입력 오류를 예외 대신 값 없는 결과로 돌려주므로 `domain_error_code` 허용 목록은 비어 있습니다.

호출 제한시간은 30초입니다. 크래시가 나면 도구를 비활성화합니다. 다음 호출이 저절로 다시 연결하지는 않으니 `agentlink_bridge_status {"refresh": true}`로 다시 연결합니다([소비자 연동 안내](CONSUMER_CONTRACT.md#상태와-다시-연결)). 서버를 종료하면 자식도 닫습니다. 브리지는 입력과 출력을 로그에 남기거나 저장하지 않고, 자식 stderr는 읽지 않습니다. 상위 입력 검증 오류와 도메인 도구 오류에는 입력값이 들어가지 않습니다. 도메인 도구가 예외로 끝나면 원문 대신 고정 문구의 `LABOR_HR_DOMAIN_TOOL_ERROR`만 돌려줍니다. `labor_draft_pay_statements`에 급여 값을 넣어 이를 테스트로 확인합니다. 성공 결과의 임금명세서 초안에는 입력한 금액이 들어가므로 호출한 쪽이 결과를 다룹니다.
