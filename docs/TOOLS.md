# 도구 목록과 표시 규칙

이 문서는 README에 있던 도구 표, 도메인별 표시 규칙, 구조도를 옮긴 것입니다.

## 데모 도구

아래 9개 도구는 `AGENTLINK_DEMO_TOOLS=1`을 설정했을 때만 표시됩니다. 실제 기관에 연결하지 않고 코드에 들어 있는 고정 데모 데이터(`StubDataProvider`)를 돌려줍니다. 실무 판단에 쓰지 마세요.

이전 README는 이 도구들을 홈택스(HomeTax), 나라장터(KONEPS), 대법원(Supreme Court) 등 한국 공공·재무 데이터에 대한 접근으로 소개했습니다. 도구 이름과 설명은 그 기관 자료를 본뜬 것이지만, 현재 코드는 해당 기관에 연결하지 않습니다.

### Demo data tools (데모 데이터, 명시적 opt-in 필요)
| Tool | Description |
|------|-------------|
| `get_vat_data` | Retrieve VAT data for a business (부가가치세 데이터 조회) |
| `get_tax_invoice` | Look up electronic tax invoices (전자세금계산서 조회) |
| `get_income_tax_summary` | Retrieve income tax summary (소득세 요약 조회) |

### Business Registration (사업자 정보)
| Tool | Description |
|------|-------------|
| `verify_business_registration` | Verify a business registration number (사업자등록번호 진위 확인) |
| `get_business_info` | Retrieve detailed business info (사업자 상세 정보 조회) |

### Public Data (공공 데이터)
| Tool | Description |
|------|-------------|
| `search_public_notices` | Search government notices (공공 고시/공고 검색) |
| `get_procurement_data` | Retrieve procurement/bidding data from KONEPS (조달청 입찰/계약 데이터 조회) |

### Legal Data (법률 데이터)
| Tool | Description |
|------|-------------|
| `search_court_precedents` | Search court precedents (대법원 판례 검색) |

### Disaster & Safety (재난 안전)
| Tool | Description |
|------|-------------|
| `get_disaster_alerts` | Retrieve disaster alerts from MOIS (행정안전부 재난 알림 조회) |

## 도메인 도구

검증한 도메인 버전을 연결했을 때 보이는 도구입니다. 도구 이름과 입력은 도메인 문서에, 기계가 읽는 전체 목록은 [호환 목록](../tests/fixtures/consumer-v1/compatibility.json)에 있습니다. 선택 도구는 연결한 도메인이 내놓을 때만 보입니다.

| 도메인 | 이름 앞부분 | 도구 수 | 도구 설명 |
|---|---|---:|---|
| 세무 | `tax_` | 33 | [세무](TAX_DOMAIN_BRIDGE.md) |
| 보조금 | `subsidy_` | 19 | [보조금](SUBSIDY_DOMAIN_BRIDGE.md) |
| 국가연구개발 | `rnd_` | 17 | [국가연구개발](RND_DOMAIN_BRIDGE.md) |
| 인사노무 | `labor_` | 13 | [인사노무](LABOR_HR_DOMAIN_BRIDGE.md) |
| PFV | `pfv_` | 11 | [PFV·펀드](FUNDS_PFV_DOMAIN_BRIDGE.md) |
| 펀드 | `funds_` | 10 | [PFV·펀드](FUNDS_PFV_DOMAIN_BRIDGE.md) |
| 회계·감사 | `accounting_` | 5 | [회계·감사, 공시, 법령](ACCOUNTING_DISCLOSURE_LAW_BRIDGE.md) |
| 공시 | `disclosure_` | 7 | 위와 같음 |
| 법령 | `law_` | 2 | 위와 같음 |
| 딜·기업법 | `deal_` | 3 | [딜·기업법, 비영리·공공 감사](DEAL_NONPROFIT_BRIDGE.md) |
| 비영리·공공 감사 | `nonprofit_` | 3 | 위와 같음 |
| 외국환 | `finance_` | 1 | [외국환, 거래 규제](FINANCE_TRADE_BRIDGE.md) |
| 거래 규제 | `trade_` | 1 | 위와 같음 |

