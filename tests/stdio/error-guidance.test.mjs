// Korean "how to fix it" guidance on domain error locations (src/domains/stdio/error-guidance.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { GUIDED_REASONS, locationGuidance } from '../../dist/domains/stdio/error-guidance.js';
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
    for (const path of ['/case/counterparty_ref', '/case/stage', '/case/#key', '/#key2', '/parties/0', '/parties/#n/party_id', '/0', '/']) {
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
  assert.equal(missing('/parties/0/party_id'), '1번째 항목의 당사자 번호(/parties/0/party_id): 꼭 필요한 칸이 빠졌습니다. V-0007처럼 영문자와 숫자로 된 내부 번호를 쓰세요.');
  assert.equal(missing('/case/amount_krw'), '금액(/case/amount_krw): 꼭 필요한 칸이 빠졌습니다. 원 단위 숫자만 넣으세요. 모르는 금액을 0으로 채우지 마세요.');
  assert.equal(missing('/case/stage'), '/case/stage 칸: 꼭 필요한 칸이 빠졌습니다. 값을 확인해 넣으세요.');
  assert.equal(missing('/case/#key'), '이름을 가린 칸(/case/#key): 꼭 필요한 칸이 빠졌습니다. 칸 이름은 여기에 보이지 않으니, 도구 설명이나 연결 문서의 입력 칸과 비교해 빠진 칸을 찾아 넣으세요.');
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
