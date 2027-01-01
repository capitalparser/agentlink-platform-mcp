---
name: verify
description: AgentLink MCP 서버가 정말 되는지 처음부터 끝까지 확인하는 절차. 일을 끝냈다고 말하기 전에 바꾼 부분에 해당하는 단계를 돌린다.
---

저장소 폴더에서 돌립니다. 1~4는 2026-12-27에 Linux, Node 22에서 돌려 봤고, 5는 2026-12-29에 macOS에서 여섯 분야를 모두 연결해 통과했습니다(#94).

| 바꾼 것 | 돌릴 단계 |
|---|---|
| 문서만 | 1, `node --test tests/consumer/tool-counts-doc.test.mjs tests/tax/doc-facts.test.mjs` |
| 도구, 설명, 입력 검사 | 1, 2, 3, 그 분야의 5 |
| `src/http/` | 1, 2(`tests/http/*.test.mjs`), 4 |
| 분야 새 버전 연결 | 1, 2, 3, 5 |

**1. 빌드**: `npm ci && npm run build`

**2. 시험**: 고치는 동안은 바꾼 부분만(`node --test tests/http/*.test.mjs`), 합치기 전에 `npm test` 한 번(약 1분). `node --test`는 `dist/`를 쓰므로 빌드가 먼저입니다.

**3. 실제로 켜서 물어보기(stdio)**

```bash
node --input-type=module -e '
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const c = new Client({ name: "verify", version: "1" });
await c.connect(new StdioClientTransport({ command: "node", args: ["dist/index.js"], env: process.env }));
console.log((await c.listTools()).tools.map(t => t.name).join("\n"));
console.log((await c.callTool({ name: "agentlink_bridge_status", arguments: {} })).content[0].text);
await c.close();'
```

**4. 네트워크 서버(내 컴퓨터 안에서만)**

```bash
D=$(mktemp -d); export AGENTLINK_HTTP_ACCOUNTS_FILE=$D/accounts.json AGENTLINK_HTTP_PORT=8799
K=$(node dist/http/account.js add verify --per-day 20 | grep -oE '[A-Za-z0-9_-]{24,}' | head -1)
node dist/http/main.js >"$D/server.log" 2>&1 & P=$!; sleep 3
ask() { curl -s --noproxy '*' -o /dev/null -w '%{http_code}\n' -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' "$@" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' http://127.0.0.1:8799/mcp; }
ask; ask -H "Authorization: Bearer $K"; grep -c "$K" "$D/server.log" "$D/accounts.json"; kill $P
```

**5. 실제 분야 연결(맥에서)**: [설치 방법](../../../docs/CONSUMER_CONTRACT.md#설치)대로 설치하고 분야 변수를 준 뒤 3을 다시 돌립니다. 세무는 `node dist/tax-doctor.js`(분야가 없을 때 `blocked`와 종료 코드 1이 나오는 것까지만 확인)와 [설치본 시험](../../../docs/TAX_ONLY_SETUP.md#run-the-installed-child-integration-check)도 돌립니다.

## 꼭 볼 답과 통과 기준

1. `npm test`: `fail 0`. 건너뜀은 분야 프로그램이 없을 때 46개, 앞의 여섯 분야를 연결했을 때 9개였습니다. 더 늘었으면 까닭을 찾습니다.
2. 3번, 분야 없음: 도구는 `agentlink_bridge_status` 하나, 세무는 `unavailable`, 나머지는 `not_configured`.
3. 3번, 분야 연결: 그 분야가 `ready`이고 바꾼 도구를 지어낸 값으로 불러 근거와 상태가 나옴.
4. 4번: 키 없이 `401`, 키가 있으면 `200`, 기록과 계정 파일에서 키가 나온 횟수는 둘 다 `0`.

## 흔한 함정

- 시험 통과만으로 "실제 분야에서 된다"고 말하지 않습니다. 건너뛴 시험 수를 함께 적습니다.
- 초안 도구가 안 보이면 고장이 아니라 기본값입니다. `AGENTLINK_TOOLSET=all`로 켭니다.
- 분야 없이 켠 서버에서 도구가 "없다"고 나온 것은 서버용 숨김을 확인한 것이 아닙니다. 그 확인은 `tests/http/`가 합니다.
- `npm run test:integration:live`는 한국 날짜로 2027년에만 통과합니다. 2028년에는 기간과 기대 세액을 그해 법령에 맞게 고쳐야 합니다.

## 맥에서만 되는 확인

인증키가 필요한 실제 법령 조회, 비공개 분야 설치, 실제 AI 앱 화면은 `맥작업` 이슈로 맡깁니다(라벨 "맥작업"). 제목은 "[맥작업] ...", 본문은 돌릴 명령, 볼 답, 통과 기준입니다. 공개 저장소이므로 키, 실제 자료, 비공개 저장소의 이름과 값은 적지 않습니다.
