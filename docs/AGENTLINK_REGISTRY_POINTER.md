# AgentLink 등록부 참조

## 정본 위치
리포·패키지 소유권과 의존 관계의 정본은 `agentlink-platform-core`의 `registry/`와 `docs/architecture/`이다.
- 등록부 링크: https://github.com/capitalparser/agentlink-platform-core/tree/main/registry
- R0 등록부는 PR https://github.com/capitalparser/agentlink-platform-core/pull/5 로 2026-10-15 main에 병합됐다(병합 커밋 0eb37a5).
- 이 문서는 상태값(SHA·검증 상태)을 복제하지 않는다.

## 리포 식별
| 항목 | 내용 |
| --- | --- |
| 정식 이름 | `agentlink-platform-mcp` |
| 이전 이름(alias) | `agentlink-mcp-server` |
| GitHub ID | 1169308319 |
| 등록부 repository id | `repo.mcp` |
| component ids | `mcp.server`, `mcp.funding-adapter` |

## 소유 영역
### 소유하는 것
- 도구 정의, 입력 검증, Core HTTP adapter, MCP 응답 변환, launcher의 MCP 부분, 최소 연결·진단 상태

### 소유하지 않는 것
- 보조금 판단 규칙, 원문 DB, API 제공자 키 저장, 결제 원장

## 경계 주의
- 고정 데모 데이터(`StubDataProvider`)를 쓰는 도구 9개는 실연동이 아니다. `AGENTLINK_DEMO_TOOLS=1`을 설정했을 때만 보인다([도구 목록](TOOLS.md), Core 등록부 finding F-012).
- funding 도구와 Core HTTP adapter는 이 저장소의 코드에 없다. 이를 넣으려던 PR #2는 2026-12-14에 병합하지 않고 닫았다.
- `package.json`의 `repository.url`은 정식 주소(`capitalparser/agentlink-platform-mcp`)를 가리킨다. 예전 주소를 적어 둔 Core 등록부 finding `F-001`은 Core 저장소에서 닫는다. 패키지 이름은 이전 이름 그대로다.
