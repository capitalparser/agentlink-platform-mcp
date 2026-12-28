# 네트워크 서버 (준비 단계)

분야별 규칙과 계산 프로그램을 사용자 컴퓨터에 설치하지 않고, 서버에 접속해 쓰게 하는 방식입니다. **아직 어디에도 배포하지 않았습니다.** 가입과 결제도 없습니다. 지금 쓰는 stdio 방식은 그대로입니다.

## 무엇이 다른가

| | 내 컴퓨터에서 실행(stdio) | 네트워크 서버(HTTP) |
|---|---|---|
| 규칙과 계산 프로그램 | 사용자 컴퓨터에 설치 | 서버에만 있음 |
| 접속 | 필요 없음 | 계정마다 접속 키 |
| 횟수 제한 | 없음 | 1분, 하루, 동시 요청 |
| 규칙 전체 내려받기 | 됨 | 안 됨 |
| 초안 도구 | `AGENTLINK_TOOLSET=all` | 계정마다 정함(기본은 안내 도구만) |

## 서버에서 빠지는 도구

어떤 계정에도 보이지 않고, 이름으로 불러도 없는 도구와 똑같이 답합니다. 목록은 `src/domains/hosted.ts`에 있습니다.

| 도구 | 이유 |
|---|---|
| `tax_export_rule_cards`, `tax_list_rule_cards`, `tax_list_practice_cards` | 규칙이나 실무 요령을 통째로 넘깁니다 |
| `subsidy_list_review_queue`, `subsidy_list_review_tasks`, `rnd_list_review_queue`, `rnd_list_review_tasks` | 자료를 관리하는 사람의 남은 일 목록입니다 |
| `tax_prepare_invoice`, `tax_get_invoice_status`, `tax_get_invoice_handoff` | 요청을 서버에 저장하고 번호로 다시 읽습니다. 누구의 요청인지 구분하지 않아 여럿이 쓰면 안 됩니다 |
| `tax_search_law`, `tax_get_law_article`, `tax_search_interpretations`, `tax_get_tribunal_decision`, `tax_search_forms` | 원문을 그대로 찾아 주는 도구입니다. 모든 사용자의 조회가 서버의 인증키 하나로 나가는 것을 줄이려고 뺍니다. [법제처 공식 법령 MCP](https://open.law.go.kr/LSO/mcp/mcpConnectGuide.do)가 인증키 없이 같은 일을 합니다 |

내 컴퓨터에서 실행할 때는 위 도구가 그대로 보입니다. 서버에 접속한 AI에게는 원문을 공식 MCP에서 찾으라고 안내합니다. 2026-12-28에 공식 MCP(1.1.0)를 지어낸 질문으로 시험한 결과, 조문, 기준일별 조문, 시행 예정 개정, 서식, 조세심판은 찾았습니다. 국세청 해석은 목록만 나오고 본문 3건은 받지 못했습니다. 공식 MCP의 인용 확인은 조문만 보고 해석과 심판 번호는 알아보지 못해 `tax_verify_citations`는 남겼습니다. 분야 프로그램이 돌려준 답의 다음 할 일에는 빠진 도구 이름이 나올 수 있어, 부르지 말라고 안내문에 적었습니다.

규칙과 자료 검색 도구는 검색어를 비우면 전체가 나올 수 있으므로, 서버에서는 글자나 숫자가 2자 이상이어야 하고 한 번에 규칙 3건, 자료 10건까지만 줍니다.

이 제한은 한꺼번에 가져가는 것을 막을 뿐입니다. 질문을 오래 되풀이해 조금씩 모으는 것은 하루 횟수로 늦출 수만 있습니다.

## 실행

먼저 계정을 만듭니다. 접속 키는 한 번만 보이고, 파일에는 키의 SHA-256 값만 남습니다.

```bash
export AGENTLINK_HTTP_ACCOUNTS_FILE=/안전한/위치/accounts.json
npm run build
node dist/http/account.js add office-one --per-day 300 --expires 2027-12-31
node dist/http/account.js list
npm run start:http
```

이름은 기록에 남으니 사람 이름이나 연락처를 쓰지 마세요. `rekey`는 키를 바꾸고 `disable`은 막습니다. 둘 다 서버를 다시 시작하지 않아도 바로 적용됩니다. 계정 파일을 읽을 수 없게 되면 아무도 들이지 않습니다.

Claude Code에서는 이렇게 연결합니다.

```bash
claude mcp add --transport http agentlink-korea http://127.0.0.1:8787/mcp --header "Authorization: Bearer 접속키"
```

| 환경 변수 | 뜻 | 기본값 |
|---|---|---|
| `AGENTLINK_HTTP_ACCOUNTS_FILE` | 계정 파일. 꼭 필요합니다 | 없음 |
| `AGENTLINK_HTTP_USAGE_FILE` | 오늘 쓴 횟수를 저장할 파일. 없으면 다시 시작할 때 0부터 셉니다 | 없음 |
| `AGENTLINK_HTTP_HOST`, `AGENTLINK_HTTP_PORT` | 여는 주소와 포트 | `127.0.0.1`, `8787` |
| `AGENTLINK_HTTP_BEHIND_HTTPS` | 다른 컴퓨터에 열 때 필요합니다. 앞에 HTTPS 프록시를 두었다면 `1` | 없음 |
| `AGENTLINK_HTTP_ALLOWED_HOSTS` | 다른 컴퓨터에 열 때 필요합니다. 공개 주소의 이름을 쉼표로 적습니다 | 없음 |
| `AGENTLINK_HTTP_ALLOWED_ORIGINS` | 이 서버를 부를 수 있는 웹 페이지. 쉼표로 적습니다 | 없음(웹 페이지는 모두 거절) |

분야를 켜는 변수(`AGENTLINK_TAX_MCP_COMMAND` 등)는 stdio 방식과 같습니다. `AGENTLINK_TOOLSET`과 `AGENTLINK_DEMO_TOOLS`는 여기서 쓰지 않습니다.

## 동작

- `POST /mcp`로 메시지를 하나씩 받습니다. 세션이 없어 앞 요청의 내용을 기억하지 않습니다. `GET /healthz`는 서버가 켜져 있는지만 답하고, 분야가 연결됐는지는 알려 주지 않습니다.
- 분야 프로그램은 하나씩만 띄워 모든 요청이 함께 씁니다. 멈춘 분야는 30초 간격으로 다시 연결해 봅니다. 그동안 다른 분야는 그대로 답합니다.
- 기본 한도는 계정마다 1분 60번, 하루 300번(한국 시각 자정에 새로 시작), 동시에 8개입니다. 하루 횟수는 도구를 부른 것만 셉니다. 서버 전체는 동시에 32개입니다.
- 한도를 넘긴 도구 호출에는 까닭을 한국어로 답합니다. "결과가 없다"로 잘못 읽히지 않게 하려는 것입니다. 다른 메시지에는 429로 답합니다.
- 기록(표준 출력)에는 시각, 계정 이름, 도구 이름, 결과 코드, 걸린 시간만 남깁니다. 넣은 값, 답, 접속 키는 남기지 않습니다. 앞에 두는 프록시의 기록은 따로 확인해야 합니다.

## 배포 전에 정하거나 확인할 것

- **접속 방식**: 지금은 접속 키를 헤더로 보내는 도구에서만 됩니다. claude.ai처럼 로그인 화면(OAuth)으로 연결하는 곳에는 따로 만들어야 합니다.
- **서버를 여러 대로 늘릴 때**: 횟수를 서버마다 따로 셉니다. 여러 대면 함께 쓰는 저장소가 필요합니다.
- **법령 조회 인증키**: 원문을 찾는 도구를 빼도 `tax_verify_citations`와, 답에 법령 문장을 함께 가져오는 기능(`include_evidence`)은 서버의 인증키 하나를 씁니다. 2026-12-28에 읽은 [법제처 이용안내](https://open.law.go.kr/LSO/information/guide.do)와 [공공데이터포털 약관](https://www.data.go.kr/ugs/selectPortalPolicyView.do)에는 인증키 하나로 여러 사용자의 조회를 대신하는 것을 막거나 허락하는 문장이 없습니다. 포털 약관은 아이디와 비밀번호를 남이 쓰게 하는 것은 금지합니다. 법제처에 이런 이용이 되는지, 상업적 이용이 안 되는 API가 무엇인지, 미리 협의할 호출량이 얼마인지 물어야 합니다. 공공데이터포털에 있는 [사업자 상태](https://www.data.go.kr/data/15081808/openapi.do), [공휴일](https://www.data.go.kr/data/15012690/openapi.do), [세무 일정](https://www.data.go.kr/data/15101035/fileData.do), [세무서 관할구역](https://www.data.go.kr/data/15099881/fileData.do)은 모두 무료이고 이용허락범위에 제한이 없습니다(2026-12-28 확인). 다만 호출 한도가 있습니다. 개발계정은 사업자 상태가 100만 건, 공휴일이 1만 건이고, 활용사례를 등록하면 늘려 달라고 신청할 수 있습니다. 공휴일처럼 모두에게 같은 답은 서버에 잠시 보관하면 호출을 줄일 수 있습니다.
- **개인정보와 약관**: 초안 도구를 켜면 사용자의 거래 자료가 서버를 지나갑니다. 저장하지는 않지만 처리방침과 약관이 필요합니다.
- **부하**: 실제 사용자 수를 놓고 재지 않았습니다. 분야마다 프로그램이 하나라 같은 분야의 요청은 차례로 처리됩니다. 시험 컴퓨터에서 보조금 규칙 검색은 한 건에 0.2초, 동시에 8건을 보내면 모두 끝나는 데 1.2초였습니다. 사용자가 늘면 분야 프로그램을 여러 개 띄우는 일이 필요합니다.
