/**
 * Fixed Korean "how to fix it" text for a domain error location.
 * Every accepted reason code has one entry here (domain-error.ts takes its reason allowlist from this map), so a
 * location cannot leave this server without guidance. A sentence says only what the code itself says; it does not
 * guess which rule or value caused it. Built only from the reason code and the already rebuilt path, never from the
 * domain's text, so a rejected value cannot travel here.
 * How to fill a field depends on what the field holds, so ID-named fields are classed by hand in ID_FIELD_KINDS:
 * some take a fixed choice or a yes/no, and "write an ID like V-0007" would be wrong there.
 */

const ASK_IF_UNKNOWN = "번호를 모르면 지어내지 말고 확인하세요.";
const NUMBER_EXAMPLE = `기관에서 쓰는 내부 번호를 V-0007 같은 모양으로 넣으세요. ${ASK_IF_UNKNOWN}`;
const NUMBER_RULE = `기관에서 쓰는 내부 번호를 V-0007처럼 영문자로 시작하는 64자 이하로 넣으세요(한글, 띄어쓰기, 길게 이어진 숫자는 안 됨). ${ASK_IF_UNKNOWN}`;
const NUMBER_CHARACTERS = `기관에서 쓰는 내부 번호를 V-0007처럼 영문자, 숫자, 하이픈(-), 밑줄(_)로만 넣으세요. ${ASK_IF_UNKNOWN}`;
const DATE_EXAMPLE = "2026-11-20처럼 연-월-일로 넣으세요.";
const MONTH_EXAMPLE = "2026-11처럼 연-월로 넣으세요.";
const AMOUNT_EXAMPLE = "원 단위 숫자만 넣으세요. 모르는 금액을 0으로 채우지 마세요.";
const CHOICE_EXAMPLE = "정해진 영문 값 가운데 하나를 넣는 칸입니다. 도구 설명이나 연결 문서에서 쓸 수 있는 값을 확인하세요.";
const COPIED_EXAMPLE = "앞 단계 결과나 목록에 나온 값을 고치지 말고 그대로 넣으세요. 모르면 지어내지 말고 확인하세요.";
const YES_NO_EXAMPLE = "번호를 넣는 칸이 아닙니다. 자료를 갖췄는지를 따옴표 없이 true 또는 false로 넣으세요.";
const MISSING = "꼭 필요한 칸이 빠졌습니다.";
const NOT_A_NUMBER = "숫자로 읽을 수 없는 값입니다. 쉼표와 단위를 빼고 숫자만 넣으세요.";
const NOT_AN_INTEGER = "정수가 아닌 값입니다. 쉼표, 단위, 소수점, 따옴표 없이 숫자만 넣으세요.";
const NOT_A_DATE = "날짜로 읽을 수 없는 값입니다. 달력에 있는 날짜를";
const NOT_A_DATETIME = "날짜와 시각으로 읽을 수 없는 값입니다. 입력 양식에서 이 칸의 형식을 확인하세요.";
const NOT_A_BOOLEAN = "예/아니요 값이 아닙니다. 따옴표 없이 true 또는 false로 넣으세요.";
const NOT_A_LIST = "목록이 아닌 값입니다. 값이 하나여도 대괄호 [ ] 안에 넣으세요.";
const NOT_AN_OBJECT = "여러 칸을 묶은 값이 아닙니다. 중괄호 { } 안에 칸 이름과 값을 짝지어 넣으세요.";
const NOT_A_CHOICE = "정해진 값 가운데 하나가 아닙니다. 도구 설명에 쓸 수 있는 값이 없으면, 입력 양식을 관리하는 담당자에게 확인하세요.";
const CHECK_RULE = "규칙에 맞지 않는 값입니다. 어느 규칙인지는 이 오류로 알 수 없습니다. 값의 형식, 그리고 겹친 번호, 한도와 합계, 날짜 순서처럼 다른 칸과 맞아야 하는 부분을 확인하세요.";
const PERSON_BY_NUMBER = "사람이나 거래처는 내부 번호 칸에 V-0007 같은 기관 내부 번호로 적고, 번호를 모르면 지어내지 말고 확인하세요.";
const found = (kind: string): string => `${kind}처럼 보이는 값이 있습니다.`;
const pattern = (kind: string): string => `${found(kind)} 그 값은 빼세요. ${PERSON_BY_NUMBER}`;

