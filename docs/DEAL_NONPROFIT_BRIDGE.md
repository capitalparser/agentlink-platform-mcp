# 딜·기업법, 비영리·공공 감사 도메인 브리지

두 도메인은 각각 따로 켜는 stdio 자식입니다. 켜는 변수(`..._COMMAND`, `..._ARGS`, `..._PYTHONPATH` 가운데 하나)를 주지 않으면 `not_configured`로 남고 다른 도메인에는 영향이 없습니다. 설치 순서와 명령은 [AI 앱 연결 안내](CONSUMER_CONTRACT.md#설치)에 있습니다. 인증키는 쓰지 않고, 외부에 묻는 도구도 없습니다.

| 도메인 | 켜는 변수 | 확인한 버전 |
|---|---|---|
| 딜·기업법 | `AGENTLINK_DEAL_MCP_*` | `agentlink-domain-deal-corporate` `7e426ca` |
| 비영리·공공 감사 | `AGENTLINK_NONPROFIT_MCP_*` | `agentlink-domain-nonprofit-public-audit` `40e00ce` |

도구를 보여 주기 전에 자식의 `tools/list`를 읽어 입력 형식과 표시(annotation)가 계약과 같은지 확인합니다. 한 도메인이 실패해도 나머지는 그대로 쓸 수 있습니다.

## 도구

초안 도구는 `AGENTLINK_TOOLSET=all`일 때만 보입니다.

| 도구 | 묶음 | 하는 일 | 입력 |
|---|---|---|---|
| `deal_find_deal_rules` | 안내 | 합병, 분할, 영업양수도, 현물출자, 상장사 합병 가액, 회생, 기업결합 신고 규칙 찾기. `cards`는 찾은 규칙, `card`는 가장 가까운 규칙의 전체 | 선택 `query`, `card_id`, `as_of`, `limit`(1~50), `offset` |
| `deal_check_deal_requirement` | 초안 | 딜 요건 12가지를 받은 사실에 대어 충족, 미충족, 모름으로 점검 | 선택 `check_id`, `facts` |
| `nonprofit_find_audit_duty_rule` | 안내 | 외부감사법 밖의 회계감사 의무, 보조금 정산보고서 검증, 기업진단 규칙 찾기 | 선택 `query`, `card_id`, `as_of`, `limit`(1~50), `offset` |
| `nonprofit_check_audit_duty` | 초안 | 회계감사나 정산 검증을 받아야 하는지 10가지로 점검 | 선택 `check_id`, `facts` |
| `nonprofit_calculate_diagnosed_capital` | 초안 | 건설업 기업진단의 실질자본 계산. 업종을 넣으면 등록기준 자본금과 견줌 | `total_assets`, `total_liabilities`, 선택 `items`, `side_business`, `trades` 등 |

점검 도구는 세 번에 나누어 씁니다. `check_id`를 비우면 고를 수 있는 점검이 나오고, `check_id`만 넣으면 `ask`에 물어볼 사실과 고를 수 있는 값이 나오며, 그 사실을 `facts`에 넣으면 요건마다 답이 나옵니다.

## 알아 둘 것

- 규칙은 조문 구절과 대조했지만 전문가가 확인하기 전입니다("검토 전"). 모든 답의 `decision_use_allowed`는 `false`입니다.
- 0건은 의무가 없다는 뜻이 아닙니다. 점검의 `모름`은 충족도 아니고 대상이 아니라는 뜻도 아닙니다. 그 답을 정하는 데 필요한 사실은 `needs`에 있습니다.
- 실질자본 계산은 넣은 분류와 증빙을 그대로 씁니다. 항목의 `category`는 정해진 이름만 받고, 이름의 뜻은 도구의 입력 설명에 있습니다.
- 외부감사법의 규칙은 `accounting_*`에, 보조금 집행과 반납 규칙은 `subsidy_*`에 있습니다. 규칙의 `links`가 다른 도메인의 규칙을 가리킬 수 있습니다.
- 두 도메인 모두 답의 크기를 고르는 `detail`을 받지 않습니다.