세금계산서 준비 도구 3개(`tax_prepare_invoice`, `tax_get_invoice_status`, `tax_get_invoice_handoff`)는 검증한 세무 버전에 없어 위 개수에 넣지 않았습니다.

## 안내와 초안 묶음

모든 도메인 도구에는 성격이 하나 붙어 있습니다. 성격은 도구를 정의한 곳 바로 옆(`src/domains/*/tools.ts`의 `kind`)에 적고, 빠지면 `tests/consumer/toolset.test.mjs`가 실패합니다.

| 성격 | 뜻 | 예 |
|---|---|---|
| 안내(`guide`) | 규정을 찾거나 설명함, 업무 순서를 알려 줌, 연결 상태를 봄 | `tax_get_law_article`, `subsidy_search_rules`, `pfv_get_workflow_guide`, `labor_health` |
| 초안(`draft`) | 사용자의 자료를 받아 작업표, 계산, 점검 결과 같은 결과물을 만듦 | `tax_plan_work`, `rnd_precheck_rnd_expense`, `labor_draft_pay_statements` |

**기본은 안내 도구만 보입니다.** 초안 도구까지 보려면 서버를 `AGENTLINK_TOOLSET=all`로 시작합니다. `agentlink_bridge_status`는 언제나 보입니다. 데모 도구는 이 설정과 상관없이 `AGENTLINK_DEMO_TOOLS=1`일 때만 보입니다.

**기본 목록이 줄어드는 변경입니다.** 예전 판은 모든 도구를 처음부터 보여 줬습니다. 전처럼 쓰려면 `AGENTLINK_TOOLSET=all`을 주면 되고, 그때는 예전 도구가 모두 보입니다.

열세 분야를 모두 연결했을 때의 크기입니다(검증한 도메인 버전이 주는 도구 기준, `tools/list` 결과를 JSON으로 잰 값).

| `AGENTLINK_TOOLSET` | 도구 수 | 바이트 | 시험이 지키는 한도 |
|---|---|---|---|
| 없음 또는 `guide`(기본값) | 83 | 71,866 | 125,357 |
| `all` | 126 | 159,556 | 160,000 |

기본 목록의 한도는 분야가 14개로 늘어도 135,000바이트 안에 들도록 정했습니다. 분야 하나가 평균 135,000 ÷ 14, 곧 약 9,643바이트까지 쓸 수 있고, 지금은 열세 분야이므로 125,357바이트입니다. 다음 도구는 한도를 올리기 전에 기본 목록에서 뺄 것이 있는지 먼저 봅니다.

2026-12-31에 도구마다 똑같이 되풀이되던 글(`$schema` 주소와 `execution`)을 목록에서 뺐습니다. 도구 하나에 약 90바이트이고, 도구를 부르는 방법과 입력 검사는 그대로입니다. 같은 날 회계·감사, 공시, 법령 도구 12개와 펀드 도구 2개를 더하면서 `all`의 한도를 151,000에서 160,000으로 올렸습니다.

그 뒤 딜·기업법과 비영리·공공 감사 도구 5개를 더할 때는 한도를 올리지 않고, 아무것도 막지 않는 글을 입력 형식에서 뺐습니다(`src/domains/compact-list.ts`). 문자열이라고만 적힌 `propertyNames`, 빈 `additionalProperties`, 가장 큰 안전 정수로 적힌 한도가 그것이고, "이 형식 또는 null"은 `type: ["string", "null"]`처럼 짧게 적습니다. `detail` 입력의 설명("summary는 짧게")도 뺐습니다. 받는 값과 입력 검사는 그대로입니다. 조세심판 사례 도구를 더할 때도 한도를 그대로 두고 되풀이되는 글을 뺐습니다. 빼도 되는 입력의 설명 앞에 붙던 "선택.", 1,000조 원을 넘지 말라는 한도(넘으면 부를 때 거절하는 것은 같습니다), 세무 도구의 `limit` 설명이 그것입니다. 다음 도메인의 자리를 만들려고 두 가지를 더 뺐습니다. 하나는 읽기만 하는 도구의 `idempotentHint`로, 규약에서 무언가를 바꾸는 도구에만 뜻이 있는 표시입니다. 도메인을 연결할 때의 표시 확인은 그대로 네 가지를 모두 봅니다. 다른 하나는 설명 속의 "꼭 필요한 입력은 없습니다"로, 입력 형식의 `required`가 이미 알려 줍니다. `all`의 남은 자리는 내부회계와 감사인 독립성 도구 2개, 외국환과 거래 규제 찾기, 실사 점검표를 더한 뒤 592바이트입니다. 다음 초안 도구를 더하려면 목록에서 줄일 것을 먼저 찾아야 합니다.

