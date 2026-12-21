# AgentLink Korea MCP Server

> **English summary.** An MCP server that lets Claude and other MCP clients use Korean tax, subsidy, national R&D, labor/HR and PFV/fund workpaper tools on your own computer. Domain tools appear only after their separately installed domain package passes a contract check. Results are review drafts: the server suggests candidates and leaves the decision to a person.

AgentLink Korea MCP 서버는 Claude 같은 AI 도구에 한국 세무·보조금·국가연구개발·인사노무·PFV 실무 도구를 붙여 주는 [MCP(Model Context Protocol)](https://modelcontextprotocol.io) 서버입니다. 회사 실무자, 세무·노무 담당자, 그리고 이런 도구를 AI에 연결하려는 분을 위해 만들었습니다. 내 컴퓨터에서 실행되고(로컬 stdio), 원격 호스팅은 지원하지 않습니다. 실무 도구가 내는 결과는 사람이 검토할 초안입니다.

## 목차

- [할 수 있는 일](#할-수-있는-일)
- [빠른 시작](#빠른-시작)
- [도메인별 연결 방법](#도메인별-연결-방법)
- [안전 원칙](#안전-원칙)
- [자주 묻는 질문과 문제 해결](#자주-묻는-질문과-문제-해결)
- [라이선스와 기여](#라이선스와-기여)

## 할 수 있는 일

도메인 도구는 해당 도메인 패키지를 설치하고 연결했을 때만 나타납니다. 도메인 패키지는 이 저장소에 들어 있지 않으며 따로 제공받아 설치합니다.

| 도메인 | 도구 이름 앞부분 | 대표 업무 |
|---|---|---|
| 세무 | `tax_` | 질문에 맞는 업무 흐름 후보 찾기, 현행 법령 조문·해석·서식 조회, 부가세 매입·법인세 대사·원천세 검토용 작업표 만들기, 강의료·인적용역 등 일부 지급 건의 원천징수 계산 초안 |
| 보조금 | `subsidy_` | 지출 건별 사전 점검, 매월·분기 예산·집행 대조, 정산 검토 작업표, 단계별 준비 안내와 준비 항목 대조, 점검 보고서, 보조금 출처·규칙·지침 개정 이력 조회 |
| 국가연구개발 | `rnd_` | 연구비 집행 건별 사전점검(결제 전후), 매월 참여연구원 인건비 점검(참여율 합계·동시 수행 과제 수), 장비 구매 사전점검, 연구비 정산 검토, 연구개발 출처·규칙 검색 |
| 인사노무 | `labor_` | 급여 지급 사실 점검, 4대보험 취득·상실·보수총액 신고 준비, 임금 구성 검토, 퇴직금·연차 작업표, 노무 점검 작업표. 도메인이 지원하면 근로계약서·입퇴사 체크리스트·임금명세서 초안도 |
| PFV·펀드 | `pfv_`, `funds_` | 공사 기간 매월 대출 인출 전 점검과 대주 월간 모니터링 자료, PF 딜 자료 누락 점검, 딜 지표 계산, 상환 순서(워터폴) 정리, PFV 요건 입력 점검, 펀드 연결·공정가치·손상 징후·감사 포인트 검토 자료 |

도메인을 하나도 연결하지 않으면 연결 상태를 보여 주는 `agentlink_bridge_status` 도구 하나만 보입니다. 전체 도구 표와 표시 규칙은 [도구 목록](docs/TOOLS.md)에 있습니다.

## 빠른 시작

### 1. 설치

Node.js 18 이상이 필요합니다. 이 저장소를 내려받은 폴더에서 실행합니다.

```bash
npm ci
npm run build
```

빌드가 끝나면 `dist/index.js`가 생깁니다. 아래 설정에서는 이 파일의 전체 경로(예: `/path/to/agentlink-platform-mcp/dist/index.js`)를 씁니다.

### 2. Claude Desktop에 연결

`claude_desktop_config.json`에 아래 항목을 추가하고 Claude Desktop을 다시 시작합니다. `/path/to/...`는 내 컴퓨터의 실제 경로로 바꿉니다.

```json
{
  "mcpServers": {
    "agentlink-korea": {
      "command": "node",
      "args": ["/path/to/agentlink-platform-mcp/dist/index.js"]
    }
  }
}
```

세무 도메인 패키지를 설치했다면 `env`에 그 Python 경로를 넣습니다. 자세한 내용은 [세무 전용 설정 안내](docs/TAX_ONLY_SETUP.md)를 보세요.

```json
{
  "mcpServers": {
    "agentlink-korea": {
      "command": "node",
      "args": ["/path/to/agentlink-platform-mcp/dist/index.js"],
      "env": {
        "AGENTLINK_TAX_MCP_COMMAND": "/path/to/tax-venv/bin/python",
        "AGENTLINK_TAX_MCP_ARGS": "[\"-I\",\"-B\",\"-m\",\"agentlink_tax.server\"]"
      }
    }
  }
}
```

### 3. Claude Code에 연결

```bash
claude mcp add agentlink-korea -- node /path/to/agentlink-platform-mcp/dist/index.js
```

환경 변수는 `-e`로 넘깁니다.

```bash
claude mcp add agentlink-korea \
  -e AGENTLINK_TAX_MCP_COMMAND=/path/to/tax-venv/bin/python \
  -- node /path/to/agentlink-platform-mcp/dist/index.js
```

### 4. 첫 질문

먼저 연결 상태를 확인합니다.

> agentlink_bridge_status로 지금 어떤 도메인이 연결됐는지 알려줘.

도메인별 상태가 `ready`, `unavailable`, `not_configured` 중 하나로 나옵니다. 연결된 도메인이 있으면 이런 식으로 물어볼 수 있습니다.

> 외부 강사에게 강의료를 한 번 지급했어. 원천징수 검토에 어떤 사실이 필요한지 정리해줘. (세무)

> 국가연구개발 과제 연구비 정산 때 확인할 규칙을 찾아줘. (국가연구개발)

> 합성 자료로 이번 달 참여연구원 R-001, R-002의 인건비 점검표를 만들어줘. (국가연구개발)

> 보조사업 집행 단계에서 준비할 자료를 알려 주고, 합성 자료로 이번 지출 한 건을 사전 점검해줘. (보조금)

> 합성 급여 자료로 4대보험 취득 신고 준비 자료를 만들어줘. (인사노무)

도메인 없이 동작만 확인하려면 `AGENTLINK_DEMO_TOOLS=1`을 설정합니다. 고정 데모 데이터를 돌려주는 도구 9개가 추가로 보입니다. 실제 기관 자료가 아니므로 실무에는 쓰지 마세요.

## 도메인별 연결 방법

각 도메인은 선택 사항입니다. 해당 환경 변수를 하나도 설정하지 않으면 그 도메인은 꺼진 상태(`not_configured`)로 시작하고, 다른 도메인에는 영향이 없습니다. 세무 도메인만 기본으로 연결을 시도합니다.

| 도메인 | 켜는 환경 변수 | 자세한 문서 |
|---|---|---|
| 세무 | `AGENTLINK_TAX_MCP_COMMAND`, `AGENTLINK_TAX_MCP_ARGS` | [세무 전용 설정 안내](docs/TAX_ONLY_SETUP.md), [세무 도메인 브리지](docs/TAX_DOMAIN_BRIDGE.md) |
| 보조금 | `AGENTLINK_SUBSIDY_MCP_*` | [보조금 도메인 브리지](docs/SUBSIDY_DOMAIN_BRIDGE.md) |
| 국가연구개발 | `AGENTLINK_RND_MCP_*` | [국가연구개발 도메인 브리지](docs/RND_DOMAIN_BRIDGE.md) |
| 인사노무 | `AGENTLINK_LABOR_HR_MCP_*` | [인사노무 도메인 브리지](docs/LABOR_HR_DOMAIN_BRIDGE.md) |
| PFV·펀드 | `AGENTLINK_PFV_MCP_*`, `AGENTLINK_FUNDS_MCP_*` | [PFV·펀드 도메인 브리지](docs/FUNDS_PFV_DOMAIN_BRIDGE.md) |

공통 흐름은 같습니다.

1. 도메인 패키지를 Python 가상환경에 설치합니다(세무·인사노무·PFV·펀드는 Python 3.12).
2. `..._MCP_COMMAND`에 그 가상환경의 Python 경로를 넣습니다.
3. 서버를 다시 시작하고 `agentlink_bridge_status`로 `ready`인지 확인합니다.

서버는 시작할 때 도메인이 내놓는 도구 목록을 읽고, 미리 정한 계약(입력 형식과 읽기 전용 표시)과 맞는 도구만 보여 줍니다. 맞지 않으면 그 도메인 도구를 숨기고 상태에 오류 코드를 남깁니다.

## 안전 원칙

- **판단하지 않고 후보만 냅니다.** 결과는 사람이 검토할 초안입니다. 세무 적용 여부, PFV 해당 여부, 딜 적정성 같은 결론을 내지 않습니다. 인사노무·PFV·펀드 결과와 일부 세무 결과에는 `decision_use_allowed=false`가 붙습니다. 신고서를 제출하거나 홈택스를 조작하지 않습니다.
- **법정 숫자는 사람이 확인합니다.** 인사노무 결과의 법정 숫자는 사람이 확인하기 전까지 `legal_figures_status=pending_human_check`로 표시됩니다. 세무 기한도 후보로만 나옵니다.
- **개인정보와 급여 값을 남기지 않습니다.** 연결 서버는 도구 입력을 로그에 남기거나 저장하지 않습니다(인사노무는 출력도 남기지 않습니다). 인사노무 도메인은 급여대장 원본을 읽는 도구를 연결하지 않으며, 입력에는 성명·주민등록번호 대신 가명 `payee_ref`만 넣습니다. 국가연구개발 인건비 점검(`rnd_review_researcher_payroll`)과 연구비 집행 점검도 가명 ID(`researcher_ref`, `counterparty_ref`)와 숫자만 받습니다. 도메인은 주민등록번호·계좌·전화번호처럼 번호 모양인 값과 `name` 같은 이름 필드를 값을 되풀이하지 않고 거부합니다. 이 서버는 고정된 오류 문구와 거부 종류(`domain_error_code`)만 돌려줍니다. 다만 ID 자리에 넣은 로마자 이름(예: `HONG-GILDONG`)은 번호 모양이 아니어서 걸러지지 않고 결과에 그대로 나옵니다. ID에는 `R-001`처럼 기관 안에서만 뜻이 통하는 코드를 쓰고, ID와 실제 사람의 대조는 기관 안에서 하며 대화에 옮기지 마세요. 다만 임금명세서 초안처럼 결과 자체에 입력 금액이 들어가는 경우가 있으므로, 결과를 어디에 남길지는 쓰는 쪽이 정합니다.
- **합성 데이터로 시험합니다.** README 예시와 이 저장소에 넣는 시험 자료는 합성 데이터만 씁니다. 처음 써 볼 때도 실제 고객·직원 자료 대신 합성 값을 쓰세요.
- **오류 메시지에 내부 정보를 싣지 않습니다.** 도메인이 실패하면 경로나 오류 원문 대신 고정된 오류 코드만 돌려줍니다.

보조금 도메인 브리지는 이제 `agentlink-domain-subsidy`에 연결합니다. 예전 보조금 도구 7개(`subsidy_answer_practitioner_question` 등)는 없어졌습니다. 바뀐 내용은 [보조금 도메인 브리지](docs/SUBSIDY_DOMAIN_BRIDGE.md)를 보세요.

## 자주 묻는 질문과 문제 해결

**`agentlink_bridge_status`에서 `tax`가 `unavailable`(`TAX_DOMAIN_UNAVAILABLE`)로 나옵니다.**
세무 도메인 패키지를 찾지 못했다는 뜻입니다. 도메인을 설치하지 않았다면 정상이며 다른 기능에는 영향이 없습니다. 설치했다면 `AGENTLINK_TAX_MCP_COMMAND`가 패키지를 설치한 가상환경의 Python을 가리키는지 확인하고 서버를 다시 시작하세요. 경로를 고친 뒤 잠깐의 시작 문제였다면 `agentlink_bridge_status`를 `{"refresh": true}`로 호출해 다시 연결할 수 있습니다. `agentlink-tax-doctor`(저장소에서 빌드했다면 `node dist/tax-doctor.js`)로 연결과 필수 도구를 한 번에 점검할 수도 있습니다. 이 점검은 외부 제공처를 호출하지 않습니다.

**`labor_health`에서 `legal_figures_registry`가 `unavailable_...`로 나옵니다.**
인사노무 도메인이 쓰는 공용 처리 패키지(Core `agentlink-processing` 0.11.3)가 설치되지 않았거나 버전이 다릅니다. 이때 점검 도구는 값 없이 `status: stopped`로 멈추고, 상태 확인·업무 안내 같은 기본 도구는 그대로 동작합니다. 버전이 다르면(`CORE_VERSION_MISMATCH`) Core를 0.11.3으로 바꾸면 됩니다. 설치 방법은 [인사노무 도메인 브리지](docs/LABOR_HR_DOMAIN_BRIDGE.md)의 표를 보세요.

**결과에 `ok`가 아닌 상태(`needs_information`, `stopped`, `invalid`, `not_found` 등)가 나옵니다.**
오류가 아니라, 받은 자료로는 점검을 끝내지 못했다는 정직한 표시입니다. 이 서버는 도메인 결과를 바꾸지 않고 그대로 전달합니다.

- `needs_information`: 자료가 더 필요합니다. `result_state.missing_inputs`와 `missing_input_questions_ko`에 무엇을 넣으면 되는지 나옵니다. `checked_count`는 시도한 점검 수, `completed_count`는 끝까지 한 점검 수입니다.
- `stopped`: 점검 하나 이상이 도중에 멈췄습니다. 대개 그 날짜에 쓸 법정 숫자(상한, 요율 등)가 등록되어 있지 않거나, 필요한 공용 패키지(Core)가 없거나 버전이 다를 때입니다. 멈춘 점검은 값을 내지 않으므로 "문제 없음"이 아닙니다. `result_state.stops`에 어떤 점검이 왜 멈췄고 누구에게 무엇을 확인하면 되는지 나옵니다. 질문에 답해도 풀리지 않는 정지(규정 적용 기간 밖 등)는 원문과 경과 규정을 사람이 확인해야 합니다.
- `invalid`: 입력 형식이 도메인이 정한 형식과 맞지 않아 점검을 시작하지 못했습니다. 예를 들어 `schema_version`이 틀렸거나, 날짜·금액 형식이 다르거나, ID 자리에 이름·주민등록번호 같은 개인정보를 넣은 경우입니다. 입력을 고쳐 다시 실행하세요. 도구 호출이 아예 거부되면 결과 대신 `..._DOMAIN_TOOL_ERROR` 오류가 나오는데, 이것도 같은 뜻입니다. 오류에는 넣은 값을 되풀이하지 않습니다.
- 점검 결과가 0건이거나 결과 칸이 비어 있어도 "문제 없음"이 아닙니다. 예를 들어 국가연구개발 인건비 점검에 연구원을 넣지 않으면 `needs_information`(연구원 입력 없음)이고, PFV 대출 인출 전 점검에서 약정 한도나 공정률을 넣지 않은 점검은 `not_supplied`로 남습니다.
- `report_status`가 `checks_incomplete_see_result_state`(인사노무)나 `no_expenses_in_supplied_data`(국가 R&D 정산 검토)이면 검토할 점을 요약할 단계가 아니라는 뜻입니다. 먼저 `result_state`를 보세요.
- 세무 검색 결과의 `not_found`는 찾은 결과가 0건이라는 뜻이고, 그런 자료가 없다고 확인한 것은 아닙니다(`absence_confirmed=false`). 검색어를 바꿔 다시 찾아보세요.

**도메인을 설정했는데 도구가 안 보입니다.**
`agentlink_bridge_status`의 상태와 오류 코드를 보세요. 여기서 도메인 상태가 `invalid`이면 위의 결과 상태와는 다른 뜻으로, 연결한 도메인을 이 서버가 받아들이지 못했다는 표시입니다. `..._TOOL_MISSING`이나 `..._SCHEMA_MISMATCH`는 설치한 도메인 버전이 이 서버가 기대하는 도구 목록과 다르다는 뜻입니다. 인사노무·PFV·펀드에서 `..._CONFIG_INVALID`는 `..._MCP_ARGS`가 JSON 문자열 배열 형식이 아닐 때 나옵니다.

**법령 조회용 자격증명이 없으면 못 쓰나요?**
세무 도메인은 자격증명이 없어도 오프라인 준비 작업을 계속합니다. 현행 법령 본문 조회만 멈춥니다.

**상태 결과에 내 경로나 자격증명이 나오나요?**
나오지 않습니다. `agentlink_bridge_status`는 연결 여부, 상태, 검증된 도구 이름만 돌려줍니다.

## 라이선스와 기여

- 라이선스: Apache-2.0 (`package.json` 기준)
- 개발과 시험:

```bash
npm ci
npm run build
npm test
npm run dev   # 파일이 바뀔 때마다 다시 빌드
```

실제 도메인과 붙여 보는 시험은 각 도메인 문서와 [세무 도메인 브리지](docs/TAX_DOMAIN_BRIDGE.md)의 검사 절차를 따릅니다. 이슈와 풀 리퀘스트를 환영합니다. 시험 자료에는 합성 데이터만 넣어 주세요.
