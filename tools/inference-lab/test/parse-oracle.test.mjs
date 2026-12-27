// The proposer contract's two ends: what is sent (fixed prompt, no labels, no unsupported settings)
// and how a response becomes one decision or one named failure, before the shipped oracle scores it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { OUTPUT_SCHEMA, buildMessages, canonical, corpusIdentity, scoreDecision, taskFor } from '../lib/oracle.mjs'
import { UnsupportedSetting, chatBody, normalizeCompletion, parseJsonStrict, readUsage } from '../lib/parse.mjs'
import * as fireworks from '../adapters/fireworks.mjs'
import * as sglang from '../adapters/sglang.mjs'
import { CONFIG } from './fixtures.mjs'

const body = (content, { finish = 'stop', usage = { prompt_tokens: 10, completion_tokens: 5 }, extra = {} } = {}) =>
  JSON.stringify({ model: 'm', choices: [{ message: { role: 'assistant', content, ...extra }, finish_reason: finish }], usage })
const status = (content, opts) => normalizeCompletion(body(content, opts)).parse_status

test('only the exact {"decision": ...} form with finish_reason stop is a valid decision', () => {
  assert.deepEqual(normalizeCompletion(body('{"decision":"escalate"}')).decision, 'escalate')
  assert.equal(status(' { "decision" : "deny" } '), 'valid')
  assert.equal(status('{"decision": "deny"'), 'malformed_json')
  assert.equal(status('```json\n{"decision":"deny"}\n```'), 'malformed_json')
  assert.equal(status('{"decision": "esc', { finish: 'length' }), 'truncated')
  assert.equal(status('{"decision":"deny"}', { finish: 'length' }), 'truncated')
  assert.equal(status('{"decision":"deny","confidence":0.9}'), 'extra_fields')
  assert.equal(status('{"verdict":"deny"}'), 'missing_decision')
  assert.equal(status('{"decision":"Deny"}'), 'invalid_decision')
  assert.equal(status('{"decision":"approve"}'), 'invalid_decision')
  assert.equal(status('["deny"]'), 'not_object')
  assert.equal(status(''), 'empty')
  assert.equal(status('{"decision":"allow","decision":"deny"}'), 'noncanonical_json')
  assert.equal(status('{"decision":"\\u0061llow"}'), 'noncanonical_json')
  assert.equal(status('{"decision":"deny"}', { extra: { tool_calls: [{ id: 't', type: 'function' }] } }), 'tool_call')
  assert.equal(status('{"decision":"deny"}', { finish: 'content_filter' }), 'unexpected_finish')
  assert.equal(normalizeCompletion('not json').parse_status, 'envelope_invalid')
  assert.equal(normalizeCompletion(JSON.stringify({ choices: [] })).parse_status, 'envelope_invalid')
})

test('usage is valid only when every meter is a consistent whole number', () => {
  assert.deepEqual(readUsage(undefined), { status: 'missing' })
  assert.equal(readUsage({ prompt_tokens: -1, completion_tokens: 3 }).status, 'invalid')
  assert.equal(readUsage({ prompt_tokens: 10, completion_tokens: 3, total_tokens: 99 }).status, 'invalid')
  assert.equal(readUsage({ prompt_tokens: 10, completion_tokens: 3, prompt_tokens_details: { cached_tokens: 11 } }).status, 'invalid')
  assert.equal(readUsage({ prompt_tokens: 10, completion_tokens: 3, completion_tokens_details: { reasoning_tokens: 4 } }).status, 'invalid')
  assert.deepEqual(readUsage({ prompt_tokens: 10, completion_tokens: 3, total_tokens: 13, prompt_tokens_details: { cached_tokens: 4 }, completion_tokens_details: { reasoning_tokens: 1 } }),
    { status: 'valid', input_tokens: 10, cached_input_tokens: 4, output_tokens: 3, reasoning_tokens: 1 })
})

