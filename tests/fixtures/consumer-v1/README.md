# consumer-v1 예제

`agentlink-platform-mcp`를 부르는 제품이 복사해 쓰는 시험 자료입니다. 옆 저장소를 읽지 말고, 커밋을 고정해 이 폴더를 복사한 뒤 파일별 SHA-256을 함께 적어 두세요(`find . -type f | sort | xargs shasum -a 256`).

- `<ID>/request.json`: 부를 도구와 인자. `id`는 전송 필드가 아닙니다.
- `<ID>/response.json`: 상위 서버가 돌려주는 `tools/call` 결과. `E02`만 JSON-RPC 오류입니다.
- `<ID>/expected.json`: `checks`(경로와 값), `follow_up`(앞 응답에서 받아 다음 호출에 넣을 값), `consumer`(표시할 것과 하지 말 것).
- `compatibility.json`: 버전과 도구 목록.

파일마다 `about`이 있습니다.

- `shape: installed`는 설치한 도메인을 실제로 불러 확인한 형태, `shape: synthetic`은 합성본입니다. 둘 다 기관 조회 성공의 증거가 아닙니다.
- `reduced: true`는 필드나 항목을 뺐다는 뜻입니다. 실제 응답에는 여기 없는 필드가 더 있습니다. 모르는 필드가 있다고 실패로 처리하지 마세요.
- `replaced_values`는 형태는 그대로 두고 값만 합성 값으로 바꾼 자리입니다.
- `complete_lists`는 항목을 빼지 않고 실제 순서대로 둔 목록입니다. 다른 목록은 일부 항목만 있을 수 있습니다.

| ID | 상황 | 형태 |
|---|---|---|
| `B01` | 세무 준비, 국가연구개발 미설정, 보조금 연결 불가 | 합성 |
| `B01-optional-tool-missing` | 준비된 도메인에서 선택 도구 하나가 빠짐 | 합성 |
| `T01` | 조문 본문은 있고 부칙은 확인 못 함(`partial`) | 합성 |
| `T01-ok`, `T01-stopped` | 부칙까지 찾음, 부칙 조회 실패 | 합성 |
| `T01-credential-missing` | 인증키 없음 | 설치본 |
| `T01-option-unsupported` | 옛 도메인이 기준일을 지원하지 않음 | 합성 |
| `T02-interpretations` | 해석 목록은 `results[]` | 합성 |
| `T03-withholding-blocked` | 인증키가 없어 원천징수 계산이 멈춤 | 설치본, 줄임 |
| `T03-rate-category-question` | 2027년 지급 사업소득의 세율 구분을 몰라 금액 없이 질문함 | 설치본, 줄임 |
| `R01` | 국가연구개발 규칙 → 근거 | 설치본, 줄임 |
| `S01` | 보조금 규칙(판 여러 개) → 근거 | 설치본, 줄임 |
| `R01-search-sources`, `S01-search-sources` | 자료 검색(`search_sources`) | 설치본, 줄임 |
| `N01-empty` | 정상 0건 | 설치본 |
| `N01-unknown-shape`, `N01-no-structured-content`, `N01-timeout` | 모르는 형식, 구조 없는 응답, 시간 초과 | 합성 |
| `N01-tool-error` | 도구 실패 | 설치본 |
| `N02-evidence-id`, `N02-article-key` | 근거 ID나 조문 키 하나만 어긋남 | 합성 |
| `E01-invalid-argument` | 입력 형식 오류 | 설치본 |
| `E02-json-rpc-error` | JSON-RPC 오류(도메인을 거치지 않음) | 합성 |
| `E03-needs-information` | 업무 정보 부족 | 설치본, 줄임 |

`tests/consumer/consumer-v1.test.mjs`가 이 파일들을 `node dist/index.js`에 stdio로 다시 흘려 보내 같은 응답이 나오는지 확인합니다(`N01-timeout`만 30초를 기다리지 않으려고 같은 서버를 프로세스 안에서 짧은 제한시간으로 돌립니다). 도메인 자리에는 가짜 자식 프로세스를 씁니다.

`tests/consumer/installed.test.mjs`는 `installed`로 표시한 예제를 실제로 설치한 도메인과 비교합니다. 설치본이 없으면 건너뛰며, 건너뛴 것은 통과가 아닙니다.

```sh
npm run build
AGENTLINK_RND_E2E_PYTHON=/path/to/rnd-venv/bin/python \
AGENTLINK_SUBSIDY_E2E_PYTHON=/path/to/subsidy-venv/bin/python \
AGENTLINK_TEST_TAX_PYTHON=/path/to/tax-venv/bin/python \
node --test tests/consumer/installed.test.mjs
```

읽는 규칙, 다시 연결하는 조건, 되돌리는 방법은 [소비자 연동 안내](../../../docs/CONSUMER_CONTRACT.md)에 있습니다.
