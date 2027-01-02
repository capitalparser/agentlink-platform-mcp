# 세무 도메인 브리지

이 문서는 README에 있던 세무 도메인 연결 설명을 옮긴 것입니다. 설치 순서는 [세무 전용 설정 안내](TAX_ONLY_SETUP.md)를 먼저 보세요.

설치된 세무 도메인 MCP 서버를 로컬 stdio 브리지로 연결합니다. 시작 시 자식 서버의 `tools/list`를 페이지 제한과 시간 제한 안에서 읽고, 공개 도구 계약과 맞는 경우에만 해당 도메인의 도구를 표시합니다. 초기 검증이 끝난 뒤 상위 stdio 연결을 시작합니다. `agentlink_bridge_status`는 준비 상태와 검증된 도구 이름을 보여주며 `refresh: true`로 재검증을 시도할 수 있습니다.

| 환경 변수 | 설명 | 기본값 |
|---|---|---|
| `AGENTLINK_TAX_MCP_COMMAND` | 실행 명령 | `python3` |
| `AGENTLINK_TAX_MCP_ARGS` | 인자 (JSON 배열) | `["-m","agentlink_tax.server"]` |
| `AGENTLINK_TAX_MCP_PYTHONPATH` | 자식 프로세스 `PYTHONPATH` (선택) | - |
| `AGENTLINK_TAX_REGISTRY` | 지원 설치에서는 사용하지 않음; 필수 설치 검증에서 override 금지 | - |
| `AGENTLINK_TAX_INVOICE_PROFILE` | owned invoice 준비용 로컬 프로필 파일 경로 (선택) | - |

자식 프로세스에는 `PATH, HOME, LANG, LC_ALL, TZ, TMPDIR, PYTHONPATH, AGENTLINK_CREDENTIALS_PATH, AGENTLINK_TAX_REGISTRY, AGENTLINK_AUTOMATION_OFFER_PATH, AGENTLINK_TAX_INVOICE_PROFILE, HTTPS_PROXY, HTTP_PROXY, NO_PROXY`(소문자 변형 포함), `SSL_CERT_FILE, REQUESTS_CA_BUNDLE`만 전달됩니다.

선택적 child 계약과 네 개의 annotation 값까지 검증되면 `tax_prepare_invoice`, `tax_get_invoice_status`, `tax_get_invoice_handoff`도 표시됩니다. owned invoice 준비 도구는 구조화된 사실과 출처를 로컬 프로필 기반으로 준비하고 저장하며, 외부 세금계산서 제공처에 연결하거나 발급하지 않습니다. 홈택스 전달 결과는 준비된 필드 매핑만 제공하고 브라우저를 제어하거나 제출하지 않습니다.