초안 도구는 다음 46개이고, 나머지는 모두 안내 도구입니다. 세금계산서 도구 3개는 검증한 세무 버전에 없어서 위 표에서 가려진 것은 43개입니다.

| 분야 | 안내 | 초안 | 초안 도구 |
|---|---|---|---|
| 세무 | 24 | 12 | `tax_plan_work`, `tax_create_draft_bundle`, `tax_build_tax_calendar`, `tax_prepare_vat_return_worksheet`, `tax_check_subsidy_deduction`, `tax_check_subsidy_addback`, `tax_check_investment_credit`, `tax_calculate_tax`, `tax_check_tax_requirements`, `tax_prepare_invoice`, `tax_get_invoice_status`, `tax_get_invoice_handoff` |
| 보조금 | 14 | 5 | `subsidy_check_workflow_readiness`, `subsidy_build_verification_report`, `subsidy_precheck_subsidy_expense`, `subsidy_reconcile_workflow_finances`, `subsidy_review_settlement_finances` |
| 국가연구개발 | 13 | 4 | `rnd_review_settlement_finances`, `rnd_precheck_equipment_purchase`, `rnd_precheck_rnd_expense`, `rnd_review_researcher_payroll` |
| 인사노무 | 5 | 8 | `labor_check_payroll_facts`, `labor_prepare_social_insurance_report`, `labor_review_pay_components`, `labor_prepare_severance_leave_workpaper`, `labor_prepare_labor_audit_workpaper`, `labor_draft_employment_contract`, `labor_build_onboarding_offboarding_checklist`, `labor_draft_pay_statements` |
| PFV | 4 | 7 | `pfv_check_pf_deal_completeness`, `pfv_compute_pf_deal_metrics`, `pfv_build_repayment_waterfall`, `pfv_review_pf_structure`, `pfv_check_pfv_requirement_inputs`, `pfv_precheck_loan_drawdown`, `pfv_build_project_monitoring_pack` |
| 펀드 | 7 | 3 | `funds_review_fund_consolidation_inputs`, `funds_reconcile_fund_valuation`, `funds_list_impairment_indicators` |
| 회계·감사 | 4 | 1 | `accounting_check_audit_requirement` |
| 공시 | 5 | 2 | `disclosure_calculate_inquiry_reply_deadline`, `disclosure_build_exchange_disclosure_calendar` |
| 법령 | 2 | 0 | |
| 딜·기업법 | 1 | 2 | `deal_check_deal_requirement`, `deal_plan_due_diligence` |
| 비영리·공공 감사 | 1 | 2 | `nonprofit_check_audit_duty`, `nonprofit_calculate_diagnosed_capital` |
| 외국환 | 1 | 0 | |
| 거래 규제 | 1 | 0 | |

가려진 도구에 대해 알아 둘 것:

- 목록(`tools/list`)에 없고, 이름으로 불러도 없는 도구를 부른 것과 똑같이 답합니다. 도메인까지 가지 않습니다.
- 도메인을 연결할 때의 확인은 그대로입니다. 가려진 필수 도구가 도메인에 없거나 형식이 다르면 전과 같이 그 도메인 전체가 `invalid`가 됩니다.
- `agentlink_bridge_status`의 분야별 줄에는 보이는 도구만 나오고, `toolset` 줄에 가려진 개수와 켜는 방법이 나옵니다.
- 모르는 값(예: `Guide`, `draft`)은 설정 오류입니다. 안내 도구만 켜고, `toolset` 줄에 `state: "invalid"`, `error_code: "TOOLSET_CONFIG_INVALID"`와 고치는 방법을 적습니다. 서버의 표준 오류에도 한 줄이 나옵니다. 적은 값은 어디에도 다시 보여 주지 않습니다.
- 안내 도구 8개는 설명에서 초안 도구를 권합니다(예: "금액 계산은 `tax_plan_work`"). 초안 도구가 가려진 동안에는 이 설명이 "`AGENTLINK_TOOLSET=all`로 켜야 보입니다"로 바뀝니다. `all`일 때의 설명은 예전 그대로입니다.
- 도메인이 돌려준 답(업무 안내의 다음 단계, `tax_answer_practitioner_question`의 다음 할 일)에는 가려진 도구 이름이 그대로 나올 수 있습니다. 이 서버는 도메인의 답을 고쳐 쓰지 않습니다.

## 도메인 도구 표시 규칙

세무 도메인 도구는 설치된 도메인 MCP가 발견 및 계약 검증을 통과한 뒤에만 표시됩니다. 보조금 도구 19개(`subsidy_` 접두사)는 `AGENTLINK_SUBSIDY_MCP_*`를 설정한 경우에만 표시되며 같은 방식으로 검증됩니다. 기존 세무 도메인 계산 도구는 검토용 초안이며 적용 여부를 판단하지 않습니다. 보조금 도구도 검토 보조 자료이며 자격·비용 인정·적용 지침을 판단하지 않습니다. 국가연구개발 도구 13개(`rnd_` 접두사)와 선택 업무 안내 `rnd_get_workflow_guide`(domain-rnd `f4e3542` 이상)는 `AGENTLINK_RND_MCP_*`를 설정한 경우에만 표시되며 같은 방식으로 검증됩니다. 설정과 한계는 [세무 전용 설정 안내](TAX_ONLY_SETUP.md), [보조금 도메인 브리지 문서](SUBSIDY_DOMAIN_BRIDGE.md), [국가연구개발 도메인 브리지 문서](RND_DOMAIN_BRIDGE.md)를 참고하세요. PFV·PF 딜 도구(`pfv_`)와 펀드 회계·감사 도구(`funds_`)도 `AGENTLINK_PFV_MCP_*`·`AGENTLINK_FUNDS_MCP_*`를 설정한 경우에만 같은 방식으로 검증 후 표시됩니다([PFV·펀드 도메인 브리지 문서](FUNDS_PFV_DOMAIN_BRIDGE.md)). 인사노무 workpaper 도구 9개와 선택 도구 4개(`labor_`)는 `AGENTLINK_LABOR_HR_MCP_*`를 설정한 경우에만 같은 방식으로 검증 후 표시되며, 자식은 `--no-ledger-input`으로 실행되어 급여대장 원본 입력 도구는 노출되지 않습니다([인사노무 도메인 브리지 문서](LABOR_HR_DOMAIN_BRIDGE.md)). 회계·감사(`accounting_`), 공시(`disclosure_`), 법령(`law_`) 도구도 각자의 변수를 설정한 경우에만 같은 방식으로 검증 후 표시됩니다([회계·감사, 공시, 법령 도메인 브리지 문서](ACCOUNTING_DISCLOSURE_LAW_BRIDGE.md)). 데모 스텁 도구는 기본적으로 숨겨지며 `AGENTLINK_DEMO_TOOLS=1`로 명시적으로 켤 수 있습니다.

## 구조

아래 그림은 README에 있던 것을 그대로 옮겼습니다. 기본 실행 진입점(`src/index.ts`)은 stdio 연결만 씁니다. HTTP로 여는 진입점(`src/http/main.ts`)은 따로 있고 아직 배포하지 않았습니다([네트워크 서버](HTTP_SERVER.md)).

```
agentlink-mcp-server
├── MCP tool definitions & schemas
├── Transport layer (stdio / HTTP)
└── Optional installed domain MCP servers
        │
        ▼
Verified tool contracts are required before domain tools are advertised.
```
