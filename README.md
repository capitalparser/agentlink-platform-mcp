# AgentLink Korea MCP Server

> **English summary.** An MCP server that lets Claude and other MCP clients look up and explain Korean tax, subsidy, national R&D, labor/HR, PFV/fund, external audit and disclosure rules with their sources, on your own computer. It says which rule applies under which conditions, what has not been checked yet, and what to ask next. Some tools also make review drafts, but finishing the work is not this server's job: it suggests candidates and leaves the decision to a person. Domain tools appear only after their separately installed domain package passes a contract check.

AgentLink Korea MCP 서버는 Claude 같은 AI 도구가 한국 세무·보조금·국가연구개발·인사노무·PFV·회계감사·공시 실무의 법령과 규칙을 **근거와 함께 안내하고 설명하도록** 돕는 [MCP(Model Context Protocol)](https://modelcontextprotocol.io) 서버입니다. 규정을 찾아봐야 하는 회사 실무자와 세무·노무 담당자, 그리고 이런 도구를 AI에 연결하려는 분을 위해 만들었습니다. 내 컴퓨터에서 실행되고(로컬 stdio), 원격 호스팅은 지원하지 않습니다.

| | 내용 |
|---|---|
| 이 서버가 하는 일 | 질문에 맞는 규정 찾기, 적용 조건과 예외 설명, 근거 조문과 시행일 표시, 아직 확인하지 못한 부분 알리기, 더 확인할 사실 묻기 |
| 덤으로 되는 일 | 일부 업무의 검토용 작업표와 계산 초안. 사람이 검토하기 전의 초안입니다 |
| 하지 않는 일 | 자료를 받아 업무를 끝까지 처리하기, 최종 판단, 신고와 제출, 결과 저장 |

분야마다 준비된 정도가 다릅니다. 지금 어디까지 되고 무엇을 먼저 채울지는 [방향과 작업 순서](docs/ROADMAP.md)에 적었습니다.

## 목차

- [할 수 있는 일](#할-수-있는-일) · [방향과 작업 순서](docs/ROADMAP.md)
- [빠른 시작](#빠른-시작)
- [도메인별 연결 방법](#도메인별-연결-방법)
- [안전 원칙](#안전-원칙)
- [입력 규칙: 사람·거래처 ID](#입력-규칙-사람거래처-id)
- [자주 묻는 질문과 문제 해결](#자주-묻는-질문과-문제-해결)
- [라이선스와 기여](#라이선스와-기여)

## 할 수 있는 일

도메인 도구는 해당 도메인 패키지를 설치하고 연결했을 때만 나타납니다. 도메인 패키지는 이 저장소에 들어 있지 않으며 따로 제공받아 설치합니다.

| 도메인 | 도구 이름 앞부분 | 대표 업무 |
|---|---|---|
| 세무 | `tax_` | 질문에 맞는 업무 흐름 후보 찾기, 국세·지방세·국제조세 규칙 찾기, 현행 법령 조문·해석·서식 조회, 법인세 조세심판의 비슷한 사례와 결과 건수, 부가세 매입·법인세 대사·원천세 검토용 작업표 만들기, 강의료·인적용역 등 일부 지급 건의 원천징수 계산 초안, 접대비·감가상각·기부금 등 법인세 세무조정 계산과 대손금 요건 확인 초안 |
| 보조금 | `subsidy_` | 지출 건별 사전 점검, 매월·분기 예산·집행 대조, 정산 검토 작업표, 단계별 준비 안내와 준비 항목 대조, 점검 보고서, 보조금 출처·규칙·지침 개정 이력 조회 |
| 국가연구개발 | `rnd_` | 업무 안내(무엇을 모으고 어떤 도구를 쓸지), 연구비 집행 건별 사전점검(결제 전후), 매월 참여연구원 인건비 점검(참여율 합계·동시 수행 과제 수), 장비 구매 사전점검, 연구비 정산 검토, 연구개발 출처·규칙 검색 |
| 인사노무 | `labor_` | 주제어로 규칙 찾기, 급여 지급 사실 점검, 4대보험 취득·상실·보수총액 신고 준비, 임금 구성 검토, 퇴직금·연차 작업표, 노무 점검 작업표. 도메인이 지원하면 근로계약서·입퇴사 체크리스트·임금명세서 초안도 |
| PFV·펀드 | `pfv_`, `funds_` | 공사 기간 매월 대출 인출 전 점검과 대주 월간 모니터링 자료, PF 딜 자료 누락 점검, 딜 지표 계산, 상환 순서(워터폴) 정리, PFV 요건 입력 점검, 펀드 연결·공정가치·손상 징후·감사 포인트 검토 자료, 펀드 평가·기준가격·보고서·회계감사 규칙과 지킬 규정 찾기 |
| 회계·감사 | `accounting_` | 외부감사 대상과 감사인 선임·지정 규칙 찾기, 내부회계관리제도와 감사인 독립성 규칙 찾기와 요건 점검 초안, 따라야 할 회계·감사 기준서와 규정 찾기 |
| 공시 | `disclosure_` | 정기보고서·주요사항보고서·대량보유 보고 규칙 찾기, 거래소 조치 공시 이력 모으기, 조회공시 답변 기한과 거래소 공시 일정 초안 |
| 법령 | `law_` | 조문 하나와 이어진 시행령·예외·벌칙·서식 찾기, 앞으로 시행될 개정에서 그 조문이 바뀌는지 보기 |
| 딜·기업법 | `deal_` | 합병·분할·영업양수도·상장사 합병 가액·회생·기업결합 신고 규칙 찾기, 딜 요건을 충족·미충족·모름으로 점검한 초안, 재무·세무·노무·법무 실사 점검표 초안 |
| 비영리·공공 감사 | `nonprofit_` | 아파트·집합건물·정비사업·공익법인·학교·공공기관의 회계감사와 보조금 정산 검증 규칙 찾기, 감사 대상 점검과 건설업 실질자본 계산 초안 |
| 외국환 | `finance_` | 해외송금 증빙, 외화차입, 대여, 상계, 해외직접투자 등 외국환거래 신고와 보고 규칙 찾기 |
| 거래 규제 | `trade_` | 하도급법, 약관법, 전자상거래법 규칙 찾기 |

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

> 합성 자료로 이번 달 참여연구원 R-001, R-002의 인건비 점검표를 만들어줘. (국가연구개발, `AGENTLINK_TOOLSET=all` 필요)

> 보조사업 집행 단계에서 준비할 자료를 알려 주고, 합성 자료로 이번 지출 한 건을 사전 점검해줘. (보조금, 사전 점검은 `AGENTLINK_TOOLSET=all` 필요)

> 합성 급여 자료로 4대보험 취득 신고 준비 자료를 만들어줘. (인사노무, `AGENTLINK_TOOLSET=all` 필요)

도메인 없이 동작만 확인하려면 `AGENTLINK_DEMO_TOOLS=1`을 설정합니다. 고정 데모 데이터를 돌려주는 도구 9개가 추가로 보입니다. 실제 기관 자료가 아니므로 실무에는 쓰지 마세요.

## 기본은 안내 도구만, 초안 도구는 따로 켜기

도구는 두 가지로 나뉩니다.

- **안내**: 규정을 찾고 설명하는 도구, 업무 순서를 알려 주는 도구, 연결 상태를 보는 도구
- **초안**: 사용자의 자료를 받아 작업표, 계산, 점검 결과 같은 결과물을 만드는 도구

**아무것도 설정하지 않으면 안내 도구만 보입니다.** 초안 도구까지 쓰려면 `AGENTLINK_TOOLSET=all`로 시작합니다.

```bash
claude mcp add agentlink-korea \
  -e AGENTLINK_TOOLSET=all \
  -- node /path/to/agentlink-platform-mcp/dist/index.js
```

| 값 | 보이는 도구 | 모든 분야를 연결했을 때 |
|---|---|---|
| 없음 또는 `guide` | 안내 도구만(기본값) | 83개, 71,831바이트 |
| `all` | 초안 도구까지 모두 | 126개, 159,408바이트 |
| 그 밖의 값 | 설정 오류로 보고 안내 도구만. `agentlink_bridge_status`가 값을 고치라고 알려 줍니다 | |

> **예전 판에서 올라온다면**: 예전에는 모든 도구가 처음부터 보였습니다. 이번 판부터는 기본 목록이 줄어듭니다. `tax_plan_work`, `rnd_precheck_rnd_expense` 같은 작업표·계산·점검 도구를 쓰고 있었다면 `AGENTLINK_TOOLSET=all`을 주세요. 그러면 예전 도구가 모두 보입니다.

가려진 도구는 목록에 없고, 이름으로 불러도 없는 도구와 똑같이 답합니다. 지금 몇 개가 가려졌고 어떻게 켜는지는 `agentlink_bridge_status`의 `toolset`에 나옵니다. 값은 서버를 시작할 때 한 번만 읽습니다. 어느 도구가 어느 쪽인지는 [도구 목록](docs/TOOLS.md#안내와-초안-묶음)에 있습니다.

## 도메인별 연결 방법

각 도메인은 선택 사항입니다. 해당 환경 변수를 하나도 설정하지 않으면 그 도메인은 꺼진 상태(`not_configured`)로 시작하고, 다른 도메인에는 영향이 없습니다. 세무 도메인만 기본으로 연결을 시도합니다.

| 도메인 | 켜는 환경 변수 | 자세한 문서 |
|---|---|---|
| 세무 | `AGENTLINK_TAX_MCP_COMMAND`, `AGENTLINK_TAX_MCP_ARGS` | [세무 전용 설정 안내](docs/TAX_ONLY_SETUP.md), [세무 도메인 브리지](docs/TAX_DOMAIN_BRIDGE.md) |
| 보조금 | `AGENTLINK_SUBSIDY_MCP_*` | [보조금 도메인 브리지](docs/SUBSIDY_DOMAIN_BRIDGE.md) |
| 국가연구개발 | `AGENTLINK_RND_MCP_*` | [국가연구개발 도메인 브리지](docs/RND_DOMAIN_BRIDGE.md) |
| 인사노무 | `AGENTLINK_LABOR_HR_MCP_*` | [인사노무 도메인 브리지](docs/LABOR_HR_DOMAIN_BRIDGE.md) |
| PFV·펀드 | `AGENTLINK_PFV_MCP_*`, `AGENTLINK_FUNDS_MCP_*` | [PFV·펀드 도메인 브리지](docs/FUNDS_PFV_DOMAIN_BRIDGE.md) |
| 회계·감사 | `AGENTLINK_ACCOUNTING_MCP_*` | [회계·감사, 공시, 법령 도메인 브리지](docs/ACCOUNTING_DISCLOSURE_LAW_BRIDGE.md) |
| 공시 | `AGENTLINK_DISCLOSURE_MCP_*` | 위와 같음 |
| 법령 | `AGENTLINK_LAW_MCP_*` | 위와 같음 |
| 딜·기업법 | `AGENTLINK_DEAL_MCP_*` | [딜·기업법, 비영리·공공 감사 도메인 브리지](docs/DEAL_NONPROFIT_BRIDGE.md) |
| 비영리·공공 감사 | `AGENTLINK_NONPROFIT_MCP_*` | 위와 같음 |
| 외국환 | `AGENTLINK_FINANCE_MCP_*` | [외국환, 거래 규제 도메인 브리지](docs/FINANCE_TRADE_BRIDGE.md) |
| 거래 규제 | `AGENTLINK_TRADE_MCP_*` | 위와 같음 |

이 서버로 실제 도메인을 연결해 시험한 기준은 다음과 같습니다(2026-12-31, Linux. macOS에서는 세무만 앞 버전 `33cc7d5`인 묶음까지 확인했습니다). 도메인은 모두 공용 처리 패키지 Core `agentlink-processing`([agentlink-platform-core](https://github.com/capitalparser/agentlink-platform-core))을 씁니다. 보조금과 국가연구개발은 0.11.15(커밋 `e2e6687`), 공시와 법령은 0.11.20(`d8b92be`), 비영리·공공 감사는 0.11.21(`0e36064`), 세무는 0.11.24(`8596d6f`), 외국환은 0.11.25(`981ee64`), 회계·감사와 딜·기업법, 거래 규제는 0.11.26(`0dad761`), 나머지는 0.11.14(`fe40eee`)이고, 도메인마다 가상환경이 따로라서 함께 써도 됩니다. Core는 패키지 색인에 없으므로 도메인 패키지보다 먼저 설치합니다(각 도메인 문서 참고).

| 도메인 | 검증한 도메인 커밋 | Core |
|---|---|---|
| 세무 | `agentlink-domain-tax` `af7721c` | 0.11.24 |
| 보조금 | `agentlink-domain-subsidy` `2ac8a14` | 0.11.15 |
| 국가연구개발 | `agentlink-domain-rnd` `0fa4dbf` | 0.11.15 |
| 인사노무 | `agentlink-domain-labor-hr` `a64d60d` | 0.11.14 |
| PFV·펀드 | `agentlink-domain-funds-pfv` `7289abf` | 0.11.14 |
| 회계·감사 | `agentlink-domain-accounting-finance` `bb38e69` | 0.11.26 |
| 공시 | `agentlink-domain-disclosure` `9a331bb` | 0.11.20 |
| 법령 | `agentlink-domain-regulation` `41bc386` | 0.11.20 |
| 딜·기업법 | `agentlink-domain-deal-corporate` `96e93f7` | 0.11.26 |
| 비영리·공공 감사 | `agentlink-domain-nonprofit-public-audit` `40e00ce` | 0.11.21 |
| 외국환 | `agentlink-domain-accounting-finance` `290fc2b` | 0.11.25 |
| 거래 규제 | `agentlink-domain-regulation` `5e48065` | 0.11.26 |

0.11.8은 분야마다 따로 두던 한국어 결론 규칙을 한곳에 모은 판이고, 0.11.10은 규칙마다 닿는 [회계 주제와 업무 주제](docs/CONSUMER_CONTRACT.md#규칙이-닿는-주제)를 더한 판, 0.11.11은 [조문 사이의 관계](docs/CONSUMER_CONTRACT.md#조문-사이의-관계)를 더한 판이라 도구와 입력 형식은 그대로입니다. 0.11.12는 [부처마다 다른 규정](docs/CONSUMER_CONTRACT.md#부처마다-다른-규정)을 찾고 견주는 도구를 더한 판으로, 보조금과 국가연구개발에 도구가 3개씩 늘었습니다. 0.11.14와 0.11.15는 답마다 [어디서 온 자료인지](docs/CONSUMER_CONTRACT.md#답이-어디서-온-자료인지)를 붙인 판입니다. 0.11.6에서 사용자가 알아야 할 변화는 아래 [바뀐 입력 형식 (Core 0.11.6)](#바뀐-입력-형식-core-0116)에 모았습니다.

공통 흐름은 같습니다.

1. 도메인 패키지를 Python 가상환경에 설치합니다(보조금과 국가연구개발을 뺀 도메인은 Python 3.12).
2. `..._MCP_COMMAND`에 그 가상환경의 Python 경로를 넣습니다.
3. 서버를 다시 시작하고 `agentlink_bridge_status`로 `ready`인지 확인합니다.

서버는 시작할 때 도메인이 내놓는 도구 목록을 읽고, 미리 정한 계약(입력 형식과 읽기 전용 표시)과 맞는 도구만 보여 줍니다. 맞지 않으면 그 도메인 도구를 숨기고 상태에 오류 코드를 남깁니다.

다른 제품에서 이 서버를 부른다면 [소비자 연동 안내](docs/CONSUMER_CONTRACT.md)를 보세요. 상태 읽는 법, `refresh`와 재시작의 차이, 운영체제별 확인 상태, 되돌리는 방법이 있습니다. 실제 도구 이름과 입력 형식은 [호환 목록](tests/fixtures/consumer-v1/compatibility.json)에, 요청·응답 예제는 [consumer-v1](tests/fixtures/consumer-v1/README.md)에 있습니다.

## 안전 원칙

- **판단하지 않고 후보만 냅니다.** 결과는 사람이 검토할 초안입니다. 세무 적용 여부, PFV 해당 여부, 딜 적정성 같은 결론을 내지 않습니다. 인사노무·PFV·펀드 결과와 일부 세무 결과에는 `decision_use_allowed=false`가 붙습니다. 신고서를 제출하거나 홈택스를 조작하지 않습니다.
- **법정 숫자는 사람이 확인합니다.** 인사노무 결과의 법정 숫자는 사람이 확인하기 전까지 `legal_figures_status=pending_human_check`로 표시됩니다. 세무 기한도 후보로만 나옵니다.
- **개인정보와 급여 값을 남기지 않습니다.** 연결 서버는 도구 입력을 로그에 남기거나 저장하지 않습니다(인사노무는 출력도 남기지 않습니다). 인사노무 도메인은 급여대장 원본을 읽는 도구를 연결하지 않으며, 입력에는 성명·주민등록번호 대신 가명 `payee_ref`만 넣습니다. 국가연구개발 인건비 점검(`rnd_review_researcher_payroll`)·연구비 집행 점검·정산 검토·장비 사전점검도 가명 ID(`researcher_ref`, `counterparty_ref`)·문서번호와 숫자만 받습니다. 도메인은 주민등록번호·계좌·전화번호처럼 번호 모양인 값과 `name` 같은 이름 필드를 값을 되풀이하지 않고 거부합니다. 이 서버는 고정된 오류 문구와 거부 종류(`domain_error_code`), 그리고 거부된 칸의 위치(`domain_error_locations`, 예: `/researchers/0/researcher_ref`)만 돌려주고 값은 돌려주지 않습니다. 위치의 경로에는 이 저장소에 이미 공개된 그 도메인의 입력 필드 이름과 3자리 이하 배열 번호만 남기고(1000 이상은 자리를 가린 `#n`), 호출한 쪽이 정한 키(예: `HONG-GILDONG`, `hong_gildong`, `홍길동`)는 `#key`로 바꿉니다. 위치가 10개를 넘으면 앞의 10개와 `domain_error_locations_truncated: true`를 주고, 번호를 나눠 실은 경로처럼 규칙에 맞지 않는 위치가 있으면 모두 버리고 코드만 남깁니다. 필드 이름과 4자리 이하 번호는 나갈 수 있으니 이름이나 번호를 키로 쓰지 마세요. 사람·거래처 ID 칸에 넣은 이름(예: `HONG-GILDONG`, `GILDONG7`)이나 회사 약칭(예: `SAMSUNG-01`)도 `NAME_SHAPED_ID`로 거부하고, 가명 참조 안에 주민등록번호·전화번호 숫자를 숨긴 값도 거부합니다([입력 규칙: 사람·거래처 ID](#입력-규칙-사람거래처-id)). 다만 모양만 보는 검사라 `KIM01`처럼 성에 번호만 붙인 값은 통과합니다. ID에는 `R-001`처럼 기관 안에서만 뜻이 통하는 코드를 쓰고, ID와 실제 사람의 대조는 기관 안에서 하며 대화에 옮기지 마세요. 다만 임금명세서 초안처럼 결과 자체에 입력 금액이 들어가는 경우가 있으므로, 결과를 어디에 남길지는 쓰는 쪽이 정합니다.
- **합성 데이터로 시험합니다.** README 예시와 이 저장소에 넣는 시험 자료는 합성 데이터만 씁니다. 처음 써 볼 때도 실제 고객·직원 자료 대신 합성 값을 쓰세요.
- **오류 메시지에 내부 정보를 싣지 않습니다.** 도메인이 실패하면 파일 경로, stderr, 예외 원문 대신 고정된 오류 코드만 돌려줍니다. 예외는 입력 안에서 거부된 칸의 위치(`domain_error_locations`)로, 필드 이름·배열 번호·`#key`(직접 정한 키를 가린 자리)와 거부 사유만 담고 넣은 값은 담지 않습니다.

## 입력 규칙: 사람·거래처 ID

사람(연구원, 직원, 급여 받는 사람)과 거래처를 가리키는 칸에는 이름이나 실제 번호 대신 **기관 안에서만 뜻이 통하는 코드**를 넣습니다. 도메인은 이 규칙을 어긴 값을 거부하고, 이 서버는 어느 칸이 문제인지만 알려 줍니다. 넣은 값은 오류에 다시 나오지 않습니다. 2026년 12월 모든 도메인이 Core 0.11.5로 올라가면서 규칙이 바뀌었고, 0.11.6에서 몇 가지가 더해졌습니다. 예전에 되던 ID가 갑자기 거부되면 여기부터 보세요.

**한눈에 보기**

| 이렇게 쓰세요(받음) | 이렇게 쓰면 거부됩니다 | 왜 |
|---|---|---|
| `R-001`, `R001`, `EMP-0001`, `V-017`, `CP-2026-0001` | `HONG-GILDONG`, `kim_cheolsu` | 로마자 이름 |
| `researcher-001`, `recipient-1`(낱말 + 번호, 0.11.5부터 받음. PFV 제외) | `GILDONG7`, `hongkd01`, `emp-kim-01`(0.11.5부터 거부) | 이름에 숫자를 붙여도 이름 |
| `V-017`, `VENDOR-001`, `CP-0001` | `SAMSUNG-01`, `HANA-BANK`, `LOTTE-01` | 한국어 이름처럼 읽히는 회사 이름·약칭도 이름으로 봄 |
| `py-e545e86321bae63b`, `ee-1a1a1a1a1a1a1a1a`(가명 참조) | `ee-1111111111111111`, `py-a01012345678bcde` | 참조 안 숫자가 주민등록번호(`111111-1111111`)·휴대전화(`010-1234-5678`)로 읽힘 |
| 무작위 uuid(숫자로 시작해도 받음) | `A`, `person-a`, `LENDER-A` | 숫자가 없는 낱말 |

위 값은 모두 설명용 합성 값입니다.

**1. 이름·회사 약칭은 ID가 아닙니다.** 국가연구개발 `researcher_ref`·`counterparty_ref`, 보조금 지출 사전 점검 `case.counterparty_ref`, PFV 거래처·딜·당사자 ID, 세무 `payee_id`·`recipient_id`는 이름으로 읽히는 값을 `NAME_SHAPED_ID`로 거부합니다. 0.11.5부터는 `GILDONG7`처럼 이름 뒤에 숫자를 붙인 값도 거부하고, 회사 이름·약칭도 로마자로 적은 한국어 음절처럼 읽히면(`SAMSUNG-01`, `HANA-BANK`, `LOTTE-01`) 거부합니다. 회사 이름을 모두 알아보는 것은 아니라서 `HYUNDAI-01`, `KAKAO-01`, `SK-01`처럼 통과하는 회사 이름도 있습니다. 통과 여부와 관계없이 회사 이름은 ID에 쓰지 마세요. 반대로 `researcher-001`, `ext-expert-3`, `LG-ELEC-01`, `recipient-1`처럼 낱말 접두어에 번호를 붙인 코드는 국가연구개발·보조금·세무에서 이제 받습니다(0.11.4에서는 거부). PFV는 자기 형식(영문 1~8자 + 번호, 예: `DEV-01`, `BANK-01`)을 그대로 써서 `KB-PF-2026-001`, `P-BANK1`은 계속 거부합니다. 거래처는 `V-017`, `CP-0001`처럼 거래처 대장 번호로 넣으세요.

**2. 가명 참조 안에 전화번호·주민등록번호 숫자가 들어가면 거부합니다.** 인사노무 `payee_ref`·`employee_ref`(`py-`/`ee-` + 16진 16자)와 세무 급여 참조(`py-` + 16진)는 형식이 맞아도 16진 안의 숫자가 주민등록번호·외국인등록번호나 휴대전화·유선전화(02, 031 등)·070 번호로 읽히면 거부합니다. 예를 들어 `ee-1111111111111111`은 `111111-1111111`로 읽혀 거부됩니다. 0.11.6부터는 날짜가 맞지 않아도 숫자 13자리가 이어지면(`ee-a9013321234567bc`) 거부합니다. 시험용 값을 만들 때는 `ee-1a1a1a1a1a1a1a1a`처럼 숫자와 글자를 섞으세요. 급여대장에서 자동으로 만든 참조는 이런 모양을 피해 만들어지므로, 같은 사람의 참조가 예전 결과와 다를 수 있습니다(약 0.3%).

**3. 모양만 보는 검사입니다.** `KIM01`, `hkd01`처럼 성이나 이니셜에 번호만 붙인 값과, 한국어 음절로 읽히지 않는 회사 이름(`HYUNDAI-01`, `KAKAO-01`, `NAVER-01`, `LG-ELEC-01`)은 통과합니다. 계좌번호처럼 정해진 모양이 없는 긴 숫자를 품은 `py-` 참조도 아직 통과합니다. 통과했다고 개인정보가 없다는 뜻은 아니니 이름과 실제 번호는 넣지 마세요.

거부되면 결과 대신 오류가 나옵니다. Core 불투명 ID 경계에서 거부된 경우(국가연구개발, 보조금, PFV 인출 점검·월간 모니터링, 펀드)에는 어느 칸이 문제인지 `domain_error_locations`(예: `{"path": "/case/counterparty_ref", "reason": "NAME_SHAPED_ID"}`)로 알려 줍니다. PFV와 펀드 도구의 위치는 `/request/case/counterparty_ref`처럼 도구의 인자 이름부터 적습니다. 인사노무의 `payee_ref`·`employee_ref` 거부는 오류가 아니라 `status: invalid` 결과로 칸 경로만 알려 줍니다. 세무는 `invalid_input`을 돌려주고, 작업 계획(`tax_plan_work`)에는 칸 위치와 거부 종류 코드(예: `NAME_SHAPED_ID`, `PAYROLL_REF_EMBEDDED_RESIDENT_REGISTRATION_NUMBER`)도 붙습니다. PFV 딜 도구는 `pf_deal_invalid` 같은 고정 코드와, funds-pfv `9c707db`부터는 위치(예: `{"path": "/deal/parties/0/party_id", "reason": "NAME_SHAPED_ID"}`)를 돌려줍니다. 펀드 도구 3개도 funds-pfv `1766df0`부터 위치를 보냅니다. 어느 경우에도 넣은 값은 돌아오지 않습니다. 위치의 경로에서 실제 입력 필드 이름이 아닌 키는 이 서버가 `#key`로 바꿉니다(예: `/case/hong_gildong` → `/case/#key`).

칸별 자세한 규칙은 각 도메인 문서를 보세요: [국가연구개발](docs/RND_DOMAIN_BRIDGE.md), [보조금](docs/SUBSIDY_DOMAIN_BRIDGE.md), [인사노무](docs/LABOR_HR_DOMAIN_BRIDGE.md), [PFV·펀드](docs/FUNDS_PFV_DOMAIN_BRIDGE.md), [세무](docs/TAX_DOMAIN_BRIDGE.md).

## 바뀐 입력 형식 (Core 0.11.6)

2026년 12월 도메인들이 Core 0.11.6으로 올라가면서 바뀐 점입니다. 세무·보조금은 도구 입출력이 그대로입니다.

**1. 국가연구개발 정산 문서번호는 영문자로 시작하고 숫자를 짧게 끊습니다.**

정산 검토(`rnd_review_settlement_finances`)와 장비 사전점검(`rnd_precheck_equipment_purchase`)도 이제 개인정보 검사를 거칩니다. 정산의 `expense_id`·`terms_id`·`evidence_id` 같은 ID는 영문자로 시작해야 하고, 이어진 숫자가 모두 합쳐 9자리 이상이면 거부됩니다(`YYYYMMDD` 날짜 한 덩어리는 예외).

| 거부 | 이렇게 바꾸면 통과 |
|---|---|
| `2026-0001` | `EXP-2026-0001` |
| `DOC-2026-03-15-0007` | `DOC-20260315-0007` |

**2. 인사노무 계산 방법 칸에는 하이픈 날짜나 쉼표 금액을 씁니다.**

근로계약서의 `calculation_method`·`other_terms`와 임금명세서의 `calculation_method` 칸에 `2026.12.22 12 1200000`처럼 점 날짜·수량·쉼표 없는 금액을 이어 쓰면 번호로 보고 `invalid`가 됩니다. `2026-12-22 12 1200000`이나 `2026.12.22 12 1,200,000`은 통과합니다.

**3. 예전에 만들어 둔 인사노무 급여 사실 문서는 드물게 다시 추출해야 합니다.**

Core 0.11.5 때 만들어 보관한 급여 사실 문서를 다시 넣으면 아주 드물게(행의 약 0.16%) `PAYROLL_FACTS_INVALID`로 거부됩니다. 같은 급여대장에서 문서를 다시 추출하면 됩니다.

**4. PFV 딜 도구 오류가 어느 칸이 틀렸는지 알려 줍니다.**

`pfv_check_pf_deal_completeness` 등 딜 도구는 오류 코드(`pf_deal_invalid`)와 함께 `domain_error_locations`(예: `/deal/cost_budget/land_krw`, `int_type`)를 돌려줍니다. 넣은 값은 돌아오지 않고, 공개된 입력 필드 이름 목록에 없는 키는 `#key`로 바뀝니다. 이것은 오류이지 점검 결과가 아닙니다. 자세한 표는 [PFV·펀드 도메인 브리지](docs/FUNDS_PFV_DOMAIN_BRIDGE.md)에 있습니다.

## 바뀐 입력 형식 (Core 0.11.4)

2026년 12월 도메인들이 Core 0.11.4로 올라가면서 바뀐 입력 규칙입니다. 사람·거래처 ID 규칙은 위 [입력 규칙: 사람·거래처 ID](#입력-규칙-사람거래처-id)가 최신입니다.

**1. PFV 상환 배분에서 트랜치 금액을 비우지 않습니다.**

`pfv_build_repayment_waterfall`에서 트랜치의 `interest_due_krw`나 `principal_due_krw`를 빼면 0원이 아니라 "빈 입력"으로 봅니다. 다른 트랜치를 다 채워도 결과는 `needs_information`입니다. 이번 달에 정말 낼 돈이 없으면 0을 적으세요. 예를 들어 이자만 내는 달은 이렇게 넣습니다.

```json
{ "tranche_id": "T-A", "repayment_rank": 1, "interest_due_krw": 150000000, "principal_due_krw": 0 }
```

**2. 근로계약서 초안에는 근로개시일이나 작성일을 넣습니다.**

`labor_draft_employment_contract`는 최저임금·근로시간 같은 법정 숫자를 근로개시일(`start_date`) 기준으로 찾습니다. 개시일이 아직 정해지지 않았으면 작성일(`drafting_date`, 예: `"drafting_date": "2026-12-21"`)을 넣으세요. 둘 다 없으면 서버가 오늘 날짜로 대신 찾지 않고 법정 숫자 대조를 멈춥니다. 이때 결과는 `needs_information`이고 `legal_figures_basis`가 `{"basis_date": null, "basis": "basis_date_missing"}`, `legal_figures`가 빈 목록, `result_state.stops`에 정지 1건이 붙습니다. 초안 문서는 나오지만 근로시간·최저임금을 대조한 계약서가 아닙니다.

보조금 도메인 브리지는 이제 `agentlink-domain-subsidy`에 연결합니다. 예전 보조금 도구 7개(`subsidy_answer_practitioner_question` 등)는 없어졌습니다. 바뀐 내용은 [보조금 도메인 브리지](docs/SUBSIDY_DOMAIN_BRIDGE.md)를 보세요.

## 자주 묻는 질문과 문제 해결

**`agentlink_bridge_status`에서 `tax`가 `unavailable`(`TAX_DOMAIN_UNAVAILABLE`)로 나옵니다.**
세무 도메인 패키지를 찾지 못했다는 뜻입니다. 도메인을 설치하지 않았다면 정상이며 다른 기능에는 영향이 없습니다. 설치했다면 `AGENTLINK_TAX_MCP_COMMAND`가 패키지를 설치한 가상환경의 Python을 가리키는지 확인하고 서버를 다시 시작하세요. 설정은 그대로이고 잠깐의 시작 문제였다면 `agentlink_bridge_status`를 `{"refresh": true}`로 호출해 다시 연결할 수 있습니다. `agentlink-tax-doctor`(저장소에서 빌드했다면 `node dist/tax-doctor.js`)로 연결과 필수 도구를 한 번에 점검할 수도 있습니다. 이 점검은 외부 제공처를 호출하지 않습니다.

**`labor_health`에서 `legal_figures_registry`가 `unavailable_...`로 나옵니다.**
인사노무 도메인이 쓰는 공용 처리 패키지(Core `agentlink-processing` 0.11.14)가 설치되지 않았거나 버전이 다릅니다. 이때 점검 도구는 값 없이 `status: stopped`로 멈추고, 상태 확인·업무 안내 같은 기본 도구는 그대로 동작합니다. 0.11.6 같은 옛 Core가 깔려 있으면(`unavailable_core_version_mismatch`) Core를 0.11.14로 바꾸면 됩니다. 멈춘 점검의 오류 코드는 법정 숫자를 찾는 도구면 `LEGAL_FIGURE_REGISTRY_UNAVAILABLE`, 그 밖에는 `CORE_VERSION_MISMATCH`입니다. 설치 방법은 [인사노무 도메인 브리지](docs/LABOR_HR_DOMAIN_BRIDGE.md)의 표를 보세요.

**결과에 `ok`가 아닌 상태(`needs_information`, `stopped`, `invalid`, `not_found` 등)가 나옵니다.**
오류가 아니라, 받은 자료로는 점검을 끝내지 못했다는 정직한 표시입니다. 이 서버는 도메인 결과를 바꾸지 않고 그대로 전달합니다.

- `needs_information`: 자료가 더 필요합니다. `result_state.missing_inputs`와 `missing_input_questions_ko`에 무엇을 넣으면 되는지 나옵니다. `checked_count`는 시도한 점검 수, `completed_count`는 끝까지 한 점검 수입니다.
- `stopped`: 점검 하나 이상이 도중에 멈췄습니다. 대개 그 날짜에 쓸 법정 숫자(상한, 요율 등)가 등록되어 있지 않거나, 필요한 공용 패키지(Core)가 없거나 버전이 다를 때입니다. 멈춘 점검은 값을 내지 않으므로 "문제 없음"이 아닙니다. `result_state.stops`에 어떤 점검이 왜 멈췄고 누구에게 무엇을 확인하면 되는지 나옵니다. 질문에 답해도 풀리지 않는 정지(규정 적용 기간 밖 등)는 원문과 경과 규정을 사람이 확인해야 합니다.
- `invalid`: 입력 형식이 도메인이 정한 형식과 맞지 않아 점검을 시작하지 못했습니다. 예를 들어 `schema_version`이 틀렸거나, 날짜·금액 형식이 다르거나, ID 자리에 이름·회사 이름·주민등록번호 같은 개인정보를 넣은 경우입니다([입력 규칙: 사람·거래처 ID](#입력-규칙-사람거래처-id) 참고). 입력을 고쳐 다시 실행하세요. 도구 호출이 아예 거부되면 결과 대신 `..._DOMAIN_TOOL_ERROR` 오류가 나오는데, 이것도 같은 뜻입니다. 오류에는 넣은 값을 되풀이하지 않습니다.
- 점검 결과가 0건이거나 결과 칸이 비어 있어도 "문제 없음"이 아닙니다. 예를 들어 국가연구개발 인건비 점검에 연구원을 넣지 않으면 `needs_information`(연구원 입력 없음)이고, PFV 대출 인출 전 점검에서 약정 한도나 공정률을 넣지 않은 점검은 `not_supplied`로 남고 `result_state`는 `needs_information`입니다. 법령·출처 검색 결과가 0건이어도(PFV·펀드 `search_sources`) `needs_information`입니다.
- 보조금 개정 이력 요약(`subsidy_query_edition_history`, `response_mode: "summary"`)은 뒤에 읽을 쪽이 남아 있으면 `needs_information`이고, 자료 요청 `next_page`에 "전체 47건 중 20건 … offset=20과 snapshot_id로 다음 쪽을 불러 읽으세요"처럼 다음 할 일이 나옵니다. 마지막 쪽까지 읽어야 `ok`가 될 수 있습니다.
- 세무 실무 답변(`tax_answer_practitioner_question`)에도 `result_state`가 붙습니다. 멈춘 점검이 있으면 `stop_kind`로 이유를 알려 줍니다. `update_pending`은 규정 행이나 도구의 날짜 범위를 먼저 갱신해야 풀리는 정지라서 질문에 답해도 같은 결과가 나오고, `source_unavailable`은 법령 원문 조회가 실패했다는 뜻입니다. 어느 쪽도 `ok`가 아닙니다.
- 국가연구개발 업무 안내(`rnd_get_workflow_guide`)는 아무것도 점검하지 않으므로 늘 `ok`가 아닙니다. 안내를 "준비 끝"으로 읽지 마세요.
- `report_status`가 `checks_incomplete_see_result_state`(인사노무)나 `no_expenses_in_supplied_data`(국가 R&D 정산 검토)이면 검토할 점을 요약할 단계가 아니라는 뜻입니다. 먼저 `result_state`를 보세요.
- 세무 검색 결과의 `not_found`는 찾은 결과가 0건이라는 뜻이고, 그런 자료가 없다고 확인한 것은 아닙니다(`absence_confirmed=false`). 검색어를 바꿔 다시 찾아보세요.
- `partial`: 일부만 확인했다는 뜻입니다. 세무 인용 검증(`tax_verify_citations`)은 `gate`가 `pass`일 때만 `ok`이고, 확인을 끝내지 못한 인용이 있으면 `partial`, 막힌 인용이 있으면 `needs_information`, 글에서 인용을 하나도 찾지 못하면 `not_found`입니다. 세무 조문 조회(`tax_get_law_article`)에 `include_addenda: true`를 주면, 이 조문을 언급한 부칙을 찾지 못했을 때 `partial`(적용할 부칙이 없다는 확인이 아님), 부칙 조회가 실패했을 때 `stopped`입니다. 어느 쪽도 "문제 없음"이 아닙니다.
- 세무 조문 조회(`tax_get_law_article`)는 날짜(`as_of`)를 빼면 오늘 시행 중인 조문을 보여 줍니다(세무 도메인 `f54bf29`부터). 그 앞 버전은 공포일 기준으로 골라, 아직 시행 전이거나 이미 시행된 개정이 빠진 조문이 나올 수 있으니 `as_of`에 오늘 날짜를 넣으세요. 조문이 아직 시행 전이거나 지금은 바뀐 예전 판이면 결론이 시행일과 함께 알려 줍니다(세무 도메인 `aefe8db`부터).
- 세무 작업 계획(`tax_plan_work`)에 `include_calc_crosscheck: true`를 주면 붙는 `calculation_crosscheck.status`는 외부 계산기와 비교한 행이 모두 일치할 때만 `ok`입니다. 다른 행이 있으면 `needs_information`, 확인하지 못한 행이 있으면 `partial`, 비교한 행이 없으면 `not_found`, 계산기를 설정하지 않았으면 `disabled`입니다. 일치해도 법적으로 맞다는 뜻은 아닙니다.
- 보조금 근거·규칙 목록 도구(`subsidy_search_sources` 등)가 빈 목록을 돌려주면 묶음 자료에서 찾지 못했다는 뜻이지, 그런 근거나 규칙이 없다는 확인이 아닙니다.

**도메인을 설정했는데 도구가 안 보입니다.**
`agentlink_bridge_status`의 상태와 오류 코드를 보세요. 여기서 도메인 상태가 `invalid`이면 위의 결과 상태와는 다른 뜻으로, 연결한 도메인을 이 서버가 받아들이지 못했다는 표시입니다. `..._TOOL_MISSING`이나 `..._SCHEMA_MISMATCH`는 설치한 도메인 버전이 이 서버가 기대하는 도구 목록과 다르다는 뜻입니다. 인사노무·PFV·펀드에서 `..._CONFIG_INVALID`는 `..._MCP_ARGS`가 JSON 문자열 배열 형식이 아닐 때 나옵니다.

**법령 조회용 자격증명이 없으면 못 쓰나요?**
세무 도메인은 자격증명이 없어도 오프라인 준비 작업을 계속합니다. 현행 법령 본문 조회만 멈춥니다. 인증키를 받기 전에 조문 원문만 급히 봐야 하면 인증키가 필요 없는 [법제처 공식 법령 MCP](https://open.law.go.kr/LSO/mcp/mcpConnectGuide.do)를 따로 연결해 볼 수도 있습니다.

**상태 결과에 내 경로나 자격증명이 나오나요?**
나오지 않습니다. `agentlink_bridge_status`는 연결 여부, 상태, 검증된 도구 이름만 돌려줍니다.

## 라이선스와 기여

- 라이선스: 사용 허락 없음(`package.json`의 `UNLICENSED`). 코드는 공개되어 있지만 복사, 수정, 재배포, 상업적 이용을 허락한다는 뜻이 아닙니다. 쓰고 싶으면 먼저 저장소 주인에게 허락을 받으세요. 함께 설치되는 외부 패키지는 각자의 라이선스를 따릅니다.
- 개발과 시험:

```bash
npm ci
npm run build
npm test
npm run dev   # 파일이 바뀔 때마다 다시 빌드
```

실제 도메인과 붙여 보는 시험은 각 도메인 문서와 [세무 도메인 브리지](docs/TAX_DOMAIN_BRIDGE.md)의 검사 절차를 따릅니다. 오류나 궁금한 점은 이슈로 알려 주세요. 코드를 고쳐 보내고 싶다면 풀 리퀘스트를 만들기 전에 이슈로 먼저 물어봐 주세요. 시험 자료에는 합성 데이터만 넣어 주세요.
