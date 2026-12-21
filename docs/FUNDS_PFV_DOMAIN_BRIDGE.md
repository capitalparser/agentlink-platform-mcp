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
| `pfv_search_sources` | `search_sources` | `query` 1–200자, `limit` 1–50 (기본 10) |
| `pfv_get_source_evidence` | `get_source_evidence` | `item_id` 1–200자 |
| `funds_status` | `status` | 없음 |
| `funds_get_workflow_guide` | `get_workflow_guide` | 선택 nullable `workflow_id` |
| `funds_review_fund_consolidation_inputs` | `review_fund_consolidation_inputs` | `request` 객체 (`fund-consolidation-input.v1`) |
| `funds_reconcile_fund_valuation` | `reconcile_fund_valuation` | `request` 객체 (`fund-valuation-input.v1`) |
| `funds_list_impairment_indicators` | `list_impairment_indicators` | `request` 객체 (`fund-impairment-input.v1`) |
| `funds_list_audit_points` | `list_audit_points` | 선택 nullable `topics` (문자열 최대 20개) |
| `funds_search_sources` | `search_sources` | `query` 1–200자, `limit` 1–50 (기본 10) |
| `funds_get_source_evidence` | `get_source_evidence` | `item_id` 1–200자 |

### 업무 안내(`get_workflow_guide`)

`funds_get_workflow_guide`와 `pfv_get_workflow_guide`는 업무 단계마다 필요한 자료와 도움이 되는 도구를 알려 줍니다. 안내에 나오는 도구 이름 `x`는 이 서버에서 `funds_x`·`pfv_x`로 부릅니다.

- 펀드: 설정(`fund.setup`), 운용 중 회계(`fund.operation_accounting`), 운용 중 일상·월간 업무(`fund.daily_operation`), 결산·감사(`fund.audit_reporting`). 일상 업무의 기준가격 대조, 운용 제한 점검, 보수·분배 대조처럼 도구가 아직 없는 단계는 `tool=null`, `tool_available=false`로 나옵니다.
- PFV: PF 구조 검토(`pf.structure_review`), PFV 설립(`pfv.establishment`), 공사 기간 매월 업무(`pf.construction_period`), PFV 운영(`pfv.operation`). 공사 기간 단계가 안내하는 `precheck_loan_drawdown`·`build_project_monitoring_pack`은 도메인에는 있지만 이 서버가 아직 연결하지 않았습니다. `tool_available`은 도메인 서버 기준이라 `true`로 나오므로, 이 두 단계는 도메인 서버를 직접 연결해 쓰세요.

`deal`·`request`·`cash_flows` 객체의 내부 스키마는 도메인이 검증합니다(Pydantic strict). 브리지는 최상위 필드만 검사합니다. 알 수 없는 최상위 필드와 범위·타입 오류는 자식을 호출하기 전에 거부합니다. 문자 수는 Python과 같은 Unicode 코드 포인트 수입니다. 모든 인수에는 다음 검사를 적용하고, 하나라도 어기면 도메인 호출 전에 고정된 invalid-arguments 오류로 거부합니다.

- 문자열과 객체 키에 짝 없는 UTF-16 surrogate가 없을 것
- 컨테이너 깊이 20 이하
- `JSON.stringify` 결과 UTF-8 262,144바이트 이하
- 객체가 enumerable own `__proto__` 키를 갖지 않을 것

계약은 [`tests/funds-pfv/fixtures/domain-tools.v0.1.0.json`](../tests/funds-pfv/fixtures/domain-tools.v0.1.0.json)에 기록한 도메인 0.1.0의 실제 `tools/list`와 호환되는지 테스트합니다. funds-pfv main `8ca414a`(Core 0.11.3)에서도 연결한 17개 도구의 입력 스키마와 annotation은 이 기록과 같습니다. PFV 쪽에는 위 두 도구가 더 있지만 연결 계약에 없으므로 표시하지 않습니다. 도메인 도구 목록이 바뀌면 이 기록, 도구 정의, 테스트를 함께 갱신하세요.

## 설치와 설정

도메인 패키지(Python 3.12, `mcp`, `pydantic`)를 접근 가능한 Python 환경에 설치합니다. 설치 대신 `*_PYTHONPATH`로 도메인의 `src`를 지정해도 됩니다. 브리지는 패키지를 자동으로 설치하거나 데이터를 내려받지 않습니다. 출처 팩은 패키지에 포함되어 있고 SHA-256으로 고정되어 있습니다.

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

메시지는 고정된 안전 문구이고, 경로·stderr·예외 원문은 노출하지 않습니다. 도메인 도구가 오류를 내면 `TOOL_ERROR`가 됩니다. 이때 도메인 오류 원문이 `Error executing tool <name>: <token>` 형식이고 `<token>`이 허용 목록에 있으면 그 token을 `domain_error_code`로 함께 돌려줍니다. 허용 목록의 예는 `pf_deal_invalid`, `fund_valuation_invalid`, `source_not_found`이고, 그 밖의 문자열은 버립니다.

호출 제한시간은 30초입니다. 크래시가 나면 해당 도메인 도구를 비활성화하고, 다음 호출이나 `agentlink_bridge_status {"refresh": true}`로 다시 연결해 검증합니다. 서버를 종료하면 두 자식도 닫습니다.

브리지는 입력을 로그에 남기거나 저장하지 않습니다. 이 연결은 로컬 전용입니다.