/** What kind of value a pattern code found. */
const PATTERNS: ReadonlyMap<string, string> = new Map([
  ["RESIDENT_REGISTRATION_NUMBER_PATTERN", "주민등록번호"],
  ["BUSINESS_REGISTRATION_NUMBER_PATTERN", "사업자등록번호"],
  ["PHONE_NUMBER_PATTERN", "전화번호"],
  ["EMAIL_ADDRESS_PATTERN", "이메일 주소"],
  ["CARD_NUMBER_PATTERN", "카드번호"],
]);

const GUIDANCE: ReadonlyMap<string, string> = new Map([
  // Core opaque-input-boundary.v1 location codes (agentlink_processing.opaque_input).
  ["FORBIDDEN_FIELD", `이름, 등록번호, 연락처, 계좌처럼 받지 않는 정보를 담는 칸으로 보입니다. 이 칸을 빼세요. ${PERSON_BY_NUMBER}`],
  ["INVALID_OPAQUE_ID", `쓸 수 없는 값입니다. 번호를 넣는 칸이면 기관에서 쓰는 내부 번호를 V-0007처럼 영문자로 시작하는 64자 이하로 넣고, 모르면 지어내지 말고 확인하세요. 정해진 값을 고르는 칸이면 입력 양식에서 쓸 수 있는 값을 확인하세요.`],
  ["KEY_NOT_IDENTIFIER", "칸 이름으로 쓸 수 없는 이름입니다. 입력 양식에 있는 영문 칸 이름을 그대로 쓰고, 사람 이름이나 번호를 칸 이름으로 쓰지 마세요."],
  ["LONG_DIGIT_RUN_PATTERN", "숫자가 길게 이어진 값이 있습니다. 계좌, 카드, 등록번호 같은 번호라면 빼고, 금액이라면 금액 칸에 숫자로 넣으세요."],
  ["LONG_NUMBER_VALUE", "자릿수가 너무 긴 숫자입니다. 계좌, 카드, 등록번호 같은 번호라면 빼고, 금액이라면 자릿수와 단위(원)를 확인하세요."],
  ["NON_STRING_KEY", "이 안에 글자가 아닌 칸 이름이 있습니다. 입력 양식에 있는 영문 칸 이름을 그대로 쓰세요."],
  ["NUMERIC_FIELD_NOT_DECIMAL", NOT_A_NUMBER],
  ["PAYLOAD_TOO_DEEP", "칸 안에 칸이 너무 여러 겹으로 들어 있습니다. 입력 양식의 모양대로 겹을 줄이세요."],
  ["PAYLOAD_TOO_LARGE", "한 번에 넣은 자료가 너무 많습니다. 기간이나 건을 나누어 여러 번 부르세요."],
  ["STRING_TOO_LONG", "글이 너무 깁니다. 줄여서 넣으세요."],
  // Core 0.11.4 strict ID fields: a person or counterparty ID shaped like a romanised name or a bare word
  // (Core 0.11.5 also reads a name plus digits, such as GILDONG7, and words in romanised Korean syllables, such as SAMSUNG-01).
  ["NAME_SHAPED_ID", `이름처럼 보이거나 내부 번호 모양이 아닌 값입니다. 사람 이름이나 회사 이름은 줄여서도 넣지 말고, ${NUMBER_EXAMPLE}`],
  // Value-pattern codes: they name the kind of value found, never the value itself.
  ...[...PATTERNS].map(([code, kind]): [string, string] => [code, pattern(kind)]),
  // pydantic error types (funds-pfv 9c707db deal tools, Core violation_locations). They name the kind of
  // problem only; the domain builds them with include_input=False, so no value travels with them.
  ["missing", `${MISSING} 값을 확인해 넣으세요.`],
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
  ["string_type", "글자로 된 값이 아닙니다. 비어 있으면 값을 확인해 넣고, 숫자라면 따옴표로 묶으세요."],
  ["string_too_short", "글자 수가 모자라거나 비어 있습니다. 값을 확인해 넣으세요."],
  ["string_too_long", "글자 수가 너무 많습니다. 줄여서 넣으세요."],
  ["string_pattern_mismatch", "정해진 형식에 맞지 않는 값입니다. 입력 양식에서 이 칸의 형식을 확인하세요."],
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
  ["union_tag_invalid", "종류를 나타내는 칸의 값이 정해진 값 가운데 하나가 아닙니다. 입력 양식에서 쓸 수 있는 종류를 확인하세요."],
  ["union_tag_not_found", "종류를 나타내는 칸이 빠졌습니다. 입력 양식에서 종류를 적는 칸을 확인해 넣으세요."],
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
  ["tranche_id", "트랜치 번호"], ["vehicle_type", "사업 주체"], ["roles", "역할 목록"], ["tranche_class", "대출 순위 구분"], ["amount_krw", "금액"], ["grant_amount_krw", "보조금(지원금) 금액"],
  ["self_funding_amount_krw", "자기부담금"], ["land_krw", "토지비"], ["commitment_krw", "약정액"],
  ["interest_due_krw", "이번에 낼 이자"], ["principal_due_krw", "이번에 낼 원금"],
  ["parties", "당사자 목록"], ["tranches", "트랜치 목록"], ["cost_budget", "사업비 예산"], ["researchers", "연구원 목록"],
  ["period_unit", "기간 단위"], ["amounts_krw", "금액 목록"], ["schema_version", "입력 형식 버전"],
  ["category_id", "비목"], ["workflow_id", "업무 종류"], ["meeting_minutes_with_attendee_refs", "참석자를 적은 회의록"],
  ["provider_party_id", "제공자 번호"], ["budget_id", "예산 번호"], ["terms_id", "조건 번호"], ["basis_id", "기준 기록 번호"],
  ["dataset_id", "자료 묶음 번호"], ["evidence_ids", "증빙 번호"], ["covenant_ref", "약정 번호"], ["clause_ref", "조항 번호"],
  ["completion_clause_ref", "준공 조항 번호"], ["maturity_clause_ref", "만기 조항 번호"],
  ["lender_report_clause_ref", "대주 보고 조항 번호"], ["assignments", "참여 과제 목록"], ["covenants", "약정 목록"],
]);