child가 `verify_citations`를 같은 schema·annotation으로 노출하면 `tax_verify_citations`(인용 검증 게이트: 답변 초안 속 조문·문서번호가 국가법령정보센터에 실제로 있는지 확인)도 표시됩니다. `tax_get_law_article`의 `as_of`·`include_addenda`와 `tax_plan_work`의 `include_calc_crosscheck`, 여러 도구의 `detail`은 child schema가 그 속성을 지원할 때만 전달됩니다. 이전 child에서는 기존 도구가 그대로 동작하고, `as_of`가 `null`이거나 `include_addenda`·`include_calc_crosscheck`가 `false`이거나 `detail`이 `full`이면 빼고 전달하며, 그 밖의 허용된 값은 `TAX_DOMAIN_OPTION_UNSUPPORTED`로 거부합니다(조용히 무시하지 않음). 도구에 없는 칸은 이 서버가 도메인을 부르기 전에 거부합니다. `as_off`처럼 잘못 적은 이름을 버리고 날짜 없이 조회하지 않기 위해서입니다([소비자 연동 안내](CONSUMER_CONTRACT.md#결과-읽기)). `tax_verify_citations`의 `citations`는 항목 안쪽의 없는 칸도 거부합니다. `detail: null`은 새 child와 이전 child 모두에서 입력 오류입니다. 고르지 않으려면 `detail`을 빼세요.

같은 방식으로 child가 `build_tax_calendar`, `prepare_vat_return_worksheet`를 같은 schema와 읽기 전용·open-world annotation으로 노출하면 `tax_build_tax_calendar`(회사 조건으로 1년치 세무 기한 후보 목록)와 `tax_prepare_vat_return_worksheet`(대사한 매출·매입 행을 부가세 신고서 칸에 매핑하는 작업표, 불공제 후보·카드매입 분리, 세액은 확정이 아닌 초안만, 제출 없음)도 표시됩니다. 두 도구 모두 입력은 불투명 ID만 받고, 기한·칸 번호 규칙 파일이 다루지 않는 연도는 `status=stopped`로 멈추며, `decision_use_allowed`는 항상 false입니다. 이전 child에서는 두 도구가 표시되지 않고 호출하면 `TAX_DOMAIN_TOOL_MISSING`입니다.

### 주제어로 규칙만 짧게 찾기

child가 `search_rules`를 같은 schema와 읽기 전용 annotation(`openWorldHint:false`)으로 노출하면 `tax_search_rules`도 표시됩니다. 업무 내용(`matter`)을 넣지 않고 `접대비 한도` 같은 주제어만으로 규칙을 받을 때 씁니다. 지금 확인한 세무 버전(`64632e3`)에는 있는 도구입니다. 이 도구가 없는 child에서는 나머지 도구만 그대로 보입니다.

| 칸 | 뜻 |
|---|---|
| `status` | `ok`(규칙이 하나라도 있음), `not_found`(없음), `unknown_workflow`(업무 번호가 틀림) |
| `rules[]` | `statement`, `conditions`, `exceptions`, `basis`(법령 이름, 조문, 링크), `effective_date`, `text_checked`, `unverified_parts` |
| `rules[].figures[]` | 규칙에 적힌 금액과 비율. `{"text":"1천200만원","value":12000000,"unit":"원"}`. `110분의 10`처럼 나누어떨어지지 않으면 `value`는 `null`이고 `fraction`에 분수만 있습니다. 기간과 날짜는 없습니다 |
| `rules[].as_of_before_effective_date` | 넣은 기준일이 확인한 조문의 시행일보다 앞이면 `true`. 그때의 조문을 따로 확인하세요 |
| `missing_topics[]` | 규칙이 아직 없다고 알고 있는 주제 |
| `other_workflows[]` | 낱말이 맞는 규칙이 다른 세금에만 있을 때 그 업무. 규칙은 싣지 않습니다 |

`not_found`는 법에 정함이 없다는 뜻이 아닙니다. `applicability`는 항상 `not_determined`이며 우리 경우에 적용되는지는 판단하지 않습니다. 이월결손금처럼 업무를 알면 `workflow_id`도 넣으세요. 같은 낱말이라도 세금마다 규칙이 다릅니다.

### 해석, 판례, 심판 결정 한 건 읽기

child가 `get_tax_interpretation`을 같은 schema와 읽기 전용 annotation으로 노출하면 `tax_get_interpretation`도 표시됩니다. `tax_search_interpretations` 결과의 `source`와 `read_id`를 넣으면 그 한 건의 결론과 본문을 줍니다. 이 도구가 없는 child에서는 `read_id`가 없고 나머지 도구만 그대로 보입니다.

| 칸 | 뜻 |
|---|---|
| `conclusion` | 결론으로 볼 부분. `name_ko`(판결요지, 주문, 회답, 요지, 회신 가운데 하나), `text`(1,500자까지), `truncated`. 결론만 따로 적힌 부분이 없으면 `null` |
| `sections[]` | 부분별 글. `name_ko`, `text`(4,000자까지), `truncated`, `total_chars` |
| `source_link` | 원문 주소. 원천이 그런 자료가 없다고 답하면(`not_found`) 붙지 않습니다 |
| `code: body_not_provided` | 원천이 본문을 주지 않음. 결론이 없다는 뜻이 아니니 `source_link`로 안내합니다 |

`tax_search_interpretations` 결과의 `read_id`가 `null`이면 본문을 읽을 수 없으니 `detail_link`로 안내합니다. 행정규칙과, `data_source`가 `국세법령정보시스템`인 판례가 그렇습니다. 그 판례의 번호(`id`)를 넣으면 원천이 일치하는 판례가 없다고 답해 `not_found`가 됩니다. 판례가 없다는 뜻이 아닙니다.

판례, 심판 결정, 행정안전부 해석은 국가법령정보센터 API로, 국세청과 재정경제부 해석은 국세법령정보시스템의 공개 화면이 쓰는 주소로 물을 때마다 읽고 저장하지 않습니다. 그 사이트에서 글을 옮겨 실어도 되는지 밝힌 조건을 찾지 못해, 여러 사람에게 여는 HTTP 서버에서는 국세청과 재정경제부 해석의 본문을 주지 않습니다.

### 조세심판에서 비슷한 사례 찾기

child가 `search_tribunal_cases`를 노출하면(domain-tax `41f6404`부터) `tax_search_tribunal_cases`도 표시됩니다. 도메인이 저장해 둔 법인세 조세심판 결정례에서 찾으므로 인증키가 필요 없습니다.

| 입력 | 뜻 |
|---|---|
| `query` | 쟁점의 낱말. 띄어 쓰면 모두 들어 있는 결정만 |
| `article` | 법령과 조문. 예: `법인세법 제52조` |
| `similar_to` | 결과에 있는 `id`. 같은 조문을 다룬 결정을 말이 많이 겹치는 순서로 |
| `result`, `from_year` | 결과(취소, 경정, 재조사, 기각, 각하)와 의결한 해로 좁히기 |

- `results`와 `by_year`는 조건에 맞는 모든 결정을 센 것입니다. `result`로 좁혀도 바뀌지 않습니다.
- 공개된 결정만 센 것이라 **이길 가능성이 아닙니다**. `about.complete_from`은 결정을 담기 시작한 해, `about.checked_on`은 마지막으로 확인한 날입니다.
- 받아들인 처분이 증여세나 부가가치세처럼 다른 세목뿐인 결정은 `results`에서 `다른 세목만 인용`으로 따로 셉니다. 그 세목은 결정의 `won_other_tax`에 나옵니다.
- `basis_ko`는 무엇을 센 것인지입니다. 조문으로 찾은 수와 낱말로 찾은 수는 다릅니다. 예: `법인세법 제52조`는 763건, "부당행위계산"은 437건.
- `rest`가 있으면 나머지 청구는 기각되거나 각하된 것입니다. 이유 전문은 `tax_get_interpretation`에 `source: tribunal_decision`과 `id`를 넣어 읽습니다.

### 국고보조금등 손금산입 점검

child가 `check_subsidy_deduction`, `check_subsidy_addback`을 같은 schema와 읽기 전용 annotation(`openWorldHint:false`)으로 노출하면 `tax_check_subsidy_deduction`, `tax_check_subsidy_addback`도 표시됩니다. 둘 다 초안 도구라 `AGENTLINK_TOOLSET=all`일 때만 보입니다. 법인세법 제36조의 요건을 하나씩 확인하며, **전문가 검토 전**입니다.

| 도구 | 보는 것 |
|---|---|
| `tax_check_subsidy_deduction` | 손금산입 요건, 손금산입액, 계정, 사용 기한, 효과 |
| `tax_check_subsidy_addback` | 손금산입한 뒤 감가상각, 처분, 기한 안 미사용, 폐업 때 익금에 넣을 금액 |

**묻고 답하는 순서**

1. 아는 값만 넣어 부릅니다. 모든 칸이 선택이고, 모르는 값은 비웁니다. 이름이나 주민등록번호는 넣지 않습니다.
2. 답에 `next_question`(`field`, `question`, 고를 수 있는 `choices`)이 있으면 `status`와 상관없이 사용자에게 묻습니다. `eligible`이어도 금액 칸이 비어 `deduction.amount`가 `null`이고 금액을 묻는 물음이 올 수 있습니다.
3. 받은 답을 그 `field`에 더해, 앞에서 넣은 값과 함께 다시 부릅니다. `next_question`이 없어질 때까지 되풀이합니다.

**결과 읽기**

| 값 | 뜻 |
|---|---|
| `requirements[].answer` | 요건마다 `충족`, `미충족`, `모름`. 근거 조문은 `basis`, 조문 링크는 `sources[]` |
| `conclusion` | `eligible`(요건 충족), `not_eligible`(미충족), `need_information`(더 알아야 함), `interpretation_needed`(조문만으로 정해지지 않아 해석 확인이 필요), `out_of_scope`(확인하지 않는 범위) |
| `status: needs_information` | `next_question`이 있으면 물어 더 채웁니다. 없으면 다시 부르지 말고, `conclusion`이 `interpretation_needed`처럼 더 물어도 정해지지 않는다는 것을 알립니다 |
| `status: blocked` | 결론을 내지 않고 멈춤. 까닭은 `answer`에 있습니다. **기다려야 함**(예: 자산으로 받아 아직 취득 전이고, 쓸 계획이 있으며, 받은 사업연도가 끝나지 않은 경우)일 수도, 확인하지 않는 범위(예: 2019-01-01 전에 시작한 사업연도, 합병·분할 승계의 일부)일 수도 있습니다 |

`모름`은 `미충족`이 아닙니다. 결론에 필요한 값이 하나라도 모름이면 결론과 금액을 내지 않습니다. 이미 미충족이 확실하면 나머지는 묻지 않지만, 결론에 필요하지 않은 물음이 하나 더 나올 수 있습니다.

회계처리(이연법인세 포함)와 기부금 손금 한도는 다루지 않습니다. 2019-01-01 전에 시작한 사업연도는 확인하지 않습니다.

### 주제를 골라 계산하고 확인하기

child가 `calculate_tax`와 `check_tax_requirements`를 노출하면(domain-tax `d3e3466`부터) `tax_calculate_tax`와 `tax_check_tax_requirements`도 표시됩니다. 초안 도구라 `AGENTLINK_TOOLSET=all`일 때만 보이며, **전문가 검토 전**입니다. 새 세목은 도구를 늘리지 않고 `topic`의 값으로 더합니다. 아래 주제 25개는 `806ae27`부터 모두 답합니다. `d3e3466`은 앞쪽 7개(`entertainment`부터 `loss_carryforward`까지와 `bad_debt_write_off`)만 알아, 이 서버와 입력 형식이 달라 이 두 도구가 보이지 않습니다.

| 도구 | `topic` | 물을 값이 나오는 칸 |
|---|---|---|
| `tax_calculate_tax` | `entertainment`(접대비), `depreciation`(감가상각), `bad_debt_allowance`(대손충당금), `donation`(기부금), `retirement`(퇴직급여), `loss_carryforward`(이월결손금), `tax_deadline`(불복·경정청구·과세전적부심사의 마지막 날), `unlisted_stock_value`(비상장주식의 보충적 평가), `estate_gift_filing`(상속세·증여세 신고기한), `vat_deemed_input`(부가가치세 의제매입세액), `vat_common_input`(공통매입세액 안분) | `questions`, `next_question` |
| `tax_check_tax_requirements` | `bad_debt_write_off`(대손금 손금산입), `treasury_shares`(자기주식 처분손익의 익금·손금 불산입, `f0ada68`부터), `rnd_credit`(연구·인력개발비 세액공제), `employment_credit`(통합고용세액공제), `employment_credit_followup`(2024·2025년 통합고용세액공제의 추가공제와 추징), `startup_reduction`(창업중소기업 세액감면), `credit_asset_disposal`(공제받은 투자자산의 처분과 추징), `amended_claim`(경정청구), `tax_appeal`(이의신청·심사청구·심판청구), `pre_assessment_review`(과세전적부심사), `tax_audit_procedure`(세무조사 절차), `stock_valuation_method`(상속·증여 주식의 평가방법과 할증), `business_succession_deduction`(가업상속공제), `business_succession_followup`(가업상속공제의 사후관리), `business_succession_gift`(가업승계 증여세 과세특례), `business_succession_gift_followup`(가업승계 증여특례의 사후관리), `public_interest_corporation`(공익법인의 의무) | `ask`. 결론은 `conclusion.answer`이고, 모르는 요건이 있으면 `unknown` |

- 처음에는 `topic`만 넣어 부르고, 나온 칸 이름 그대로 `facts`에 채워 다시 부릅니다. 주제에 없는 칸을 넣으면 `status: invalid_input`과 쓸 수 있는 칸이 나옵니다.
- `needs_information`은 정상이 아닙니다. 모르는 값을 지어내거나 0으로 채우지 마세요.
- 딜 업무에서 비상장주식을 상속세 및 증여세법으로 평가할 때도 산식을 새로 만들지 말고 `unlisted_stock_value`를 부르세요.
- 넣은 사실이 맞는지, 다른 세무조정과 이연법인세가 어떻게 되는지는 정하지 않습니다. 정하지 않는 것은 결과의 `not_decided`에 나옵니다.

### 통합투자세액공제 점검

child가 `check_investment_credit`을 같은 schema와 읽기 전용 annotation(`openWorldHint:false`)으로 노출하면 `tax_check_investment_credit`도 표시됩니다. 초안 도구라 `AGENTLINK_TOOLSET=all`일 때만 보입니다. 조세특례제한법 제24조의 요건 11가지와 기본공제액을 확인하며, **전문가 검토 전**입니다.

묻고 답하는 순서와 `requirements[].answer`, `conclusion`, `status`를 읽는 법은 [국고보조금등 손금산입 점검](#국고보조금등-손금산입-점검)과 같습니다. 다른 점은 다음과 같습니다.

| 값 | 뜻 |
|---|---|
| `credit.rate_percent`, `credit.rate_basis` | 기본공제율과 그 근거 조문. 요건을 모두 채웠을 때만 나옵니다 |
| `credit.base_krw`, `credit.krw` | 공제 대상 투자금액과 기본공제액(원). 금액을 모르거나 정할 수 없으면 `null` |
| `credit.note` | 공제율이나 금액을 내지 않은 까닭 |
| `not_decided` | 이 도구가 정하지 않는 것 |

- **2025-01-01부터 2026-12-31 사이에 개시한 과세연도만** 답합니다. 2027-01-01 이후 개시하는 과세연도는 공제율이 투자지역에 따라 달라지도록 법이 바뀌었고, 지역을 나누는 시행령을 대조하지 못해 `status: blocked`로 멈춥니다. 2026년까지의 공제율을 그대로 쓰지 마세요.
- 신성장·원천기술과 국가전략기술 시설은 요건만 답하고 공제율과 금액은 내지 않습니다.
- 추가공제, 최저한세, 농어촌특별세, 사후관리 추징액, 회계처리는 다루지 않습니다.
- 유권해석과 판례는 찾아 대조하지 않았습니다.

### 회사 세무 달력의 휴업·폐업·변경 입력

`tax_build_tax_calendar`의 `profile`에는 `has_closure_or_change_in_year`(참/거짓, 선택)를 넣을 수 있습니다. 그해에 휴업·폐업·사업연도 변경·과세유형 전환이 있었는지에 대한 사용자의 답입니다. 도구가 확인한 사실은 아닙니다.

| 값 | 뜻 | 결과 |
|---|---|---|
| `true` | 올해 폐업·사업 변경이 있음 | 달력은 그 변경을 반영하지 않습니다. 변경 종류와 날짜를 묻는 질문(`closure_or_change_details`)이 열려 있습니다. |
| `false` | 없음(사용자가 확인함) | 휴업·폐업·변경 확인 질문(`closure_or_change`)이 닫힙니다. |
| 생략 | 모름 | 확인 질문(`closure_or_change`)이 열립니다. |

아직 모르면 `false`로 넣지 말고 생략하세요. 기한 후보는 세 경우 모두 같습니다. 숫자(`0`, `1`)나 문자열(`"no"`)은 `status: "invalid_input"`, `code: "invalid_profile"`로 거부됩니다. 다른 확인 질문이 남아 있거나 그해 공휴일 자료가 없으면(예: 공휴일 조회를 못 한 오프라인 환경) `false`를 넣어도 최상위 `status`는 `needs_information`입니다.

### 부가세 작업표의 증빙 입력

`tax_prepare_vat_return_worksheet`의 `request.evidence` 항목은 엄격하게 읽습니다. 값은 `true`/`false`, 상태 문자열, `{ "status": ..., "value": ... }`(`value`는 생략 가능) 중 하나입니다.

- 보유로 셉니다: `true`, `"provided"`, `"verified"`, `{ "status": "provided" }`, `{ "status": "verified", "value": true }`
- 보유가 아닙니다(자료 요청이 열리고 `ok`가 아님): `"missing"`, `"unverified"`, `"conflict"`, `"unknown"`, `"not_applicable"`, `false`, `null`
- 입력 오류입니다(`status: "invalid_input"`, `code: "invalid_evidence"`):
  - 숫자(`0`, `1`)와 모르는 문자열(`"yes"` 등)
  - `value`가 `true`/`false`가 아닌 상태. 숫자(`{ "status": "verified", "value": 0 }`)와 문자열(`{ "status": "provided", "value": "no" }`, `"없음"`, `"파일A"` 등)은 상태와 상관없이 거부됩니다.
  - 있다는 상태와 없다는 값이 함께 온 항목(`{ "status": "provided", "value": false }`, `{ "status": "verified", "value": false }`)

`value`는 자료가 있는지만 나타내므로 `true`/`false`만 씁니다. 파일 이름이나 건수를 넣지 마세요. 자료가 없으면 `false`나 `"missing"`을 넣고, 아직 모르면 항목을 생략하세요.

결과의 `evidence_status`에 항목별로 어떻게 읽었는지(`state`, `label_ko`)가 붙습니다.

### 도구 설명에서 옮긴 공통 규칙

도구 설명은 언제 쓰는지, 예시 질문, 꼭 필요한 입력, 하지 않는 것만 짧게 적습니다(도구마다 300자 이하). 칸 이름과 고를 수 있는 값은 입력 설명에, 그 밖의 자세한 규칙은 이 문서에 있습니다. 세무 도구의 원천징수 계산 범위 전체와 공통 안내문도 설명에서 빼고 이 절로 옮겼습니다. 결과는 모두 세무사 검토 전 초안이며 신고·납부를 대신하지 않습니다. 입력에 이름이나 주민등록번호를 넣지 마세요. 설명이 다시 길어지면 `tests/consumer/description-budget.test.mjs`가 실패합니다.

| 규칙 | 볼 곳 |
|---|---|
| `payee_id`·`recipient_id`에 받는 모양과 거부하는 모양 | 아래 [기준이 된 세무 도메인 버전](#기준이-된-세무-도메인-버전)의 `db38794` 표. 세 도구의 입력 설명에는 `r-001` 같은 내부 번호로 적으라는 말만 있습니다 |
| 상태 읽는 법 | 같은 절의 표. `stopped`, `partial`, `needs_information`, `not_found`는 문제가 없다는 뜻이 아닙니다. `result_state`가 있으면 그것부터 읽습니다 |
| 원천징수 계산의 범위 | 바로 아래 |
| 서식 칸별 안내(`tax_get_form_field_tips`)가 되는 서식 | 원천징수이행상황신고서, 반기별 납부 승인 신청서, 간이지급명세서. 결과의 세 층(공식 작성 방법, 실무 요령, 안내 자료)은 섞지 않습니다 |
| 소득 자료 묶음(`tax_create_draft_bundle`) | 사용자가 짝지은 소득 자료와 장부 줄을 나란히 놓고, 이미 걷힌 경비와 미리 낸 세금을 옮겨 적습니다. 소득 금액을 자료끼리 더하거나 세액 계산에 쓰지 않습니다 |
| 예시(`examples`) | 입력 설명의 예시는 지어낸 값입니다. 번호, 날짜, 금액을 그대로 보내지 마세요 |

**계산하는 경우**

- 계속·반복하는 독립 강의 지급의 `business_lecture`, 일시적인 강의 지급의 `other_lecture`, 열 가지로 한정한 계속적 독립 인적용역 지급의 `business_personal_service`, 그리고 세 가지로 한정한 일시적 기타 인적용역 지급의 `other_personal_service`에 대해 완전한 사용자 사실과 대조된 현행 법령 근거가 있을 때만 지급별 계산을 제공합니다.
- 계산을 위해 `include_evidence=true`가 필요하며, 그 외 유형·불완전한 사실·근거 미확인 상태에서는 금액을 제시하지 않습니다.
- 일반 프리랜서 활동 전체를 이 유형으로 분류하지 않습니다.
- 전체 사안의 적용 여부는 `not_determined`이고 최종 신고 판단이나 제출을 대행하지 않습니다.
- 입력한 실제 `withheld_amount`는 계산 결과와 별도 값으로 유지됩니다.

**2027년 이후 지급하는 사업소득**

- 2027-01-01 이후 지급하는 `business_lecture`와 `business_personal_service`는 지급 사실에 세율 구분 `business_rate_category`도 있어야 계산합니다. 값의 뜻은 아래 [기준이 된 세무 도메인 버전](#기준이-된-세무-도메인-버전)을 보세요.
- `general`(일반)은 사용자가 확인한 때만 넣고 짐작해서 채우지 않습니다.

**일시적 기타 인적용역(`other_personal_service`) 세 유형**

- `other_personal_service`는 사용자가 유형과 아래의 세부 조건을 모두 확인한 경우에만 검토합니다.
- `manuscript_fee`는 문예·학술·미술·음악·사진 창작품의 원작자에게 지급하는 소득세법 제21조 제1항 제15호 가목의 원고료이며, 법률상 포함되는 삽화와 창작품·고전의 번역은 포함하지만 인세인 나목이나 창작품 판매 등 다목의 대가는 포함하지 않습니다.
- `expert_advisory`는 제19호 다목의 전문지식 또는 특별한 기능을 가진 사람이 그 지식·기능을 활용해 일시적으로 제공하고 보수를 받는 용역이며, 제15호부터 제17호까지의 용역이나 전문직업·계속 사업 수입은 포함하지 않습니다.
- `broadcast_commentary`는 제19호 나목의 라디오·텔레비전 방송 등 방송 매체를 통한 일시적인 해설·계몽·연기 심사 용역이며, 일반 위원회 심사·온라인 콘텐츠·공연·자문은 포함하지 않습니다.
- 세 유형 모두 이자·배당·사업·근로·연금·퇴직·양도소득, 전문직업 또는 계속 사업의 수입, 인세·라이선스·권리 사용·양도 대가 및 그러한 대가와 분리할 수 없는 혼합 지급이 아니라고 사용자가 확인해야 합니다.
- 한 번 지급됐다는 사실만으로 기타소득으로 자동 분류하지 않습니다.
- 이 확인은 사용자 진술이며 검증된 법률 분류가 아닙니다.

**기타소득의 실제 필요경비**

- 지원하는 기타소득 유형은 법령상 60% 표준 필요경비를 넘는 실제 필요경비도 반영할 수 있습니다.
- 사용자가 이번 지급의 해당 과세기간 수입에 대응하는 통상적·공제 가능한 필요경비의 총액(원 단위 정수)을 입력하고, 총액은 60% 표준액을 넘어야 하며 총수입보다 커도 기존 1,000,000,000,000,000원 상한까지 입력할 수 있고, 지급자가 확인할 수 있는 기록을 갖추었다고 확인한 경우에만 계산합니다.
- 이는 검증되지 않은 사용자 진술이며 기록을 확인하거나 인증하지 않습니다.
- 배분, 감가상각, 법정 한도, 시기, 중복 공제 또는 환급·제3자 부담 여부는 별도 검토가 필요합니다.
- 계산된 actual 행은 `expense_method=actual`로 표시하고 `expense_amount`에 실제 필요경비 총액을 담으며, 실제 금액이므로 `expense_rate`는 `null`입니다.
- 총수입 초과분은 `expense_excess_amount`에 따로 표시합니다.
- 필요경비가 지급액을 넘으면 지급 건별 기타소득 차액은 음수 `income_amount`로 보존하고, 해당 지급의 원천징수 계산용 과세표준과 원천징수액은 0원, 순지급액은 지급액으로 표시합니다.
- 이 결과는 지급 한 건의 원천징수 계산이며 연간 기타소득 합산, 다른 소득과의 상계, 결손금 이월 또는 환급을 계산하거나 그 자격을 결정하지 않습니다.

**계속적 인적용역(`business_personal_service`) 열 유형**

- 기존 인적용역 하위 유형은 저술 용역(`authorship`), 도안 용역(`artwork_design`), 삽화 용역(`illustration`), 작곡 용역(`composition`), 성우 용역(`voice_acting`), 연예에 관한 연출 용역(`entertainment_direction`), 연예에 관한 촬영 용역(`entertainment_filming`), 교정 용역(`proofreading`), 번역 용역(`translation`), 속기 용역(`shorthand`)입니다.
- 인적용역 계산은 거주 개인이 국내에서 계속·독립적으로 제공한 선택 유형의 용역이고, 고용관계가 없으며 사업용 물적 시설을 갖추지 않고 근로자를 고용하지 않으며 고용 외의 형태로 해당 용역의 주된 업무에 대해 타인의 노무 등을 제공받지 않고 특별 세금 처리가 없으며 지급이 완결된 경우만 검토합니다.

### 기준이 된 세무 도메인 버전

도구 정의는 세무 도메인 `f0ada68`(Core `agentlink-processing` 0.11.24, [agentlink-platform-core](https://github.com/capitalparser/agentlink-platform-core) `8596d6f`)과 실제 stdio로 연결해 확인했습니다(`npm run test:integration`, 33개 도구). 바로 앞 기준 `f2ce3f0`과는 `tax_check_tax_requirements`의 주제에 `treasury_shares`(자기주식 처분손익)가 더해졌습니다. 그 앞 기준 `95effcf`와는 `tax_calculate_tax`의 주제에 `vat_deemed_input`, `vat_common_input`이 더해지고 지방세 규칙이 2027년 시행 조문으로 바뀌었습니다. 그보다 앞 판의 세무를 설치한 채 이 서버를 쓰면 주제 목록이 맞지 않아 이 도구가 가려질 수 있으니 세무도 함께 설치합니다. 그 앞 기준 `cf77f19`와는 도구의 이름, 인자, 설명이 같고, 원천징수 규칙 4개가 조문을 인용하는 형식으로 바뀌고 인사노무 규칙과 이어졌습니다. 그 앞 기준 `af7721c`와는 도구의 이름, 인자, 설명이 같고, 연구개발, 보조금, 인사노무 규칙으로 가는 연결이 더해졌습니다. 그 앞 기준 `071c021`과는 도구의 이름, 인자, 설명이 같고, 국내사업장(고정사업장) 규칙이 늘고 조세조약으로 찾을 때 원천징수 규칙만 나오던 것을 고쳤습니다. 그 앞 기준 `3f9d125`와는 도구의 이름, 인자, 설명이 같고, `tax_search_rules`가 찾는 규칙에 지방세 14개와 국제조세 11개가 늘었습니다(계산과 요건 확인은 없음). 새 형식의 규칙에는 다른 분야의 규칙을 가리키는 `links`가 붙습니다. 나라별 조세조약의 세율은 담지 않았습니다. 그 앞 기준 `71bc508`와는 도구의 이름, 인자, 설명이 같고, 심판례 답에 `won_other_tax`와 `basis_ko`가 더해졌습니다. 그 앞 기준 `793f674`와는 도구의 이름, 인자, 설명이 같고, 조세심판 결정례가 2012년부터로 늘었습니다. 그 앞 기준 `41f6404`와는 도구의 이름, 인자, 설명이 같고, 상법처럼 이름이 짧은 법령을 찾지 못하던 것만 고쳤습니다. `41f6404`는 `806ae27`에 [조세심판에서 비슷한 사례를 찾는 도구](#조세심판에서-비슷한-사례-찾기)가 더해진 판입니다. `806ae27`은 `d3e3466`과 계산·요건 확인 도구의 `topic` 값만 다릅니다. `d3e3466`은 `abffb7e`에 [주제를 골라 계산하고 확인하는 도구](#주제를-골라-계산하고-확인하기) 2개가 더해졌고 나머지 도구의 이름과 인자는 같습니다. `abffb7e`는 `c800191`에 `get_tax_interpretation`이 더해졌고 나머지 도구의 이름과 인자는 같습니다. `c800191`은 `59ce409`(Core 0.11.8)과 도구 이름, 인자, 설명이 같습니다. `tax_search_rules`의 규칙마다 닿는 회계 주제(`accounting_topics`)와 업무 주제(`work_topics`)가 붙고, 검색어 `accounting:<주제>`, `work:<주제>`, `work:<업무>`로 이어진 규칙만 찾습니다([규칙이 닿는 주제](CONSUMER_CONTRACT.md#규칙이-닿는-주제)). `tax_check_subsidy_deduction` 결과에는 [조문 사이의 관계](CONSUMER_CONTRACT.md#조문-사이의-관계)가 붙습니다. `64632e3`(Core 0.11.6)과도 도구 이름과 인자가 같습니다. 그 앞 기준 `33cc7d5`와 비교하면 [통합투자세액공제 점검 도구](#통합투자세액공제-점검)가 더해졌고, 이 서버에 보이는 나머지 도구의 이름과 인자는 같습니다. 결과 내용의 차이는 이 서버에서 따로 비교하지 않았습니다.

`33cc7d5`를 연결해도 나머지 28개 도구가 그대로 동작하지만, 통합투자세액공제 점검 도구는 보이지 않습니다.

`33cc7d5`는 그 앞 기준 `a46f56c`와 비교하면 [국고보조금등 손금산입 점검 도구 2개](#국고보조금등-손금산입-점검)가 더해졌고, 이 서버에 보이는 나머지 도구의 이름과 인자는 같습니다.

`a46f56c`를 연결해도 나머지 26개 도구가 그대로 동작하지만, 두 점검 도구는 보이지 않습니다.

`a46f56c`는 그 앞 기준 `2bc769a`와 비교하면 `tax_search_rules`가 더해졌고, 이 서버에 보이는 나머지 도구의 이름과 인자는 같습니다.

`2bc769a`를 연결해도 나머지 25개 도구가 그대로 동작하지만, `tax_search_rules`는 보이지 않습니다.

`2bc769a`는 그 앞 기준 `f54bf29`와 도구 이름, 도구 인자, 계산은 같고, 달라진 점은 다음과 같습니다.

- `tax_plan_work`가 근거로 붙이는 조문(`legal_evidence`)과 계산 근거 대조도 **오늘 시행 중인 조문**을 씁니다. 전에는 공포일 기준 조문이라 아직 시행 전인 조항이 섞일 수 있었습니다.
- 규칙이 인용한 조문도 시행일 기준으로 다시 대조했습니다. 규칙 안내에 나오는 시행일과 확인한 날이 바뀝니다. 예를 들어 소득세법은 2026년 7월 1일 시행본입니다. 규칙 문장은 그대로입니다.

`f54bf29`를 연결해도 25개 도구가 그대로 동작하지만, `tax_plan_work`의 근거 조문은 공포일 기준입니다.

`f54bf29`는 그 앞 기준 `26eaacb`과 도구 이름, 도구 인자 이름, 계산은 같고, 달라진 점은 다음과 같습니다.

- `tax_get_law_article`에서 `as_of`와 `lookup_basis`를 모두 빼면 **오늘 시행 중인 조문**이 나옵니다. 전에는 공포일 기준 조문이었는데, 국가법령정보센터가 이 기준으로는 이미 시행된 개정이 빠진 조문을 줄 때가 있습니다. 예를 들어 부가가치세법 제60조의 가공 세금계산서 가산세가 4퍼센트가 아니라 3퍼센트로 나왔습니다.
- `lookup_basis`를 적으면 전과 같습니다. 새 기본 결과에는 `text_check_draft`가 없습니다.

`26eaacb`을 연결해도 25개 도구가 그대로 동작하지만, 날짜를 빼면 공포일 기준 조문이 나옵니다. 이때는 `as_of`에 오늘 날짜를 넣으세요.

`26eaacb`은 그 앞 기준 `861e8f8`과 도구 이름, 도구 인자, 계산은 같고, 달라진 점은 다음과 같습니다.

- 현금매출명세서를 물으면 대상 업종(예식장업, 부동산중개업, 병원과 의원, 미디어콘텐츠창작업, 변호사업·세무사업 등)을 함께 알려 줍니다. 미디어콘텐츠창작업은 2026년 4월 1일 이후 신고하는 경우부터입니다.
- 부가가치세법 제55조와 제60조는 2026년 1월 1일 시행된 개정까지 담은 원문으로 다시 대조했습니다.

`861e8f8`을 연결해도 25개 도구가 그대로 동작하지만, 위의 대상 업종은 나오지 않습니다.

`861e8f8`은 그 앞 기준 `6e90318`과 도구 이름, 도구 인자, 계산은 같고, 달라진 점은 다음과 같습니다.

- `tax_answer_practitioner_question`이 답할 수 있는 질문이 늘었습니다. 부가세는 직원 회식비, 간이과세자에게 받은 영수증, 늦게 받은 세금계산서, 신용카드 결제, 폐업 때 남은 재고, 수출 영세율, 받지 못한 외상값입니다. 종합소득세는 추계신고와 여러 소득의 합산 신고입니다. 법인세는 처음으로 규칙이 생겨 법인세비용, 접대비 한도, 감가상각비 한도, 이월결손금을 안내합니다.
- 규칙 문장은 조문을 그대로 옮긴 것이고, 조건과 예외는 풀어 쓴 설명으로 사람이 확인하기 전입니다. 확인하지 않은 시행령과 부칙은 답에 적혀 나옵니다. 한도나 세액은 계산하지 않습니다.
- 세율, 소득공제, 의제매입세액처럼 규칙이 아직 없는 주제는 전처럼 "아직 없다"고 알립니다.

`6e90318`을 연결해도 25개 도구가 그대로 동작하지만, 위 질문에는 규칙이 없다고 답합니다.

`6e90318`은 그 앞 기준 `14c9f73`과 도구 이름, 도구 인자, 계산은 같고, 달라진 점은 다음과 같습니다.

- `tax_route_question`이 "프리랜서에게 돈 줄 때"처럼 일상 말로 물어도 맞는 업무를 더 잘 찾습니다.
- `tax_answer_practitioner_question`에 질문을 넣으면 그 업무의 규칙 가운데 질문에 맞는 것을 조건, 예외, 근거 조문, 시행일과 함께 보여 줍니다. 낱말로 고른 것이며, 이 사안에 적용되는지는 정하지 않습니다.
- 규칙 답에 근거 조문으로 바로 가는 국가법령정보센터 링크가 붙습니다.
- 규칙이 인용한 조문이 이미 공포된 개정으로 곧 바뀌면 시행일과 달라지는 점을 함께 알립니다. 지금은 소득세법 5건이며 사람이 원문과 대조하기 전입니다. 안내가 없다고 해서 개정이 없다는 뜻은 아닙니다. 계산과 기한에는 반영하지 않습니다.

`14c9f73`을 연결해도 25개 도구가 그대로 동작하지만, 위의 안내는 나오지 않습니다.

`14c9f73`은 그 앞 기준 `aefe8db`와 도구 이름과 도구 인자는 같고, 달라진 점은 다음과 같습니다.

- `tax_prepare_vat_return_worksheet` 결과에 낼(돌려받을) 부가세 초안과 전자세금계산서 가산세 후보가 더해졌습니다. 초안에 넣지 않은 항목은 0원으로 보지 않고 따로 알려 줍니다. 가산세 후보는 초안에 저절로 더하지 않습니다.
- `tax_create_draft_bundle`의 법인세 초안은 당기순이익과 세무조정을 함께 넣으면 소득금액과 과세표준 초안도 냅니다. 한도, 세율, 세액은 계산하지 않습니다. 넣지 않으면 결과가 전과 같습니다.
- `tax_answer_practitioner_question`은 부가세 매입세액 공제 질문과 종합소득세 장부·성실신고 질문에 관련 규칙과 확인할 점을 먼저 답합니다. 이 거래가 공제되는지는 정하지 않습니다.
- 위 초안들은 **확정된 세액이 아닙니다.** 부가세 산식의 조문은 사람이 원문과 대조하기 전이고, 결과는 `decision_use_allowed: false`입니다. 이 서버는 이 표시를 고치지 않고 그대로 전달하니, 금액을 보여 줄 때 결론에 든 "초안" 안내를 함께 보여 주세요.

`aefe8db`를 연결해도 25개 도구가 그대로 동작하지만, 위의 초안과 답변은 나오지 않습니다.

`aefe8db`는 그 앞 기준 `61edf54`와 도구 이름, 인자, 계산은 같고, 달라진 점은 다음과 같습니다.

- 도메인도 도구에 없는 칸을 스스로 거부합니다. 이 서버가 먼저 거부하므로 이 서버를 거친 호출은 달라지지 않습니다.
- 시행일을 오늘(한국 날짜)과 비교해, 아직 시행 전인 조문이거나 지금은 바뀐 예전 판이면 결론에서 알려 줍니다. 이 버전에서는 `tax_get_law_article`에서 `as_of`를 빼면 공포일 기준으로 고르므로 시행 전 조문이 나올 수 있습니다.
- 넣은 조건을 결과의 일부에만 적용했으면 결론에서 알려 줍니다. 예를 들어 `tax_verify_citations`의 `as_of`는 조문에만 쓰이고 해석, 심판, 판결 번호에는 쓰이지 않습니다.
- `tax_verify_citations`의 `as_of`가 달력에 없는 날짜이면 번호만 확인할 때도 `invalid_input`입니다.
- 필요할 때만 붙는 결과 칸이 몇 개 늘었습니다. 이 서버는 고치지 않고 그대로 전달합니다. 모르는 칸이 있다고 실패로 처리하지 마세요.

`61edf54`를 연결해도 25개 도구가 그대로 동작하지만, 위의 날짜 안내는 나오지 않습니다. `61edf54`는 `8388670`과 비교하면 `answer_practitioner_question`과 세금계산서 준비 도구를 뺀 모든 도구에 선택 입력 `detail`이 더해졌고, 계산과 날짜 한도는 같습니다. 결과 맨 앞의 한국어 결론 `answer`와 `detail`(`full` 기본값, `summary`)은 [소비자 연동 안내](CONSUMER_CONTRACT.md#결론answer과-짧은-결과detail)를 보세요. 이전 기준 `8388670`에서 달라진 점은 다음과 같습니다.

- 2027-01-01 이후 지급하는 사업소득은 지급 사실에 세율 구분 `business_rate_category`가 필요합니다. 사용자가 `general`(일반)로 확인한 때만 국세 2%로 계산하고, 없거나 `unknown`이면 금액 없이 질문하며, 나머지 구분은 계산하지 않고 멈춥니다. 세율은 용역 제공일이 아니라 지급일로 정합니다. 2026-12-31까지 지급분은 이 값 없이 3%입니다.
- 기타소득 과세최저한(건별 5만원 이하)의 근거 위치가 소득세법 제84조 제4호에서 제3호로 바뀌었습니다. 지금 시행 중인 본문의 호 번호에 맞춘 것이고 금액 기준은 같습니다.

그 전 기준 `2b6faab`(Core 0.11.6)도 도구 이름·인자·출력 키가 `db38794`(Core 0.11.5)와 같았습니다. `2b6faab`에서 달라진 점은 다음 두 가지입니다.

- `py-` 급여 참조 안의 숫자 판별을 Core로 옮겼습니다. 0.11.5가 거부하던 참조는 모두 그대로 거부합니다. 숫자 13자리가 이어지는 참조는 달력에 없는 날짜여도 새로 거부합니다(예: `py-6209316237963525`, 실제 발급 참조에서는 아주 드묾). 이미 거부되던 값의 오류 문구에 `PAYROLL_REF_EMBEDDED_*` 코드가 하나 더 붙을 수 있습니다. 이 브리지는 이 문구를 해석하지 않고 그대로 전달하니, 오류 문구를 글자 그대로 비교하는 쪽이 있으면 확인하세요.
- 법정 숫자 출처 URL에 기본이 아닌 포트(`:8443`)가 붙으면 거부합니다. 세무 도메인의 출처는 모두 포트 없는 `www.law.go.kr`이라 결과는 그대로입니다.

그 전 기준 `db38794`에서 바뀐 것은 몇 도구의 최상위 `status`와 `TaxMatter` 안의 사람 ID 규칙입니다. 아래 표의 값은 브리지가 해석하지 않고 그대로 전달합니다.

| 도구 | `db38794`(Core 0.11.5)부터 바뀐 것 |
|---|---|
| `tax_verify_citations` | 최상위 `status`는 `gate`가 `pass`일 때만 `ok`입니다. `blocked`는 `needs_information`, `incomplete`는 `partial`, 인용을 하나도 찾지 못하면(`no_citations`) `not_found`입니다. `gate`·`counts`·`results`는 그대로입니다. `partial`·`not_found`는 "인용에 문제 없음"이 아닙니다 |
| `tax_get_law_article`(`include_addenda: true`) | 이 조문을 언급한 부칙이 0건이면 최상위 `status`가 `partial`이고 `addenda.status`는 `not_found`입니다(찾지 못했다는 뜻이지, 적용할 부칙이 없다고 확인한 것이 아님). 부칙 조회가 실패하면 최상위 `status`가 `stopped`이고 `addenda.status`는 `error`입니다. 두 경우 모두 `parts_status`와 `result_state`가 붙습니다. 부칙을 찾았거나 `include_addenda`를 쓰지 않으면 전처럼 `ok`입니다 |
| `tax_plan_work`(`include_calc_crosscheck: true`) | `calculation_crosscheck.status`는 비교한 행이 모두 일치할 때만 `ok`입니다. 다른 행이 있으면 `needs_information`, 미검증 행(외부 계산기 호출 실패 등)이 있으면 `partial`, 비교한 행이 없으면 `not_found`, 외부 계산기를 설정하지 않았으면 `disabled`입니다. 이 블록은 계산 행과 작업 `status`를 바꾸지 않습니다 |
| `tax_answer_practitioner_question` | 계산 후보의 `result_state.reading`·`reading_ko` 문구가 바뀌었습니다(키는 같음) |
| `tax_plan_work`, `tax_answer_practitioner_question`, `tax_create_draft_bundle` 입력 | `payee_id`·`recipient_id` 규칙(지금 기준). 받는 값: 영문 접두어 + 숫자(`r-001`, `p1`, `E001`, 새로 `recipient-1`), 영문 접두어 + 구분자 + 숫자가 섞인 16진 8자 이상(`py-e545e86321bae63b`, 새로 `ab-1f3e9c2d`), 무작위 uuid(새로 숫자로 시작하는 것도), 32자 이상 16진 토큰. 거부하는 값: 로마자 이름(`HONG-GILDONG`, `kim_cheolsu`), 새로 이름 + 숫자(`GILDONG7`, `Gildong-7`, `hongkd01`, `kim-1-bae`)와 접두어 뒤의 성(`emp-kim-01`, `recipient-HONG`), 숫자 없는 낱말(`A`, `person-a`, 새로 `ab-deadbeef`), 9자리 이상 이어지는 숫자, 새로 주민등록번호·휴대전화·유선전화 숫자를 품은 `py-` 급여 참조(`py-9001011234567abc`, `py-a01012345678bcde`). 모양만 보는 검사라 성 + 번호(`kim1`, `lee-01`)는 통과하므로 이름을 ID에 넣지 마세요. 주민등록번호·전화번호 모양이 아닌 긴 숫자(계좌번호 모양)를 품은 `py-` 값도 아직 통과합니다 |

| 도구 | `709ccd8`(Core 0.11.4)부터 바뀐 것 |
|---|---|
| `tax_answer_practitioner_question` | 답변 출력에 `result_state`가 붙습니다(계약 `practitioner-answer.v1`은 그대로, 키만 더해짐). 사실이 덜 채워진 답변은 `needs_information`, 멈춘 점검이 있으면 `stopped`입니다. 멈춘 이유가 한 가지면 `stop_kind`가 붙습니다: `update_pending`(규정 행이나 도구의 날짜 범위를 먼저 갱신해야 풀림, 질문에 답해도 같은 결과), `source_unavailable`(법령 원문 조회 실패). 어느 경우도 `ok`로 읽히지 않습니다(`may_read_as_ok=false`). 입력을 고치면 풀리는 지급일 정지(지급일이 기준일보다 뒤 등)는 계산 행 `reason_codes`에 두 번째 코드가 붙고 `needs_information`입니다. `tax_plan_work`의 계획 결과(`WorkResult`)에는 `result_state`가 없고, 지금처럼 `status`·`calculation_status`·`unresolved`를 봅니다(실제 `709ccd8` 호출로 확인) |
| `tax_prepare_vat_return_worksheet` | `result_state.completed_count`, 기한 점검이 멈추면 `uncounted_stop_checks` |
| `tax_plan_work`, `tax_answer_practitioner_question`, `tax_create_draft_bundle` 입력 | `payee_id`·`recipient_id`가 사람 ID 엄격 칸이 됨. 지금 규칙은 위 표(`db38794`)를 보세요 |

사람 ID가 거부되면 값은 오류에 들어가지 않습니다. 실제 응답은 다음과 같습니다.

| 도구 | 응답 |
|---|---|
| `tax_plan_work` | `{"status": "invalid_input", "errors": [{"loc": ["payments", "0", "payee_id"], "type": "value_error", "message": "... like 'r-001' or 'p1' (NAME_SHAPED_ID)"}]}`. 번호를 품은 `py-` 참조는 `"... holds a number shape that may be personal data (PAYROLL_REF_EMBEDDED_RESIDENT_REGISTRATION_NUMBER, ...)"`처럼 종류 코드만 나옵니다(실제 `db38794` 호출로 확인) |
| `tax_answer_practitioner_question` | `{"error": "invalid_input", "field": "matter"}`(브리지가 허용하는 값 없는 비답변) |
| `tax_create_draft_bundle` | `{"error": "invalid_input", "field": "draft", "code": "invalid_schema"}`. 주민등록번호 모양 값은 전처럼 `unsafe_input` |

| 도구 | `97cd97a`(Core 0.11.3)부터 바뀐 결과 |
|---|---|
| `tax_search_law`, `tax_search_interpretations`, `tax_search_forms`, `tax_find_office`, `tax_get_schedule`, `tax_list_practice_cards` | 결과가 0건이면 `status`가 `ok` 대신 `not_found`. 법령·해석·서식 검색 0건에는 `query_scope`(`query-scope.v1`)가 붙음 |
| `tax_list_form_guides`, `tax_get_form_field_tips`(`code`·`query`로 찾을 때) | 0건이면 `status=not_found`, `absence_confirmed=false`, `zero_result_note_ko`. 검색 결과에 `result_count` |
| `tax_build_tax_calendar` | `result_state.completed_count`(끝까지 한 점검 수). 공휴일 자료가 없는 해의 기한 규칙은 빼고 세므로, 그때 상태 라벨에 "끝까지 한 점검 M건(시도 N건)"이 붙음 |

`not_found`는 찾은 결과가 0건이라는 뜻이지, 그런 자료가 없다고 확인했다는 뜻이 아닙니다.

`9580737`은 이전 기준(`4bfb369`, Core 0.11.0)과 비교해 25개 도구의 입력 스키마와 annotation이 같고, `prepare_vat_return_worksheet`의 설명 문구(위 증빙 `value` 규칙)만 바뀌었습니다. `4bfb369`도 그 앞 main(`8c189a6`, Core 0.10.0)과 비교해 `build_tax_calendar`·`prepare_vat_return_worksheet`의 설명 문구만 바뀌었습니다. 그래서 도구 계약과 테스트용 가짜 자식 서버는 그대로 두었습니다.

프로토콜에 맞는 `tools/list`에서 선택 도구(`tax_verify_citations`, `tax_build_tax_calendar`, `tax_prepare_vat_return_worksheet`, 세금계산서 준비 도구 3개)의 schema·annotation 계약이 다르면 그 도구만 숨깁니다. 나머지 기본 도구 22개는 하나라도 없거나 입력 schema가 맞지 않으면 세무 도구 전체를 표시하지 않고, 연결 상태에 `TAX_DOMAIN_TOOL_MISSING`이나 `TAX_DOMAIN_SCHEMA_MISMATCH`를 보여 줍니다. 응답 자체가 MCP 프로토콜 검증에 실패하면 tax 도메인 전체를 fail-closed 처리합니다.

세무 도메인 wheel에는 해당 릴리스의 canonical 레지스트리가 포함됩니다. 지원되는 설치 조합에서는 `AGENTLINK_TAX_REGISTRY`와 source-tree `PYTHONPATH`를 설정하지 않습니다. 휠 설치, MCP 클라이언트 설정, 상태 확인과 실통합 시험은 [세무 전용 설정 안내](TAX_ONLY_SETUP.md)를 참고하세요. 기본 시작은 세무 도메인 도구를 검증하지만 세무 도메인이 없거나 계약이 다르면 상태 도구만 표시합니다.

상위 패키지 설치 때 `PATH`에 추가된 `agentlink-tax-doctor` 실행 파일로 연결, 브리지, 필수 도구, 도메인 상태와 workflow catalog를 확인할 수 있습니다. 이 검사는 자격증명 존재 여부만 확인하며 제공처 호출은 하지 않습니다. `live_provider_status`는 `not_checked`, 신고 상태는 `not_supported`로 반환됩니다.

`tax_create_draft_bundle`은 부가세 매입 내역, 법인세 장부·신고 금액 대사, 소득 자료·장부 대사, 원천세 작성 안내를 검토용 JSON·CSV로 제공합니다. 누락 값과 0원을 구분하고 입력 행·증빙 참조를 유지합니다. 서버에 파일을 저장하지 않으며 세액 확정이나 신고 제출을 수행하지 않습니다. 자세한 입력·설치 검증은 [세무 전용 설정 안내](TAX_ONLY_SETUP.md)를 참고하세요.

기존 세무 도구 (읽기 전용): `tax_route_question`, `tax_health`, `tax_create_draft_bundle`, `tax_list_workflows`, `tax_get_workflow_contract`, `tax_plan_work`, `tax_get_automation_offer`, `tax_list_rule_cards`, `tax_search_law`, `tax_get_law_article`, `tax_check_business_status`, `tax_list_practice_cards`, `tax_list_holidays`, `tax_get_schedule`, `tax_find_office`, `tax_search_interpretations`, `tax_get_tribunal_decision`, `tax_search_forms`, `tax_list_form_guides`, `tax_get_form_field_tips`, `tax_answer_practitioner_question`, `tax_export_rule_cards`. `tax_plan_work`는 선택 인자 `include_evidence`(현행 법령 본문, 해석 후보와 서식 원본 조회)와 `include_filling_guide`(작성 안내 초안 첨부)를 받습니다. `tax_get_law_article`은 법령의 조문 본문과 조회 정보를 반환합니다. `as_of`를 빼면 공포일 기준으로 골라 아직 시행 전인 조문일 수 있으니, 결론과 시행일을 확인하세요. `tax_answer_practitioner_question`은 기본적으로 현행 법령 본문·해석 후보·서식 원본을 조회하지 않으며, `include_evidence=true`일 때만 `source_evidence`와 `evidence_lookup` 섹션에 근거 조회 결과를 추가합니다. 현행 본문은 과거 시점 법령이나 사건에 대한 적용 판단이 아니며, 원문 대조 전 상태로 표시됩니다. 성공 결과는 도메인 서버의 `structuredContent`를 그대로 반환하며 검토 대기 초안입니다. 다만 `tax_answer_practitioner_question`은 `next_actions[].tool.name`을 이 서버의 도구 이름으로 바꿉니다(예: `get_law_article` → `tax_get_law_article`). 오류 결과의 원문은 전달하지 않고 고정된 안전한 메시지의 `TAX_DOMAIN_TOOL_ERROR`로 대체합니다. 지급별 원천징수 계산의 범위와 읽는 법은 [도구 설명에서 옮긴 공통 규칙](#도구-설명에서-옮긴-공통-규칙)에 있습니다. 호출 제한시간은 30초이며, 실패하면 `tax-bridge-error.v1` 형식으로 아래 코드 가운데 하나를 반환합니다.

| 코드 | 뜻 |
|---|---|
| `TAX_DOMAIN_UNAVAILABLE` | 세무 도메인을 시작하지 못했거나 연결이 끊김 |
| `TAX_DOMAIN_TIMEOUT` | 제한시간 안에 답이 없음 |
| `TAX_DOMAIN_TOOL_ERROR` | 도메인 도구가 오류를 냄(원문은 전달하지 않음) |
| `TAX_DOMAIN_ERROR` | 도메인이 보낸 결과의 형식이 맞지 않음 |
| `TAX_DOMAIN_TOOL_MISSING` | 설치된 도메인에 필요한 도구가 없음 |
| `TAX_DOMAIN_SCHEMA_MISMATCH` | 도메인 도구의 입력 형식이 이 서버의 계약과 다름 |
| `TAX_DOMAIN_TOOL_UNKNOWN` | 이 브리지가 다루지 않는 도구 |
| `TAX_DOMAIN_OPTION_UNSUPPORTED` | 설치된 도메인이 지원하지 않는 선택 입력을 넣음 |
| `TAX_DOMAIN_CONFIG_INVALID` | 실행 명령이나 인자 설정이 잘못됨 |

## 오프라인 검사와 필수 라이브 검사

`npm test`와 `npm run test:integration`은 오프라인 회귀 검사입니다. 두 번째 명령은 설치된 wheel을 실제 upper MCP stdio 경로로 실행하지만 외부 법령 조회를 끄고 존재하지 않는 자격증명 경로를 사용합니다. 라이브 승인에 쓸 새 wheel은 세무 도메인 저장소에서 외부 scratch에 빌드하고 새 Python 환경에 비편집 설치합니다.
`setup.py bdist_wheel`을 실행하는 Python 환경에는 `setuptools`와 `wheel`이 설치되어 있어야 합니다. 세무 wheel은 Core `agentlink-processing==0.11.24`([agentlink-platform-core](https://github.com/capitalparser/agentlink-platform-core) `8596d6f`의 `packages/agentlink-processing`)에 의존합니다. Core는 패키지 색인에 없으므로 아래처럼 세무 wheel보다 먼저 설치해야 합니다. 순서를 바꾸면 `pip`가 `No matching distribution found for agentlink-processing==0.11.14`로 실패합니다.

```sh
TASK_SCRATCH=/path/to/external-scratch
mkdir -p "$TASK_SCRATCH/egg-info" "$TASK_SCRATCH/build" "$TASK_SCRATCH/wheels" "$TASK_SCRATCH/tmp"
# 세무 도메인 저장소에서:
cd /path/to/tax-repo/services/tax-mcp
python3.12 setup.py egg_info --egg-base "$TASK_SCRATCH/egg-info" \
  build --build-base "$TASK_SCRATCH/build/tax" \
  bdist_wheel --bdist-dir "$TASK_SCRATCH/build/bdist" --dist-dir "$TASK_SCRATCH/wheels"
python3.12 -m venv "$TASK_SCRATCH/installed"
# Core 0.11.24을 먼저 설치합니다. 세무 wheel은 agentlink-processing==0.11.24을 요구하는데, Core는 패키지 색인에 없습니다.
mkdir -p "$TASK_SCRATCH/core-src"
git -C /path/to/agentlink-platform-core archive 8596d6f packages/agentlink-processing | tar -xf - -C "$TASK_SCRATCH/core-src"
"$TASK_SCRATCH/installed/bin/python" -m pip install "$TASK_SCRATCH/core-src/packages/agentlink-processing"
# 그다음 세무 wheel을 설치합니다.
"$TASK_SCRATCH/installed/bin/python" -m pip install \
  "$TASK_SCRATCH/wheels/agentlink_domain_tax-0.1.0-py3-none-any.whl"
# 이 저장소에서:
cd /path/to/upper-mcp
npm run build
AGENTLINK_TEST_UPPER_ENTRY="$PWD/dist/index.js" \
AGENTLINK_TEST_TAX_DRAFT_FIXTURES=/path/to/tax-repo/services/tax-mcp/tests/fixtures/draft_bundles \
AGENTLINK_TEST_TAX_PYTHON="$TASK_SCRATCH/installed/bin/python" TMPDIR="$TASK_SCRATCH/tmp" npm run test:integration
AGENTLINK_TEST_TAX_PYTHON="$TASK_SCRATCH/installed/bin/python" TMPDIR="$TASK_SCRATCH/tmp" npm run test:integration:live
```

`test:integration:live`는 건너뛰기나 모의 응답 대체가 없는 필수 검사로, 실제 법령정보센터 자격증명과 네트워크를 사용해 전체 조회가 성공해야 합니다. 기본 자격증명 저장소를 쓰려면 `HOME`을 유지하고, 이미 있는 외부 자격증명 파일을 선택할 때는 파일 경로만 `AGENTLINK_CREDENTIALS_PATH`로 전달하세요. 키 값은 브리지 환경, 설정 파일, 로그에 복사하지 않습니다. 라이브 검사는 `PYTHONPATH`, `PYTHONHOME`, `AGENTLINK_TEST_TAX_REGISTRY`, `AGENTLINK_TAX_REGISTRY`, `AGENTLINK_TAX_MCP_PYTHONPATH`가 설정되어 있으면 실패하며, 자격증명·제공처 오류와 부분 조회도 실패로 처리합니다. 이 검사는 2027년 지급분의 세율(사업소득 국세 2%)을 기대값으로 쓰며, 한국 날짜로 2027-01-01부터 2027-12-31까지만 통과할 수 있습니다. 그 뒤에는 검사에 적힌 기간과 기대 세액을 현행 법령에 맞게 고치기 전까지 날짜 때문에 실패하며, 설치나 연결이 잘못됐다는 뜻이 아닙니다. 세무 도메인 응답의 `evidence_lookup`은 조회 상태·수·안전한 오류 코드를, `legal_evidence`는 현행 본문과 출처·해시·날짜·범위를 담습니다. 본문은 `fetched_text_not_compared`와 `current_law_not_historical` 범위로 남아 적용 판단이나 과거 시점 법령을 확정하지 않습니다.

`automation_offer`는 법률 내용이 아닌 별도 섹션이며, 연락 채널은 `not_configured`일 수 있습니다.

상태: 로컬 stdio 브리지. 네트워크로 제공하는 서버는 준비 단계이고 배포하지 않았습니다([네트워크 서버](HTTP_SERVER.md)).
