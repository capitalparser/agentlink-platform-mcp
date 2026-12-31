# 회계·감사, 공시, 법령 도메인 브리지

세 도메인을 각각 로컬 stdio 자식으로 연결합니다. 모두 선택 사항이며, 그 도메인의 변수가 하나라도 있을 때만 켜집니다. 설치 명령은 [소비자 연동 안내](CONSUMER_CONTRACT.md#설치)에 있습니다.

| 도메인 | 켜는 변수 | 저장소와 확인한 커밋 | 외부에 묻나 |
|---|---|---|---|
| 회계·감사 | `AGENTLINK_ACCOUNTING_MCP_*` | `agentlink-domain-accounting-finance` `5ba58ee` | 아니요 |
| 공시 | `AGENTLINK_DISCLOSURE_MCP_*` | `agentlink-domain-disclosure` `9a331bb` | 거래소 조치 이력 도구만 OpenDART에 물음 |
| 법령 | `AGENTLINK_LAW_MCP_*` | `agentlink-domain-regulation` `24333a5` | 두 도구 모두 국가법령정보센터에 물음 |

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

- 규칙은 조문 구절과 대조했지만 전문가가 확인하기 전입니다("검토 전"). 회사가 외부감사 대상인지, 보고 의무가 있는지는 정하지 않습니다.
- 0건과 `needs_information`, `unknown`은 "없다"는 뜻이 아닙니다.
- 거래소 규정의 숫자는 거래소 원문이 아닌 2차 자료에서 옮긴 것이 있습니다. 규칙 줄이 없는 시장이나 유형은 계산하지 않고 멈춥니다.
- 법령 도구는 한 번 답할 때 국가법령정보센터의 화면을 여러 번 읽어 느립니다. 2026-12-31에 접속이 자주 끊기는 환경에서 재니, 공개 화면으로 도메인을 바로 부를 때 26초와 34초였습니다. 그래서 이 도메인만 호출 제한시간이 55초입니다. 이 서버를 거쳐 부르면 개정 조회는 44초에 답했고, 조문 관계 조회는 두 번 모두 55초를 넘겨 `LAW_DOMAIN_TIMEOUT`이었습니다. 접속이 안정된 곳에서 다시 확인해야 합니다. 사이트가 연결을 끊으면 `unknown`이나 `LAW_DOMAIN_TIMEOUT`이 나올 수 있고, 잠시 뒤 다시 부르면 됩니다.
- 네트워크 서버(`src/http`)에서는 `disclosure_list_disclosure_figures`를 내놓지 않고, 검색 도구는 낱말을 넣어야 답합니다.
- 인증키를 넣은 OpenDART와 국가법령정보센터 조회는 이번에 확인하지 않았습니다.
