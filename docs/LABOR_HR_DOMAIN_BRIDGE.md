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
| `labor_review_pay_components` | `review_pay_components` | `workplace_size` (`five_or_more`·`under_five`·`unknown`), `workers` 객체 배열 1–5000, 선택 `difference_tolerance_krw` (`0`–`99999`, 기본 `"0"`) |
| `labor_prepare_severance_leave_workpaper` | `prepare_severance_leave_workpaper` | `request` 객체 |
| `labor_prepare_labor_audit_workpaper` | `prepare_labor_audit_workpaper` | `request` 객체 |
| `labor_draft_employment_contract` (선택) | `draft_employment_contract` | `request` 객체 |
| `labor_build_onboarding_offboarding_checklist` (선택) | `build_onboarding_offboarding_checklist` | `request` 객체 |
| `labor_draft_pay_statements` (선택) | `draft_pay_statements` | `payment_facts` 객체(검토를 마친 payroll-payment-facts.v2), 선택 `statements` 객체 배열(최대 5000, 기본 `[]`) |

(선택) 도구는 선택 릴레이입니다. 자식 `tools/list`에 같은 이름으로 있고, 입력 스키마가 계약과 호환되며, annotation이 위 읽기 전용 값과 정확히 같을 때만 표시합니다. 없거나 다르면 그 도구만 숨기고 나머지 9개 도구와 `labor_hr` 상태(`ready`)는 그대로입니다. 그래서 labor-hr `bf4dab5` 이전 자식에서도 기존 도구는 계속 동작합니다. 세 도구 모두 사용자가 넣은 값이나 검토를 마친 사실만 받고 급여대장 파일이나 작업 ID를 받지 않습니다.

`document`·`request`·`payment_facts`·`statements` 항목의 내부 스키마는 도메인이 검증하고, 실패하면 값 없이 코드와 경로만 담은 `status: invalid` 결과를 돌려줍니다. 브리지는 최상위 필드와 공용 인수 검사(짝 없는 surrogate, 깊이 20, 262,144바이트, own `__proto__`)만 합니다.

계약은 [`tests/labor-hr/fixtures/domain-tools.bf4dab5.json`](../tests/labor-hr/fixtures/domain-tools.bf4dab5.json)에 기록한 labor-hr main `bf4dab5`의 실제 `tools/list`(`--no-ledger-input`)와 호환되는지 테스트합니다. 기존 9개 도구와 `build_payroll_facts`의 스키마·annotation은 이전 기록(`2fabb03`)과 같습니다. labor-hr main `70b80f1`(Core 0.9.0)의 `tools/list`도 이 기록과 바이트 단위로 같습니다. 도메인 도구 목록이 바뀌면 이 기록, 도구 정의, 테스트를 함께 갱신하세요. `health` 결과에는 `legal_figures_registry` 키가 있고, 브리지는 이 값을 그대로 전달합니다.

## 설치와 설정

실행 Python(`AGENTLINK_LABOR_HR_MCP_COMMAND`)은 Python 3.12입니다. labor-hr main `70b80f1`부터 업무 등록부와 vendor 데이터가 패키지 데이터에 들어 있으므로, 도메인 패키지를 일반(non-editable) 설치해 그대로 실행합니다. 도메인 패키지는 다음에 의존합니다.

