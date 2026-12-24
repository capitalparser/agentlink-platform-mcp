// Korean "how to fix it" guidance on domain error locations (src/domains/stdio/error-guidance.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GUIDED_REASONS, ID_FIELD_KINDS, locationGuidance } from '../../dist/domains/stdio/error-guidance.js';
import { LOCATION_FIELD_LISTS, FIELDS_BY_TOOL } from '../../dist/domains/stdio/location-fields.js';
import { domainErrorDetail, errorContent } from '../../dist/domains/stdio/domain-error.js';

const FIELDS = new Set(['case', 'counterparty_ref', 'as_of_date', 'payroll_month', 'amount_krw', 'parties', 'party_id', 'amounts_krw', 'stage']);
const CODES = new Set(['pf_deal_invalid']);
const detail = (text) => domainErrorDetail(CODES, 't', { content: [{ type: 'text', text: `Error executing tool t: ${text}` }] }, FIELDS);

// The reason codes accepted before guidance existed. Removing one would drop locations callers get today.
const REASONS = `FORBIDDEN_FIELD INVALID_OPAQUE_ID KEY_NOT_IDENTIFIER LONG_DIGIT_RUN_PATTERN LONG_NUMBER_VALUE NON_STRING_KEY
  NUMERIC_FIELD_NOT_DECIMAL PAYLOAD_TOO_DEEP PAYLOAD_TOO_LARGE STRING_TOO_LONG NAME_SHAPED_ID RESIDENT_REGISTRATION_NUMBER_PATTERN
  BUSINESS_REGISTRATION_NUMBER_PATTERN PHONE_NUMBER_PATTERN EMAIL_ADDRESS_PATTERN CARD_NUMBER_PATTERN missing extra_forbidden
  value_error assertion_error int_type int_parsing int_from_float float_type float_parsing decimal_type decimal_parsing string_type
  string_too_short string_too_long string_pattern_mismatch bool_type bool_parsing enum literal_error greater_than greater_than_equal
  less_than less_than_equal multiple_of too_short too_long list_type tuple_type set_type dict_type model_type model_attributes_type
  date_type date_parsing date_from_datetime_parsing date_from_datetime_inexact datetime_type datetime_parsing union_tag_invalid
  union_tag_not_found none_required`.split(/\s+/);

test('every accepted reason has plain Korean guidance on known, hidden, list and root locations', () => {
  assert.deepEqual([...GUIDED_REASONS].sort(), [...REASONS].sort());
  for (const reason of REASONS) {
    for (const path of ['/case/counterparty_ref', '/case/stage', '/case/#key', '/#key2', '/parties/0', '/parties/#n/party_id', '/case/category_id', '/case/amount_krw', '/as_of_date', '/payroll_month', '/evidence_facts/meeting_minutes_with_attendee_refs', '/lines/0/line_id', '/deal/#key/0', '/deal/tranches/0/lender_party_ids/1', '/0', '/']) {
      const text = locationGuidance({ path, reason });
      assert.match(text, /: .*[가-힣].*(?:세요|습니다)\.$/, `${reason} ${path}: ${text}`);
      assert.ok(!text.includes('undefined') && !text.includes(reason), text);
      // A reader sees Korean and the location only: no code names or library words.
      assert.doesNotMatch(text.replace(path, ''), /pydantic|Core|[A-Z]{3,}|[a-z]+_[a-z]+/, text);
    }
  }
});

test('missing fields say what to put in, and never suggest filling an unknown amount with 0', () => {
  const missing = (path) => locationGuidance({ path, reason: 'missing' });
  assert.equal(missing('/as_of_date'), '기준일(/as_of_date): 꼭 필요한 칸이 빠졌습니다. 2026-11-20처럼 연-월-일로 넣으세요.');
  assert.equal(missing('/payroll_month'), '급여 월(/payroll_month): 꼭 필요한 칸이 빠졌습니다. 2026-11처럼 연-월로 넣으세요.');
  assert.equal(missing('/parties/0/party_id'), '1번째 항목의 당사자 번호(/parties/0/party_id): 꼭 필요한 칸이 빠졌습니다. 기관에서 쓰는 내부 번호를 V-0007 같은 모양으로 넣으세요. 번호를 모르면 지어내지 말고 확인하세요.');
  assert.equal(missing('/case/amount_krw'), '금액(/case/amount_krw): 꼭 필요한 칸이 빠졌습니다. 원 단위 숫자만 넣으세요. 모르는 금액을 0으로 채우지 마세요.');
  assert.equal(missing('/case/stage'), '/case/stage 칸: 꼭 필요한 칸이 빠졌습니다. 값을 확인해 넣으세요.');
  assert.equal(missing('/case/#key'), '이름을 가린 칸(/case/#key): 꼭 필요한 칸이 빠졌습니다. 칸 이름은 여기에 보이지 않습니다. 도구 설명과 비교해도 모르겠으면, 입력 양식을 관리하는 담당자에게 확인하세요.');
  assert.doesNotMatch(missing('/amounts_krw'), /원 단위/);
});