type FillKind = "number" | "choice" | "copied" | "yes_no" | "date" | "month" | "amount";

/**
 * What each public input field named like an ID (*_id, *_ids, *_ref, *_refs) really takes. Checked against the installed
 * domains (values V-0007, a Korean word, left out). tests/stdio/error-guidance.test.mjs fails when a field list or a
 * tool input gains such a name that is not classed here; until then it gets text that fits both a number and a choice.
 */
export const ID_FIELD_KINDS: Readonly<Record<"number" | "choice" | "copied" | "yes_no", readonly string[]>> = {
  // The institution's own number: V-0007 is accepted.
  number: ["case_ref", "counterparty_ref", "project_ref", "project_id", "researcher_ref", "deal_id", "party_id", "trustee_party_id",
    "provider_party_id", "lender_party_ids", "tranche_id", "covenant_ref", "clause_ref", "completion_clause_ref", "maturity_clause_ref",
    "lender_report_clause_ref", "expense_id", "evidence_id", "evidence_ids", "terms_id", "budget_id", "basis_id", "dataset_id", "fund_id", "asset_id", "exposure_id"],
  // One of a fixed set of English values, listed in the tool descriptions and docs/CONSUMER_CONTRACT.md.
  choice: ["category_id", "workflow_id"],
  // A value another tool or list handed out; a made-up one is refused or finds nothing.
  copied: ["adapter_id", "attachment_id", "payee_ref", "employee_ref", "job_id", "line_id", "field_fact_ids", "item_id",
    "source_id", "card_id", "family_id", "edition_id", "snapshot_id"],
  // Named like a reference list, but it says whether the document is held.
  yes_no: ["meeting_minutes_with_attendee_refs"],
};

const KINDS: ReadonlyMap<string, FillKind> = new Map([
  ...Object.entries(ID_FIELD_KINDS).flatMap(([kind, names]) => names.map((name): [string, FillKind] => [name, kind as FillKind])),
  ["period_unit", "choice"], ["schema_version", "choice"], ["vehicle_type", "choice"], ["roles", "choice"], ["tranche_class", "choice"],
]);

const FILL: Readonly<Record<FillKind, string>> = {
  number: NUMBER_EXAMPLE, choice: CHOICE_EXAMPLE, copied: COPIED_EXAMPLE, yes_no: YES_NO_EXAMPLE,
  date: DATE_EXAMPLE, month: MONTH_EXAMPLE, amount: AMOUNT_EXAMPLE,
};

function fillKind(field: string): FillKind | undefined {
  const kind = KINDS.get(field);
  if (kind) return kind;
  if (/^as_of$|_on$|_date$|(?:^|_)period_(?:start|end)$/.test(field)) return "date";
  if (/^month$|_month$/.test(field)) return "month";
  return /_krw$/.test(field) && field !== "amounts_krw" ? "amount" : undefined;
}

