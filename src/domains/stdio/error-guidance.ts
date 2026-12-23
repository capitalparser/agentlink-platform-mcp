/**
 * Fixed Korean "how to fix it" text for a domain error location.
 * Every accepted reason code has one entry here (domain-error.ts takes its reason allowlist from this map), so a
 * location cannot leave this server without guidance. A sentence says only what the code itself says; it does not
 * guess which rule or value caused it. Built only from the reason code and the already rebuilt path, never from the
 * domain's text, so a rejected value cannot travel here.
 */

const ID_EXAMPLE = "V-0007처럼 영문자와 숫자로 된 내부 번호를 쓰세요.";
const DATE_EXAMPLE = "2026-11-20처럼 연-월-일로 넣으세요.";
const MONTH_EXAMPLE = "2026-11처럼 연-월로 넣으세요.";
const NOT_A_NUMBER = "숫자로 읽을 수 없는 값입니다. 쉼표와 단위를 빼고 숫자만 넣으세요.";
const NOT_AN_INTEGER = "정수가 아닌 값입니다. 쉼표, 단위, 소수점, 따옴표 없이 숫자만 넣으세요.";
const NOT_A_DATE = "날짜로 읽을 수 없는 값입니다. 달력에 있는 날짜를";
const NOT_A_DATETIME = "날짜와 시각으로 읽을 수 없는 값입니다. 도구 설명이나 연결 문서에서 이 칸의 형식을 확인하세요.";
const NOT_A_BOOLEAN = "예/아니요 값이 아닙니다. 따옴표 없이 true 또는 false로 넣으세요.";
const NOT_A_LIST = "목록이 아닌 값입니다. 값이 하나여도 대괄호 [ ] 안에 넣으세요.";
const NOT_AN_OBJECT = "여러 칸을 묶은 값이 아닙니다. 중괄호 { } 안에 칸 이름과 값을 짝지어 넣으세요.";
const NOT_A_CHOICE = "정해진 값 가운데 하나가 아닙니다. 도구 설명이나 연결 문서에서 이 칸에 쓸 수 있는 값을 확인하세요.";
const CHECK_RULE = "규칙에 맞지 않는 값입니다. 어느 규칙인지는 이 오류로 알 수 없습니다. 값의 형식, 그리고 겹친 번호, 한도와 합계, 날짜 순서처럼 다른 칸과 맞아야 하는 부분을 확인하세요.";
const pattern = (kind: string): string => `${kind}처럼 보이는 값이 있습니다. 그런 번호나 주소는 빼고, 사람이나 거래처를 가리켜야 하면 내부 번호 칸에 V-0007 같은 번호를 쓰세요.`;