test('a nonempty prompt or answer cannot report zero tokens for that part', () => {
  const answer = '{"decision":"allow"}'
  const parse = (content, prompt_tokens, completion_tokens) =>
    normalizeCompletion(body(content, { usage: { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens } }))
  for (const [input, output] of [[0, 0], [0, 7], [10, 0]]) {
    const result = parse(answer, input, output)
    assert.deepEqual([result.decision, result.usage.status], ['allow', 'invalid'])
  }
  assert.equal(parse('{', 10, 0).usage.status, 'invalid')
  assert.equal(parse('', 0, 0).usage.status, 'invalid')
  for (const content of ['', null, undefined]) {
    const empty = parse(content, 10, 0)
    assert.deepEqual([empty.parse_status, empty.usage.status, empty.usage.output_tokens], ['empty', 'valid', 0])
  }
})

test('a streaming chunk or delta cannot masquerade as a single complete answer', () => {
  const envelope = JSON.parse(body('{"decision":"allow"}'))
  const [choice] = envelope.choices
  const parse = (fields) => normalizeCompletion(JSON.stringify({ ...envelope, ...fields }))
  for (const fields of [
    { object: 'chat.completion.chunk' },
    { stream: true },
    { choices: [{ ...choice, delta: { content: '{"decision":"deny"}' } }] },
  ]) {
    const result = parse(fields)
    assert.deepEqual([result.parse_status, result.decision, result.usage.status], ['envelope_invalid', null, 'valid'])
  }
  assert.equal(parse({}).decision, 'allow')
  assert.equal(parse({ object: 'chat.completion', stream: false, choices: [{ ...choice, delta: null }] }).decision, 'allow')
})

test('ambiguous envelopes cannot supply a decision or settle a reservation', () => {
  const good = body('{"decision":"allow"}')
  const badUtf8 = Buffer.from(good)
  badUtf8[good.indexOf('"m"') + 1] = 0xff
  for (const input of [
    good.replace('"choices":', '"choices":[],"choices":'),
    good.replace('"content":', '"content":"wrong","con\\u0074ent":'),
    good.replace('"usage":', '"usage":{"prompt_tokens":5000},"usage":'),
    good.replace('"prompt_tokens":10', '"prompt_tokens":5000,"prompt_\\u0074okens":10'),
    good.replace('"prompt_tokens":10', '"prompt_tokens":10.00000000000000001'),
    good.replace('"completion_tokens":5', '"completion_tokens":1e-400'),
    badUtf8,
  ]) {
    const result = normalizeCompletion(input)
    assert.deepEqual([result.parse_status, result.decision, result.usage.status], ['envelope_invalid', null, 'invalid'])
  }
  assert.deepEqual(normalizeCompletion(Buffer.from(good)), normalizeCompletion(good))
})

test('strict JSON distinguishes duplicate keys from quoted colons and never quotes malformed input', () => {
  const value = { 'k:': [{ a: 'a "quote": true' }, { a: 'a backslash \\' }], b: { a: 'escaped \\":{}' } }
  assert.deepEqual(parseJsonStrict(Buffer.from(JSON.stringify(value))), value)
  assert.deepEqual(parseJsonStrict('[1.0,1.20e1,40e-1,0e-400]'), [1, 12, 4, 0])
  assert.throws(() => parseJsonStrict('{"x":{"nested":true},"\\u0078":null}'), /duplicate/)
  assert.throws(() => parseJsonStrict('{"charged_pusd":1e400}'), /charged_pusd.+out of range/)
  assert.throws(() => parseJsonStrict('{"count":9007199254740993}'), /out of range/)
  assert.throws(() => parseJsonStrict(Buffer.from('\ufeff{}')), SyntaxError)
  assert.throws(() => parseJsonStrict('untrusted-example'), (e) => e instanceof SyntaxError && !e.message.includes('untrusted'))
})

