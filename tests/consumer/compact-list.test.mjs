// What compact-list.ts may leave out of an input schema, and what it must not touch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { compactSchema, compactTool } from '../../dist/domains/compact-list.js';

const NULL = { type: 'null' };

test('keywords that rule nothing out go, at any depth', () => {
  assert.deepEqual(compactSchema({ type: 'object', properties: {
    facts: { type: 'object', propertyNames: { type: 'string' }, additionalProperties: {} },
    rows: { type: 'array', items: { type: 'integer', minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER } },
  } }), { type: 'object', properties: { facts: { type: 'object' }, rows: { type: 'array', items: { type: 'integer' } } } });
});

test('an optional input is not also called optional, and a bound past any amount in won goes', () => {
  const text = (description) => ({ type: 'string', description });
  assert.deepEqual(compactSchema({ type: 'object', required: ['a'], properties: { a: text('선택. 가'), b: text('선택. 나'), c: { type: 'integer', maximum: 10 ** 15 } } }),
    { type: 'object', required: ['a'], properties: { a: text('선택. 가'), b: text('나'), c: { type: 'integer' } } });
});

test('a rule that does rule something out stays', () => {
  for (const schema of [
    { type: 'object', additionalProperties: false }, { type: 'object', additionalProperties: { type: 'string' } },
    { type: 'object', propertyNames: { type: 'string', pattern: '^a' } }, { type: 'integer', minimum: 0, maximum: 100 },
    { anyOf: [{ type: 'string' }, { type: 'integer' }] }, { anyOf: [{ const: 'a' }, NULL] }, { anyOf: [{ type: 'string' }, { type: 'integer' }, NULL] },
  ]) assert.deepEqual(compactSchema(schema), schema);
});

test('this or null becomes a pair of types and still takes null, also for a list of values', () => {
  assert.deepEqual(compactSchema({ anyOf: [{ type: 'integer', minimum: 0 }, NULL], description: '원' }), { description: '원', type: ['integer', 'null'], minimum: 0 });
  assert.deepEqual(compactSchema({ anyOf: [{ type: 'string', enum: ['a', 'b'] }, NULL] }), { type: ['string', 'null'], enum: ['a', 'b', null] });
});

test('an input named like a keyword, a default and an example are left alone', () => {
  const schema = { type: 'object', properties: { propertyNames: { type: 'string' }, additionalProperties: { type: 'string' }, maximum: { type: 'number' } },
    default: { propertyNames: { type: 'string' } }, examples: [{ additionalProperties: {} }] };
  assert.deepEqual(compactSchema(schema), schema);
});

test('only a read-only tool loses idempotentHint', () => {
  const tool = (annotations) => compactTool({ name: 'a', inputSchema: { type: 'object' }, annotations }).annotations;
  assert.deepEqual(tool({ readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }), { readOnlyHint: true, destructiveHint: false, openWorldHint: true });
  for (const other of [{ readOnlyHint: false, idempotentHint: true }, { idempotentHint: true }]) assert.deepEqual(tool(other), other);
  assert.equal('annotations' in compactTool({ name: 'a', inputSchema: { type: 'object' } }), false);
});
