# 회계·감사, 공시, 법령 도메인 브리지

세 도메인을 각각 로컬 stdio 자식으로 연결합니다. 모두 선택 사항이며, 그 도메인의 변수가 하나라도 있을 때만 켜집니다. 설치 명령은 [소비자 연동 안내](CONSUMER_CONTRACT.md#설치)에 있습니다.

| 도메인 | 켜는 변수 | 저장소와 확인한 커밋 | 외부에 묻나 |
|---|---|---|---|
| 회계·감사 | `AGENTLINK_ACCOUNTING_MCP_*` | `agentlink-domain-accounting-finance` `290fc2b` | 아니요 |
| 공시 | `AGENTLINK_DISCLOSURE_MCP_*` | `agentlink-domain-disclosure` `f387e37` | 거래소 조치 이력 도구만 OpenDART에 물음 |
| 법령 | `AGENTLINK_LAW_MCP_*` | `agentlink-domain-regulation` `5e48065` | 두 도구 모두 국가법령정보센터에 물음 |

도구를 보여 주기 전에 자식의 `tools/list`를 읽어 입력 형식과 표시(annotation)가 계약과 정확히 같은지 확인합니다. 외부에 묻는 도구는 `openWorldHint: true`이고, 다른 도구는 `false`입니다. 한 도메인이 실패해도 나머지는 그대로 쓸 수 있습니다.

## 인증키

이 서버는 키를 저장하거나 결과에 싣지 않고, 아래 변수를 그 도메인의 자식에게만 넘깁니다.

| 변수 | 쓰는 곳 |
|---|---|
| `OPENDART_API_KEY` | `disclosure_summarize_market_action_history`. 없으면 이 도구만 답하지 못합니다 |
| `LAW_GO_KR_OC` | 법령 도구 두 개. 국가법령정보센터 공동활용 인증값 |
| `AGENTLINK_LAW_SOURCE=public_page` | 인증값 없이 국가법령정보센터의 공개 화면을 읽게 합니다 |

## 도구

| 도구 | 묶음 | 하는 일 | 입력 |
|---|---|---|---|
| `accounting_search_accounting_standards` | 안내 | 따라야 할 법령, 고시, 기준서 찾기. 본문은 없음 | 선택 `query`, `binding_force`(`statute` / `delegated_rule` / `self_regulation` / `guidance`), `as_of`, `limit`(1~50), `offset` |
| `accounting_search_external_audit_rules` | 안내 | 외부감사 대상, 감사인 선임·보고·지정 규칙 찾기 | 선택 `query`, `as_of`, `limit`, `offset` |
| `accounting_get_external_audit_rule` | 안내 | 규칙 하나를 요건, 효과, 예외, 기한, 한도와 조문 구절로 보기 | `rule_id`, 선택 `as_of` |
| `accounting_find_audit_compliance_rules` | 안내 | 내부회계관리제도와 감사인 독립성 규칙 찾기. `cards`는 찾은 규칙, `card`는 가장 가까운 규칙의 전체 | 선택 `query`, `card_id`, `as_of`, `limit`, `offset` |
| `accounting_check_audit_requirement` | 초안 | 내부회계관리제도 대상과 운영, 감사와 검토, 연결 시작 연도, 감사인 독립성, 비감사업무, 담당이사 교체를 8가지로 점검 | 선택 `check_id`, `facts` |
| `disclosure_health` | 안내 | 연결 상태와 다루는 범위 | 없음 |
| `disclosure_search_disclosure_rules` | 안내 | 정기보고서, 주요사항보고서, 대량보유 보고 규칙 찾기. `cards`는 찾은 규칙, `card`는 가장 가까운 규칙의 전체 | 선택 `query`, `card_id`, `as_of`, `limit`, `offset` |
| `disclosure_search_disclosure_standards` | 안내 | 공시에서 지킬 법령, 고시, 거래소 규정 찾기. 본문은 없음 | 선택 `query`, `limit`, `offset` |
| `disclosure_list_disclosure_figures` | 안내 | 기한 계산에 쓰는 숫자, 휴장일과 확인 상태 | 없음 |
| `disclosure_summarize_market_action_history` | 안내 | 관리종목, 거래정지, 투자유의, 실질심사 공시를 시간순으로 모으기 | `date_from`, `date_to`, 그리고 `corp_code`나 `stock_code` 가운데 하나. 선택 `include_fair_disclosure` |
| `disclosure_calculate_inquiry_reply_deadline` | 초안 | 조회공시 답변 기한 후보 | `received_at`, `market`(`kospi` / `kosdaq`), `request_type`(`rumor_or_report` / `significant_price_movement`) |
| `disclosure_build_exchange_disclosure_calendar` | 초안 | 거래소 공시 기한 후보 달력 | `market`, `fiscal_year_end_month`, `governance_report_target`, `valueup_disclosure`(둘 다 `yes` / `no` / `unknown`), `range_from`, `range_to` |
| `law_get_article_relations` | 안내 | 조문 하나와 이어진 위임, 준용, 인용, 예외, 정의, 벌칙, 서식 | `law_name`, `article`, 선택 `as_of`, `direction`(`outgoing` / `incoming` / `both`), `limit`(1~200), `offset` |
| `law_get_article_later_editions` | 안내 | 기준일 뒤에 시행되는 판마다 그 조문이 바뀌는지 | `law_name`, `article`, 선택 `as_of`, `limit`(1~20) |

## 알아 둘 것

- 내부회계와 감사인 독립성 도구 두 개는 회계·감사 도메인 `bb38e69`부터 있는 선택 도구입니다. 앞 버전을 연결하면 이 두 도구만 보이지 않습니다. 점검은 `check_id`를 비우면 목록이, `check_id`만 넣으면 물어볼 사실(`ask`)이 나옵니다. 공인회계사 윤리기준은 글을 확인하지 못해 들어 있지 않으므로, 법령으로 허용되어도 윤리기준은 따로 보아야 합니다.
- 규칙은 조문 구절과 대조했지만 전문가가 확인하기 전입니다("검토 전"). 회사가 외부감사 대상인지, 보고 의무가 있는지는 정하지 않습니다.
- 0건과 `needs_information`, `unknown`은 "없다"는 뜻이 아닙니다.
- 거래소 규정의 숫자는 거래소 원문이 아닌 2차 자료에서 옮긴 것이 있습니다. 규칙 줄이 없는 시장이나 유형은 계산하지 않고 멈춥니다.
- 법령 도구는 처음 묻는 법령의 전문을 받아 와야 해서 다른 도구보다 느립니다. 도메인이 40초 안에 스스로 멈추고 찾은 만큼 답하며, 이 서버는 55초에 끊습니다. 받지 못한 법령은 `scope_unknown`과 `unresolved`에 적히고 `needs_information`이 됩니다. 조문 자체를 받지 못하면 `stop_reason`이 `time_limit`이나 `source_unavailable`입니다. 다시 부르면 받은 글은 두고 이어서 받습니다.
- 2026-12-31에 이 서버를 거쳐 공개 화면으로 두 도구를 함께 부른 값입니다(근로기준법 제60조와 소득세법 제19조를 두 번씩, 매번 새로 켬). 조문 관계는 8초, 14초, 17초, 36초에 모두 답했고, 이후 개정은 3초, 8초, 10초에 답했으며 한 번은 30초 뒤 `source_unavailable`이었습니다. 고치기 전에는 조문 관계가 두 번 모두 55초를 넘겼습니다. 잰 곳은 새 접속의 절반쯤이 맺어지지 않는 클라우드 환경이라, 늦은 값의 대부분은 접속을 다시 맺는 시간입니다. 그 원인이 사이트인지 중간 통신망인지는 확인하지 못했습니다. 인증값(`LAW_GO_KR_OC`)으로 부르는 시간은 재지 못했습니다. 나눠 잰 값은 도메인 저장소의 README에 있습니다.
- 네트워크 서버(`src/http`)에서는 `disclosure_list_disclosure_figures`를 내놓지 않고, 검색 도구는 낱말을 넣어야 답합니다.
- 인증키를 넣은 OpenDART와 국가법령정보센터 조회는 이번에 확인하지 않았습니다.