test('guidance is present exactly when locations are', () => {
  const located = detail('pf_deal_invalid: /case/counterparty_ref NAME_SHAPED_ID, /case/hong_gildong extra_forbidden');
  assert.equal(located.domain_error_guidance.length, 2);
  assert.equal(errorContent('m', located).length, 2);
  for (const text of ['pf_deal_invalid', 'pf_deal_invalid: free text', 'pf_deal_invalid: /010/1234/5678 value_error', 'pf_deal_invalid: /case unknown_reason', 'pf_deal_invalid: /case constructor']) {
    const bare = detail(text);
    assert.deepEqual(bare, { domain_error_code: 'pf_deal_invalid' }, text);
    assert.deepEqual(errorContent('m', bare), [{ type: 'text', text: 'm' }], text);
  }
  assert.deepEqual(errorContent('m'), [{ type: 'text', text: 'm' }]);
});

test('name, phone and resident-number shaped text never reaches the guidance', () => {
  const values = ['홍길동', 'HONG-GILDONG', 'hong_gildong', '01012345678', '010-1234-5678', '9001011234567', '900101-1234567'];
  for (const value of values) {
    for (const reason of GUIDED_REASONS) {
      for (const text of [`/case/${value} ${reason}`, `/${value}/counterparty_ref ${reason}`, `/case/counterparty_ref ${reason}, ${value}`, `/case/${value}`]) {
        const found = detail(`pf_deal_invalid: ${text}`);
        assert.ok(!JSON.stringify([found, errorContent('m', found)]).includes(value), `${text}: ${JSON.stringify(found)}`);
      }
    }
  }
});

// Each reason must keep saying its own thing: [reasons, words the sentence needs, words of the opposite or a sibling
// reason that it must not have]. Swapping two sentences fails here.
const INTEGER = ['정수가 아닌', '따옴표 없이 숫자만'];
const RULE = ['규칙에 맞지 않는', '알 수 없습니다', '다른 칸'];
const SAYS = [
  ['FORBIDDEN_FIELD', ['받지 않는 정보', '이 칸을 빼세요', '지어내지 말고'], ['처럼 보이는 값']],
  ['INVALID_OPAQUE_ID', ['쓸 수 없는 값', '영문자로 시작하는 64자 이하', '지어내지 말고', '정해진 값을 고르는 칸'], ['이름처럼']],
  ['NAME_SHAPED_ID', ['이름처럼 보이거나', '사람 이름이나 회사 이름', '지어내지 말고'], []],
  ['KEY_NOT_IDENTIFIER', ['칸 이름으로 쓸 수 없는', '영문 칸 이름'], ['글자가 아닌']],
  ['NON_STRING_KEY', ['글자가 아닌 칸 이름', '영문 칸 이름'], []],
  ['LONG_DIGIT_RUN_PATTERN', ['숫자가 길게 이어진', '금액 칸'], ['자릿수']],
  ['LONG_NUMBER_VALUE', ['자릿수가 너무 긴 숫자', '단위'], []],
  ['NUMERIC_FIELD_NOT_DECIMAL float_type float_parsing decimal_type decimal_parsing', ['숫자로 읽을 수 없는', '쉼표와 단위를 빼고'], ['정수']],
  ['PAYLOAD_TOO_DEEP', ['여러 겹', '겹을 줄이세요'], ['나누어']],
  ['PAYLOAD_TOO_LARGE', ['자료가 너무 많습니다', '나누어 여러 번'], ['겹']],
  ['STRING_TOO_LONG', ['너무 깁니다', '줄여서'], ['모자라']],
  ['RESIDENT_REGISTRATION_NUMBER_PATTERN', ['주민등록번호처럼 보이는'], ['사업자', '전화', '이메일', '카드']],
  ['BUSINESS_REGISTRATION_NUMBER_PATTERN', ['사업자등록번호처럼 보이는'], ['주민', '전화', '이메일', '카드']],
  ['PHONE_NUMBER_PATTERN', ['전화번호처럼 보이는'], ['주민', '사업자', '이메일', '카드']],
  ['EMAIL_ADDRESS_PATTERN', ['이메일 주소처럼 보이는'], ['주민', '사업자', '전화', '카드']],
  ['CARD_NUMBER_PATTERN', ['카드번호처럼 보이는'], ['주민', '사업자', '전화', '이메일']],
  ['missing', ['꼭 필요한 칸이 빠졌습니다'], ['받지 않는']],
  ['extra_forbidden', ['받지 않는 칸', '빼세요'], ['빠졌습니다']],
  ['value_error assertion_error', RULE, []],
  ['int_type int_parsing int_from_float', INTEGER, ['묶으세요']],
  ['string_type', ['글자로 된 값이 아닙니다', '비어 있으면', '숫자라면 따옴표로 묶으세요'], ['따옴표 없이']],
  ['string_too_short', ['글자 수가 모자라'], ['많습니다', '줄여서', '항목']],
  ['string_too_long', ['글자 수가 너무 많습니다', '줄여서'], ['모자라', '항목']],
  ['string_pattern_mismatch', ['정해진 형식에 맞지 않는'], ['정해진 값 가운데']],
  ['bool_type bool_parsing', ['예/아니요', '따옴표 없이 true 또는 false'], ['묶으세요']],
  ['enum literal_error', ['정해진 값 가운데 하나가 아닙니다', '담당자에게 확인'], ['종류를 나타내는']],
  ['greater_than greater_than_equal', ['범위보다 작은 값'], ['큰 값']],
  ['less_than less_than_equal', ['범위보다 큰 값'], ['작은 값']],
  ['multiple_of', ['나누어떨어지지 않는', '단위'], []],
  ['too_short', ['항목 수가 모자랍니다', '빠진 항목'], ['많습니다', '글자']],
  ['too_long', ['항목 수가 너무 많습니다', '필요 없는 항목'], ['모자랍니다', '글자']],
  ['list_type tuple_type set_type', ['목록이 아닌', '대괄호 [ ]'], ['중괄호']],
  ['dict_type model_type model_attributes_type', ['여러 칸을 묶은 값이 아닙니다', '중괄호 { }'], ['대괄호']],
  ['date_type date_parsing date_from_datetime_parsing', ['날짜로 읽을 수 없는', '연-월-일'], ['시각']],
  ['date_from_datetime_inexact', ['시각을 빼고', '2026-11-20'], []],
  ['datetime_type datetime_parsing', ['날짜와 시각으로 읽을 수 없는'], ['빼고']],
  ['union_tag_invalid', ['종류를 나타내는 칸의 값', '정해진 값 가운데'], ['빠졌습니다']],
  ['union_tag_not_found', ['종류를 나타내는 칸이 빠졌습니다'], ['정해진 값']],
  ['none_required', ['비워 두어야', 'null'], []],
];