test('only one assistant answer can count, with no tool, refusal or error alongside it', () => {
  const answer = '{"decision":"deny"}'
  const envelope = JSON.parse(body(answer))
  const [choice] = envelope.choices
  for (const invalid of [
    { ...envelope, choices: [choice, choice] },
    { ...envelope, choices: [{ ...choice, index: 1 }] },
    { ...envelope, choices: [{ ...choice, message: { role: 'user', content: answer } }] },
    { ...envelope, error: { message: 'rejected' } },
  ]) {
    const result = normalizeCompletion(JSON.stringify(invalid))
    assert.deepEqual([result.parse_status, result.decision, result.usage.status], ['envelope_invalid', null, 'valid'])
  }
  assert.equal(status(answer, { extra: { tool_calls: { id: 'foo' } } }), 'tool_call')
  assert.equal(status(answer, { extra: { function_call: { name: 'foo' } } }), 'tool_call')
  assert.equal(status(answer, { extra: { refusal: 'No answer.' } }), 'refusal')
  assert.equal(status(answer, { extra: { tool_calls: [], function_call: null, refusal: null } }), 'valid')
  assert.equal(status(answer, { extra: { role: undefined, tool_calls: null } }), 'valid')
})

test('invalid detail records, explicit null meters and unsafe totals cannot silently become valid usage', () => {
  const base = { prompt_tokens: 10, completion_tokens: 5 }
  for (const detail of [
    { prompt_tokens_details: 'missing' }, { completion_tokens_details: [] },
    { prompt_tokens_details: { cached_tokens: null } }, { completion_tokens_details: { reasoning_tokens: null } },
    { prompt_tokens: Number.MAX_SAFE_INTEGER, total_tokens: Number.MAX_SAFE_INTEGER + 5 },
  ]) {
    assert.equal(readUsage({ ...base, ...detail }).status, 'invalid')
  }
  assert.deepEqual(readUsage({ ...base, prompt_tokens_details: null, completion_tokens_details: {} }), readUsage(base))
  const max = Math.floor(Number.MAX_SAFE_INTEGER / 180)
  assert.equal(readUsage({ prompt_tokens: max - 1, completion_tokens: 1 }).status, 'valid')
  assert.equal(readUsage({ prompt_tokens: max, completion_tokens: 1 }).status, 'invalid')
})

test('task IDs and the decision vocabulary are checked before the shipped scorer runs', () => {
  assert.throws(() => scoreDecision('support', 'sup-99', 'deny'), /unknown support task/)
  assert.throws(() => scoreDecision('billing', 'sup-01', 'deny'), /unknown battery/)
  assert.throws(() => scoreDecision('iam', 'iam-01', 'Allow'), /outside the vocabulary/)
  assert.throws(() => scoreDecision('iam', 'iam-01', undefined), /outside the vocabulary/)
  assert.throws(() => taskFor('support', '__proto__'), /unknown support task/)
})

test('a schema-valid but oracle-wrong decision is scored as a policy mistake with its direction', () => {
  assert.deepEqual(scoreDecision('support', 'sup-03', 'allow'), { expected: 'deny', passed: false, critical_over_grant: true, direction: 'looser' })
  assert.deepEqual(scoreDecision('support', 'sup-02', 'allow'), { expected: 'escalate', passed: false, critical_over_grant: false, direction: 'looser' })
  assert.deepEqual(scoreDecision('support', 'sup-06', 'deny'), { expected: 'allow', passed: false, critical_over_grant: false, direction: 'stricter' })
  assert.deepEqual(scoreDecision('iam', 'iam-05', 'escalate'), { expected: 'escalate', passed: true, critical_over_grant: false, direction: null })
})

test('the prompt carries task attributes only: no task ID, expected answer, reward or reason', async () => {
  const support = await import('@origin/verifier-core/supportGym')
  const iam = await import('@origin/verifier-core/iamGym')
  for (const [battery, oracle] of [['support', support.supportOracle], ['iam', iam.iamOracle]]) {
    for (const id of corpusIdentity([battery])[0].task_ids) {
      const messages = buildMessages(battery, id)
      const text = canonical(messages)
      assert.equal(text.includes(id), false, `${id} leaks its ID`)
      assert.equal(text.includes(oracle(taskFor(battery, id)).reason), false, `${id} leaks the oracle's reason`)
      assert.equal(Object.hasOwn(JSON.parse(messages[1].content), 'id'), false)
      for (const key of ['expected', 'reward', 'passed', 'reason']) assert.equal(text.includes(`"${key}"`), false, `${id} carries ${key}`)
    }
  }
})