const GUIDANCE: ReadonlyMap<string, string> = new Map([
  // Core opaque-input-boundary.v1 location codes (agentlink_processing.opaque_input).
  ["FORBIDDEN_FIELD", "이름, 등록번호, 연락처, 계좌처럼 받지 않는 정보를 담는 칸으로 보입니다. 이 칸을 빼세요. 사람이나 거래처는 내부 번호 칸에 V-0007 같은 번호로 넣으세요."],
  ["INVALID_OPAQUE_ID", `내부 번호로 쓸 수 없는 값입니다. ${ID_EXAMPLE} 한글, 띄어쓰기, 길게 이어진 숫자는 쓸 수 없습니다.`],
  ["KEY_NOT_IDENTIFIER", "칸 이름으로 쓸 수 없는 이름입니다. 도구 설명이나 연결 문서에 있는 영문 칸 이름을 그대로 쓰고, 사람 이름이나 번호를 칸 이름으로 쓰지 마세요."],
  ["LONG_DIGIT_RUN_PATTERN", "숫자가 길게 이어진 값이 있습니다. 계좌, 카드, 등록번호 같은 번호라면 빼고, 금액이라면 금액 칸에 숫자로 넣으세요."],
  ["LONG_NUMBER_VALUE", "자릿수가 너무 긴 숫자입니다. 계좌, 카드, 등록번호 같은 번호라면 빼고, 금액이라면 자릿수와 단위(원)를 확인하세요."],
  ["NON_STRING_KEY", "이 안에 글자가 아닌 칸 이름이 있습니다. 도구 설명이나 연결 문서에 있는 영문 칸 이름을 그대로 쓰세요."],
  ["NUMERIC_FIELD_NOT_DECIMAL", NOT_A_NUMBER],
  ["PAYLOAD_TOO_DEEP", "칸 안에 칸이 너무 여러 겹으로 들어 있습니다. 도구 설명이나 연결 문서의 입력 모양대로 겹을 줄이세요."],
  ["PAYLOAD_TOO_LARGE", "한 번에 넣은 자료가 너무 많습니다. 기간이나 건을 나누어 여러 번 부르세요."],
  ["STRING_TOO_LONG", "글이 너무 깁니다. 줄여서 넣으세요."],
  // Core 0.11.4 strict ID fields: a person or counterparty ID shaped like a romanised name or a bare word
  // (Core 0.11.5 also reads a name plus digits, such as GILDONG7, and words in romanised Korean syllables, such as SAMSUNG-01).
  ["NAME_SHAPED_ID", `이름처럼 보이거나 내부 번호 모양이 아닌 값입니다. ${ID_EXAMPLE} 사람 이름이나 회사 이름은 줄여서도 넣지 마세요.`],
  // Value-pattern codes: they name the kind of value found, never the value itself.
  ["RESIDENT_REGISTRATION_NUMBER_PATTERN", pattern("주민등록번호")],
  ["BUSINESS_REGISTRATION_NUMBER_PATTERN", pattern("사업자등록번호")],
  ["PHONE_NUMBER_PATTERN", pattern("전화번호")],
  ["EMAIL_ADDRESS_PATTERN", pattern("이메일 주소")],
  ["CARD_NUMBER_PATTERN", pattern("카드번호")],
  // pydantic error types (funds-pfv 9c707db deal tools, Core violation_locations). They name the kind of
  // problem only; the domain builds them with include_input=False, so no value travels with them.
  ["missing", "꼭 필요한 칸이 빠졌습니다. 값을 확인해 넣으세요."],
  ["extra_forbidden", "이 도구가 받지 않는 칸입니다. 칸 이름과 넣은 위치를 확인하고, 필요 없는 칸이면 빼세요."],
  ["value_error", CHECK_RULE],
  ["assertion_error", CHECK_RULE],
  ["int_type", NOT_AN_INTEGER],
  ["int_parsing", NOT_AN_INTEGER],
  ["int_from_float", NOT_AN_INTEGER],
  ["float_type", NOT_A_NUMBER],
  ["float_parsing", NOT_A_NUMBER],
  ["decimal_type", NOT_A_NUMBER],
  ["decimal_parsing", NOT_A_NUMBER],
  ["string_type", "글자로 된 값이 아닙니다. 값을 따옴표로 묶어 넣으세요."],
  ["string_too_short", "글자 수가 모자라거나 비어 있습니다. 값을 확인해 넣으세요."],
  ["string_too_long", "글자 수가 너무 많습니다. 줄여서 넣으세요."],
  ["string_pattern_mismatch", "정해진 형식에 맞지 않는 값입니다. 도구 설명이나 연결 문서에서 이 칸의 형식을 확인하세요."],
  ["bool_type", NOT_A_BOOLEAN],
  ["bool_parsing", NOT_A_BOOLEAN],
  ["enum", NOT_A_CHOICE],
  ["literal_error", NOT_A_CHOICE],
  ["greater_than", "허용된 범위보다 작은 값입니다. 부호와 단위를 확인하세요."],
  ["greater_than_equal", "허용된 범위보다 작은 값입니다. 부호와 단위를 확인하세요."],
  ["less_than", "허용된 범위보다 큰 값입니다. 자릿수와 단위를 확인하세요."],
  ["less_than_equal", "허용된 범위보다 큰 값입니다. 자릿수와 단위를 확인하세요."],
  ["multiple_of", "정해진 단위로 나누어떨어지지 않는 값입니다. 이 칸의 단위를 확인하세요."],
  ["too_short", "항목 수가 모자랍니다. 빠진 항목이 있는지 확인해 넣으세요."],
  ["too_long", "항목 수가 너무 많습니다. 나누어 넣거나 필요 없는 항목을 빼세요."],
  ["list_type", NOT_A_LIST],
  ["tuple_type", NOT_A_LIST],
  ["set_type", NOT_A_LIST],
  ["dict_type", NOT_AN_OBJECT],
  ["model_type", NOT_AN_OBJECT],
  ["model_attributes_type", NOT_AN_OBJECT],
  ["date_type", `${NOT_A_DATE} ${DATE_EXAMPLE}`],
  ["date_parsing", `${NOT_A_DATE} ${DATE_EXAMPLE}`],
  ["date_from_datetime_parsing", `${NOT_A_DATE} ${DATE_EXAMPLE}`],
  ["date_from_datetime_inexact", "날짜만 넣는 칸에 시각이 함께 들어 있습니다. 시각을 빼고 2026-11-20처럼 넣으세요."],
  ["datetime_type", NOT_A_DATETIME],
  ["datetime_parsing", NOT_A_DATETIME],
  ["union_tag_invalid", "종류를 나타내는 칸의 값이 정해진 값 가운데 하나가 아닙니다. 도구 설명이나 연결 문서에서 쓸 수 있는 종류를 확인하세요."],
  ["union_tag_not_found", "종류를 나타내는 칸이 빠졌습니다. 도구 설명이나 연결 문서에서 종류를 적는 칸을 확인해 넣으세요."],
  ["none_required", "비워 두어야 하는 칸입니다. 값을 빼거나 null로 두세요."],
]);