/** Text for reasons whose fix depends on what the field holds; undefined leaves the general text of the reason. */
function fieldGuidance(field: string, reason: string, onItem: boolean): string | undefined {
  if (field.startsWith("#key")) {
    return reason === "missing"
      ? `${MISSING} 칸 이름은 여기에 보이지 않습니다. 도구 설명과 비교해도 모르겠으면, 입력 양식을 관리하는 담당자에게 확인하세요.` : undefined;
  }
  const kind = fillKind(field);
  if (!kind) return undefined;
  const fill = FILL[kind];
  const foundKind = PATTERNS.get(reason);
  if (foundKind) return `${found(foundKind)} ${kind === "date" || kind === "month" || kind === "amount" ? `그 값은 빼고, ${fill}` : fill}`;
  switch (reason) {
    case "missing":
      return onItem ? undefined : kind === "choice" ? `${MISSING} 도구 설명이나 연결 문서에서 이 칸에 쓸 수 있는 값을 확인해 넣으세요.` : `${MISSING} ${fill}`;
    case "INVALID_OPAQUE_ID":
      if (kind !== "number") return `이 칸에 쓸 수 없는 값입니다. ${fill}`;
      return `내부 번호로 쓸 수 없는 값입니다. ${/_(?:ids|refs)$/.test(field) && !onItem ? `대괄호 [ ] 안에 ${NUMBER_RULE}` : NUMBER_RULE}`;
    case "NAME_SHAPED_ID":
      return kind === "number" ? undefined : `이름처럼 보이는 값입니다. ${fill}`;
    case "enum": case "literal_error":
      return kind === "choice" ? `이 칸에 쓸 수 없는 값입니다. ${fill}` : undefined;
    case "string_pattern_mismatch":
      return `정해진 형식에 맞지 않는 값입니다. ${kind === "number" ? NUMBER_CHARACTERS : fill}`;
    case "string_too_short":
      return `글자 수가 모자라거나 비어 있습니다. ${fill}`;
    case "LONG_DIGIT_RUN_PATTERN":
      return `숫자가 길게 이어진 값이 있습니다. ${kind === "amount" ? `계좌나 등록번호라면 빼고, 금액이라면 따옴표 없이 ${fill}` : fill}`;
    default:
      return undefined;
  }
}

const POSITION = /^(?:[0-9]+|#n)$/;
const hidden = (segment: string | undefined): boolean => segment !== undefined && segment.startsWith("#key");

/** Where the problem is, in words, with the path. The path counts from 0; people count from 1. */
function whereText(path: string, segments: readonly string[]): string {
  const end = segments.length - 1;
  if (end < 0) return "입력 전체";
  const steps = segments.filter((segment, i) => POSITION.test(segment) || (i < end && hidden(segment))).length;
  let words = "";
  let afterItem = false;
  const add = (part: string, last = false): void => {
    words += words === "" ? part : `${afterItem && !last ? " 안 " : "의 "}${part}`;
  };
  for (const [i, segment] of segments.entries()) {
    if (POSITION.test(segment)) {
      const count = segment === "#n" ? "한 항목" : `${Number(segment) + 1}번째 항목`;
      const list = LABELS.get(segments[i - 1]);
      // One index needs no list name ("1번째 항목의 당사자 번호"); with more steps each one says which list it counts.
      if (i === end && steps === 1 && list === undefined) return `${path} 칸`;
      add(list !== undefined && (steps > 1 || i === end) ? `${list}의 ${count}` : count);
      afterItem = true;
    } else if (i < end && hidden(segment)) {
      add("이름을 가린 칸 안");
      afterItem = false;
    } else if (i === end) {
      const label = hidden(segment) ? "이름을 가린 칸" : LABELS.get(segment);
      if (label === undefined) return words === "" ? `${path} 칸` : `${words}의 ${path} 칸`;
      add(label, true);
    }
  }
  return `${words}(${path})`;
}

/** One sentence group for a rebuilt location. path must already have passed safeLocation in domain-error.ts. */
export function locationGuidance({ path, reason }: { path: string; reason: string }): string {
  const segments = path === "/" ? [] : path.slice(1).split("/");
  const onItem = segments.length > 0 && POSITION.test(segments[segments.length - 1]);
  const field = [...segments].reverse().find((segment) => !POSITION.test(segment));
  const text = (field === undefined ? undefined : fieldGuidance(field, reason, onItem)) ?? GUIDANCE.get(reason);
  return `${whereText(path, segments)}: ${text}`;
}