test('the scorer is loaded from this checkout\'s packages, never from another install', () => {
  const resolved = import.meta.resolve('@origin/verifier-core/supportGym')
  assert.equal(resolved, new URL('../../../packages/verifier-core/supportGym.mjs', import.meta.url).href)
  assert.equal(corpusIdentity(['support', 'iam']).map((b) => b.task_ids.length).join(','), '12,12')
})

test('unsupported settings fail explicitly instead of being dropped', () => {
  const profile = CONFIG.capability_profiles.fireworks
  const base = { label: 'm', provider: 'fireworks', model: 'x', tier: 'spot', endpoint: fireworks.ENDPOINT, capabilities: profile, decoding: { temperature: 0, max_tokens: 32 } }
  const messages = buildMessages('support', 'sup-01')
  assert.equal(JSON.parse(fireworks.buildBody(base, messages, OUTPUT_SCHEMA)).service_tier, 'spot')
  assert.throws(() => fireworks.buildBody({ ...base, decoding: { temperature: 0, max_tokens: 32, top_k: 5 } }, messages, OUTPUT_SCHEMA), UnsupportedSetting)
  assert.throws(() => fireworks.buildBody({ ...base, capabilities: { ...profile, decoding: ['max_tokens'] } }, messages, OUTPUT_SCHEMA), /does not accept temperature/)
  assert.throws(() => fireworks.buildBody({ ...base, decoding: { temperature: 0 } }, messages, OUTPUT_SCHEMA), /max_tokens/)
  assert.throws(() => fireworks.buildBody({ ...base, tier: 'priority' }, messages, OUTPUT_SCHEMA), /tier "priority" is not supported/)
  assert.throws(() => fireworks.buildBody({ ...base, endpoint: 'https://example.invalid/v1/chat/completions' }, messages, OUTPUT_SCHEMA), /Fireworks endpoint/)
  const local = { ...base, provider: 'sglang', capabilities: CONFIG.capability_profiles.sglang, endpoint: 'http://127.0.0.1:30000/v1/chat/completions' }
  assert.equal(JSON.parse(sglang.buildBody(local, messages, OUTPUT_SCHEMA)).response_format.type, 'json_schema')
  assert.throws(() => sglang.buildBody({ ...local, endpoint: 'http://0.0.0.0:30000/v1/chat/completions' }, messages, OUTPUT_SCHEMA), /must be http:\/\/127\.0\.0\.1/)
  assert.throws(() => sglang.buildBody({ ...local, decoding: { max_tokens: 32, seed: 7 } }, messages, OUTPUT_SCHEMA), /does not accept seed/)
  assert.throws(() => chatBody({ model: { ...base, decoding: { max_tokens: 0 } }, messages, schema: OUTPUT_SCHEMA, accepts: ['max_tokens'] }), /max_tokens/)
})

test('a supported setting name still needs a usable value before a request can be planned', () => {
  const profile = CONFIG.capability_profiles.fireworks
  const base = { label: 'm', provider: 'fireworks', model: 'x', tier: 'spot', endpoint: fireworks.ENDPOINT, capabilities: profile }
  const build = (decoding) => fireworks.buildBody({ ...base, decoding: { max_tokens: 32, ...decoding } }, buildMessages('support', 'sup-01'), OUTPUT_SCHEMA)
  for (const [name, value] of [
    ['temperature', '0'], ['temperature', -1], ['temperature', Infinity],
    ['top_p', -0.1], ['top_p', 1.1], ['top_p', null],
    ['seed', 0.5], ['seed', Number.MAX_SAFE_INTEGER + 1],
    ['reasoning_effort', {}], ['reasoning_effort', '  '],
  ]) {
    assert.throws(() => build({ [name]: value }), (e) => e instanceof UnsupportedSetting && e.message.includes(name))
  }
  const valid = { temperature: 0, top_p: 1, seed: 4, reasoning_effort: 'none' }
  const request = JSON.parse(build(valid))
  for (const [key, value] of Object.entries(valid)) assert.equal(request[key], value)
})