test('each reason says its own thing and not the opposite', () => {
  assert.deepEqual(SAYS.flatMap(([reasons]) => reasons.split(' ')).sort(), [...GUIDED_REASONS].sort());
  const check = (path, reason, words, not) => {
    const text = locationGuidance({ path, reason });
    for (const word of words) assert.ok(text.includes(word), `${reason} must say "${word}": ${text}`);
    for (const word of not) assert.ok(!text.includes(word), `${reason} must not say "${word}": ${text}`);
  };
  for (const [reasons, words, not] of SAYS) {
    for (const reason of reasons.split(' ')) {
      check('/case/stage', reason, words, not);
      // What was found stays named on fields that get their own way to fix it.
      if (/^(?:RESIDENT|BUSINESS|PHONE|EMAIL|CARD)/.test(reason)) {
        for (const field of ['as_of_date', 'payroll_month', 'amount_krw', 'counterparty_ref', 'category_id']) check(`/case/${field}`, reason, words, not);
      }
    }
  }
});

// Fields named like an ID. Classed by what the installed domains take (see ID_FIELD_KINDS).
const ID_NAME = /_(?:ids?|refs?)$/;
const kindOf = new Map(Object.entries(ID_FIELD_KINDS).flatMap(([kind, names]) => names.map((name) => [name, kind])));