- `mcp>=1.30,<2`, `pydantic>=2.7`, `jsonschema>=4.23`
- Core `agentlink-processing==0.9.0`. [agentlink-platform-core](https://github.com/capitalparser/agentlink-platform-core) `0357e38`의 `packages/agentlink-processing`에서 설치합니다. 같은 이름의 다른 패키지는 쓰지 않습니다. Core는 패키지 색인에 없으므로 도메인 패키지보다 먼저 설치합니다.

```sh
python3.12 -m venv /path/to/labor-venv
git -C /path/to/agentlink-platform-core archive 0357e38 packages/agentlink-processing | tar -xf - -C /path/to/core-src
git -C /path/to/agentlink-domain-labor-hr archive 70b80f1 services/labor-hr-mcp | tar -xf - -C /path/to/labor-src
/path/to/labor-venv/bin/python -m pip install /path/to/core-src/packages/agentlink-processing
/path/to/labor-venv/bin/python -m pip install /path/to/labor-src/services/labor-hr-mcp
```

이렇게 설치하면 `AGENTLINK_LABOR_HR_MCP_PYTHONPATH`는 설정하지 않습니다. 소스 체크아웃에서 실행하려면 대신 `AGENTLINK_LABOR_HR_MCP_PYTHONPATH`로 `services/labor-hr-mcp/src`를 지정하고, 같은 의존 패키지와 Core를 Python에 설치합니다. Core를 설치하지 않고 PYTHONPATH에 Core의 `packages/agentlink-processing/src`를 경로 구분자(`:`)로 이어 붙여도 됩니다. 이때 Core 의존성 `referencing>=0.37.0`은 Python에 있어야 합니다(`jsonschema`가 함께 설치함).

Core는 법정 숫자를 처음 조회할 때 import됩니다. Core가 없거나 버전이 0.9.0이 아니어도 자식은 뜨고 브리지 상태도 `ready`입니다. 다만 법정 숫자를 쓰는 도구(예: `labor_prepare_severance_leave_workpaper`)는 값 없이 `status: invalid`, `error_code: LEGAL_FIGURE_REGISTRY_UNAVAILABLE`로 멈추고, `legal_figure_stop.stop_reason`에 이유를 적습니다. `labor_health`의 `legal_figures_registry` 값은 다음과 같습니다.

| 값 | 뜻 | 조치 |
|---|---|---|
| `available` | Core 0.9.0이 연결됨 | 없음 |
| `unavailable_core_package_missing` | Core가 설치되지 않음 | Core 설치나 PYTHONPATH 확인 |
| `unavailable_core_version_mismatch` | 설치된 Core가 0.9.0이 아님 | Core를 `0357e38`의 0.9.0으로 교체 |

Core 0.9.0에서 법정 숫자를 쓰는 결과에는 사용한 숫자를 정리한 `legal_figures_table_md`가 추가됩니다. 브리지는 이 결과를 그대로 전달합니다.

브리지는 패키지를 설치하거나 데이터를 내려받지 않습니다.

| 환경 변수 | 설명 | 기본값 |
|---|---|---|
| `AGENTLINK_LABOR_HR_MCP_COMMAND` | Python 실행 파일 또는 stdio 명령 | `python3` |
| `AGENTLINK_LABOR_HR_MCP_ARGS` | 인자 JSON 문자열 배열 (형식 오류 시 `invalid` 상태). `--no-ledger-input`은 항상 붙음 | `["-m","agentlink_labor_hr.server","--no-ledger-input"]` |
| `AGENTLINK_LABOR_HR_MCP_PYTHONPATH` | 자식 PYTHONPATH override | 부모의 PYTHONPATH |

```sh
AGENTLINK_LABOR_HR_MCP_COMMAND=/path/to/venv/bin/python node dist/index.js
```

실제 서버 E2E는 `AGENTLINK_LABOR_HR_E2E_PYTHON`(도메인 패키지와 Core 0.9.0을 설치한 Python)을 설정하면 `node --test tests/labor-hr/e2e.test.mjs`로 실행됩니다. 소스 체크아웃으로 실행할 때만 `AGENTLINK_LABOR_HR_E2E_PYTHONPATH`(labor-hr `src`, 필요하면 Core `src`를 이어 붙임)를 함께 설정합니다. 이 테스트는 12개 도구가 모두 표시되는지, `legal_figures_registry=available`, 퇴직금 후보 값과 `legal_figures_table_md`, 선택 도구 3개의 실제 호출 결과(합성 입력)를 확인합니다. 그래서 Core가 없거나 버전이 다른 Python에서는 실패합니다. `AGENTLINK_LABOR_HR_E2E_NO_CORE_PYTHON`(Core 없음)과 `AGENTLINK_LABOR_HR_E2E_CORE_MISMATCH_PYTHON`(0.9.0이 아닌 Core)을 지정하면, 각각 법정 숫자 도구만 `LEGAL_FIGURE_REGISTRY_UNAVAILABLE`로 멈추고 health가 맞는 값을 보이는지도 확인합니다. 이런 Python은 Core 없이 도메인 패키지를 `pip install --no-deps`로 설치하고 `mcp`·`pydantic`·`jsonschema`를 따로 설치해 만듭니다. 설정하지 않은 테스트는 건너뜁니다. CI는 Python 자식을 띄우지 않으므로 이 E2E는 로컬에서 실행합니다.

## 응답·오류

성공하면 도메인의 `structuredContent`와 text를 그대로 반환합니다. 프로세스·프로토콜 실패는 `labor-hr-bridge-error.v1` 오류(`LABOR_HR_DOMAIN_UNAVAILABLE`·`TIMEOUT`·`TOOL_ERROR`·`ERROR`·`TOOL_MISSING`·`SCHEMA_MISMATCH`·`TOOL_UNKNOWN`·`CONFIG_INVALID`, `isError:true`)로 반환합니다. 메시지는 고정 문구이며 경로·stderr·예외 원문은 노출하지 않습니다. 인사노무 도구는 입력 오류를 예외 대신 값 없는 결과로 돌려주므로 `domain_error_code` 허용 목록은 비어 있습니다.

호출 제한시간은 30초입니다. 크래시가 나면 도구를 비활성화하고 다음 호출이나 `agentlink_bridge_status {"refresh": true}`로 다시 연결합니다. 서버를 종료하면 자식도 닫습니다. 브리지는 입력과 출력을 로그에 남기거나 저장하지 않고, 자식 stderr는 읽지 않습니다. 상위 입력 검증 오류와 도메인 도구 오류에는 입력값이 들어가지 않습니다. 도메인 도구가 예외로 끝나면 원문 대신 고정 문구의 `LABOR_HR_DOMAIN_TOOL_ERROR`만 돌려줍니다. `labor_draft_pay_statements`에 급여 값을 넣어 이를 테스트로 확인합니다. 성공 결과의 임금명세서 초안에는 입력한 금액이 들어가므로 호출한 쪽이 결과를 다룹니다.