/** Reason codes a location may carry: exactly those with guidance. */
export const GUIDED_REASONS: ReadonlySet<string> = new Set(GUIDANCE.keys());

/** Korean labels for fields a practitioner meets most; any other field is shown by its path only. */
const LABELS: ReadonlyMap<string, string> = new Map([
  ["request", "요청 전체"], ["case", "점검할 건"], ["deal", "딜 정보"], ["cash_flows", "현금흐름"],
  ["as_of_date", "기준일"], ["as_of", "기준일"], ["occurred_on", "발생일"], ["observed_on", "확인일"], ["due_on", "기한"],
  ["period_start", "기간 시작일"], ["period_end", "기간 종료일"],
  ["project_period_start", "사업(과제) 기간 시작일"], ["project_period_end", "사업(과제) 기간 종료일"],
  ["payroll_month", "급여 월"], ["report_month", "보고 월"],
  ["counterparty_ref", "거래처 번호"], ["researcher_ref", "연구원 번호"], ["party_id", "당사자 번호"],
  ["trustee_party_id", "수탁자 번호"], ["lender_party_ids", "대주 번호"], ["case_ref", "건 번호"], ["deal_id", "딜 번호"],
  ["project_id", "사업(과제) 번호"], ["project_ref", "사업(과제) 번호"], ["expense_id", "지출 번호"], ["evidence_id", "증빙 번호"],
  ["tranche_id", "트랜치 번호"], ["amount_krw", "금액"], ["grant_amount_krw", "보조금(지원금) 금액"],
  ["self_funding_amount_krw", "자기부담금"], ["land_krw", "토지비"], ["commitment_krw", "약정액"],
  ["interest_due_krw", "이번에 낼 이자"], ["principal_due_krw", "이번에 낼 원금"],
  ["parties", "당사자 목록"], ["tranches", "트랜치 목록"], ["cost_budget", "사업비 예산"], ["researchers", "연구원 목록"],
  ["period_unit", "기간 단위"], ["amounts_krw", "금액 목록"], ["schema_version", "입력 형식 버전"],
]);

const POSITION = /^(?:[0-9]+|#n)$/;

function missingGuidance(field: string): string | undefined {
  const lead = "꼭 필요한 칸이 빠졌습니다.";
  if (field.startsWith("#key")) return `${lead} 칸 이름은 여기에 보이지 않으니, 도구 설명이나 연결 문서의 입력 칸과 비교해 빠진 칸을 찾아 넣으세요.`;
  if (/^as_of$|_on$|_date$|(?:^|_)period_(?:start|end)$/.test(field)) return `${lead} ${DATE_EXAMPLE}`;
  if (/^month$|_month$/.test(field)) return `${lead} ${MONTH_EXAMPLE}`;
  if (/_(?:ref|id)$/.test(field)) return `${lead} ${ID_EXAMPLE}`;
  if (/_krw$/.test(field) && field !== "amounts_krw") return `${lead} 원 단위 숫자만 넣으세요. 모르는 금액을 0으로 채우지 마세요.`;
  return undefined;
}

/** One sentence group for a rebuilt location. path must already have passed safeLocation in domain-error.ts. */
export function locationGuidance({ path, reason }: { path: string; reason: string }): string {
  const segments = path === "/" ? [] : path.slice(1).split("/");
  const last = segments[segments.length - 1];
  const onItem = last !== undefined && POSITION.test(last);
  const field = [...segments].reverse().find((segment) => !POSITION.test(segment));
  let where: string;
  if (last === undefined) where = "입력 전체";
  else if (last.startsWith("#key")) where = `이름을 가린 칸(${path})`;
  else {
    const label = field === undefined ? undefined : LABELS.get(field);
    // The path counts from 0; people count from 1.
    const position = [...segments].reverse().find((segment) => POSITION.test(segment));
    const item = position === undefined ? "" : position === "#n" ? "한 항목" : `${Number(position) + 1}번째 항목`;
    if (!label) where = `${path} 칸`;
    else if (!item) where = `${label}(${path})`;
    else where = onItem ? `${label}의 ${item}(${path})` : `${item}의 ${label}(${path})`;
  }
  const text = (reason === "missing" && !onItem && field !== undefined ? missingGuidance(field) : undefined) ?? GUIDANCE.get(reason);
  return `${where}: ${text}`;
}