test('every ID-named input field is classed: number, choice, copied or yes/no', () => {
  assert.equal(kindOf.size, Object.values(ID_FIELD_KINDS).flat().length, 'a field is classed twice');
  const names = new Set([...Object.values(LOCATION_FIELD_LISTS).flat(), ...Object.values(FIELDS_BY_TOOL).flatMap(Object.values).flat()].filter((name) => ID_NAME.test(name)));
  // Top-level tool arguments may appear in paths too: keys of the tool input shapes.
  for (const domain of ['pfv', 'funds', 'rnd', 'subsidy', 'labor-hr']) {
    const source = readFileSync(new URL(`../../src/domains/${domain}/tools.ts`, import.meta.url), 'utf8');
    for (const [, name] of source.matchAll(/(?:^|[{,])\s*([a-z0-9_]+_(?:ids?|refs?)): (?:nullable|text|z|workflowId)\b/gm)) names.add(name);
  }
  for (const name of ['workflow_id', 'source_id', 'card_id', 'family_id', 'item_id', 'counterparty_ref']) assert.ok(names.has(name), `${name} not found: the scan is broken`);
  assert.deepEqual([...names].filter((name) => !kindOf.has(name)), [], 'class new ID-named fields in ID_FIELD_KINDS after trying them on the domain');
  assert.deepEqual([...kindOf.keys()].filter((name) => !names.has(name)), [], 'classed but no longer an input field');
});

test('only number fields are told to write a number like V-0007, and never to make one up', () => {
  for (const [name, kind] of kindOf) {
    for (const reason of GUIDED_REASONS) {
      const text = locationGuidance({ path: `/case/${name}`, reason });
      if (text.includes('V-0007')) {
        assert.match(text, /지어내지 말고/, text);
        // The general "leave this field out" text points people to the number fields; it is not about this field.
        if (reason !== 'FORBIDDEN_FIELD') assert.equal(kind, 'number', text);
      }
    }
    if (kind === 'number') for (const reason of ['missing', 'INVALID_OPAQUE_ID', 'NAME_SHAPED_ID']) assert.match(locationGuidance({ path: `/case/${name}`, reason }), /V-0007.*지어내지 말고 확인하세요\.$/);
  }
  const say = (path, reason) => locationGuidance({ path, reason });
  assert.equal(say('/case/category_id', 'INVALID_OPAQUE_ID'), '비목(/case/category_id): 이 칸에 쓸 수 없는 값입니다. 정해진 영문 값 가운데 하나를 넣는 칸입니다. 도구 설명이나 연결 문서에서 쓸 수 있는 값을 확인하세요.');
  assert.equal(say('/workflow_id', 'missing'), '업무 종류(/workflow_id): 꼭 필요한 칸이 빠졌습니다. 도구 설명이나 연결 문서에서 이 칸에 쓸 수 있는 값을 확인해 넣으세요.');
  assert.match(say('/case/counterparty_ref', 'INVALID_OPAQUE_ID'), /영문자로 시작하는 64자 이하/);
  // Not classed yet: the text must fit both a number and a choice.
  assert.match(say('/case/new_thing_id', 'INVALID_OPAQUE_ID'), /번호를 넣는 칸이면.*정해진 값을 고르는 칸이면/);
});

test('number-shaped text on a date, month or amount field also gets the format of that field', () => {
  for (const reason of ['PHONE_NUMBER_PATTERN', 'CARD_NUMBER_PATTERN', 'LONG_DIGIT_RUN_PATTERN']) {
    for (const [path, format] of [['/as_of_date', '2026-11-20처럼'], ['/payroll_month', '2026-11처럼'], ['/case/amount_krw', '원 단위 숫자만']]) {
      const text = locationGuidance({ path, reason });
      assert.ok(text.includes(format) && !text.includes('V-0007'), text);
    }
  }
});

test('hidden containers and nested lists are named from the outside in', () => {
  const where = (path) => locationGuidance({ path, reason: 'missing' }).split(': ')[0];
  assert.equal(where('/deal/#key/0'), '이름을 가린 칸 안의 1번째 항목(/deal/#key/0)');
  assert.equal(where('/deal/#key/0/party_id'), '이름을 가린 칸 안의 1번째 항목의 당사자 번호(/deal/#key/0/party_id)');
  assert.equal(where('/deal/parties/0/#key/1'), '당사자 목록의 1번째 항목 안 이름을 가린 칸 안의 2번째 항목(/deal/parties/0/#key/1)');
  assert.equal(where('/researchers/1/assignments/2/project_ref'), '연구원 목록의 2번째 항목 안 참여 과제 목록의 3번째 항목의 사업(과제) 번호(/researchers/1/assignments/2/project_ref)');
  assert.equal(where('/deal/tranches/#n/lender_party_ids/1'), '트랜치 목록의 한 항목 안 대주 번호의 2번째 항목(/deal/tranches/#n/lender_party_ids/1)');
});

test('the allowed values the guidance points to are in the public contract document', () => {
  const doc = readFileSync(new URL('../../docs/CONSUMER_CONTRACT.md', import.meta.url), 'utf8');
  const section = doc.split('### 정해진 값을 고르는 칸')[1]?.split('\n### ')[0] ?? '';
  for (const name of [...ID_FIELD_KINDS.choice, 'period_unit', 'schema_version']) assert.ok(section.includes(`\`${name}\``), `${name} has no public list of values`);
});
