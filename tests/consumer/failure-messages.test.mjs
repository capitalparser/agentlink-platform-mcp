// A failed domain call says in Korean what happened, for every domain and every kind of failure, and keeps its error code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bridgeError as tax } from '../../dist/domains/tax/bridge.js';
import { bridgeError as rnd } from '../../dist/domains/rnd/bridge.js';
import { bridgeError as subsidy } from '../../dist/domains/subsidy/bridge.js';
import { makeBridgeError } from '../../dist/domains/stdio/client.js';
import * as pfv from '../../dist/domains/pfv/bridge.js';
import * as funds from '../../dist/domains/funds/bridge.js';
import * as labor from '../../dist/domains/labor-hr/bridge.js';

const KINDS = ['UNAVAILABLE', 'TIMEOUT', 'TOOL_ERROR', 'ERROR', 'TOOL_MISSING', 'SCHEMA_MISMATCH', 'TOOL_UNKNOWN', 'OPTION_UNSUPPORTED', 'CONFIG_INVALID'];
const specOf = (module) => Object.values(module).find((value) => value?.codePrefix);
const stdio = (module) => [specOf(module).codePrefix, (kind) => makeBridgeError(specOf(module), kind)];

test('every failure of every domain names the domain and is written in Korean', () => {
  for (const [name, prefix, make] of [
    ['세무', 'TAX', (kind) => tax(`TAX_DOMAIN_${kind}`)],
    ['국가연구개발', 'RND', (kind) => rnd(`RND_DOMAIN_${kind}`)],
    ['보조금', 'SUBSIDY', (kind) => subsidy(`SUBSIDY_DOMAIN_${kind}`)],
    ['PFV', ...stdio(pfv)], ['펀드', ...stdio(funds)], ['인사노무', ...stdio(labor)],
  ]) {
    const messages = KINDS.map((kind) => {
      const { error_code, message } = make(kind);
      assert.equal(error_code, `${prefix}_DOMAIN_${kind}`);
      assert.ok(message.includes(`${name} 도메인`), message);
      assert.doesNotMatch(message.replace('PFV', '').replace('agentlink_bridge_status', '').replace('refresh: true', '').replace('detail', ''), /[A-Za-z]/, message);
      return message;
    });
    assert.equal(new Set(messages).size, KINDS.length, name);
  }
});
