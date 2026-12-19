import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { compare } from '../src/core.ts'
import { sample } from '../src/demo.ts'
const doc = (schema: any, input = true) => ({
  openapi: '3.0.3',
  paths: {
    '/a': {
      get: input
        ? { parameters: [{ name: 'x', in: 'query', schema }] }
        : { responses: { 200: { content: { 'application/json': { schema } } } } },
    },
  },
})
const s = { type: 'string' },
  t = { type: 'integer' }
for (const [name, l, r, input, rank] of [
  ['request enum shrinks', { enum: ['a', 'b'] }, { enum: ['a'] }, true, 'break'],
  ['response enum shrinks', { enum: ['a', 'b'] }, { enum: ['a'] }, false, 'info'],
  ['response widened', s, { ...s, nullable: true }, false, 'break'],
  ['request widened', t, { type: 'number' }, true, 'info'],
  ['response narrowed', { type: 'number' }, t, false, 'info'],
  ['request upper bound', { maximum: 2 }, { maximum: 1 }, true, 'break'],
  ['response lower bound', { minimum: 5 }, { minimum: 4 }, false, 'break'],
  ['new required', {}, { required: ['new'], properties: { new: s } }, true, 'break'],
  [
    'response optional',
    { required: ['url'], properties: { url: s } },
    { properties: { url: s } },
    false,
    'break',
  ],
  ['external ref', s, { $ref: 'https://invalid.example/x' }, true, 'review'],
  ['array item', { items: s }, { items: t }, true, 'break'],
  ['unknown combination', { oneOf: [s] }, s, true, 'review'],
] as const)
  test(name, () => assert.equal(compare(doc(l, input), doc(r, input)).changes[0].rank, rank))
test('unchanged sample', () => assert.deepEqual(compare(sample[0], sample[0]).changes, []))
test('escaped pointer and recursive schema', () => {
  const make = (type: string) => {
    const ref = { $ref: '#/components/a~1b~0' }
    return { ...doc(ref), components: { 'a/b~': { properties: { next: ref, name: { type } } } } }
  }
  assert.equal(compare(make('string'), make('number')).changes.length, 1)
})
test('unsupported version', () => assert.throws(() => compare({}, {})))
test('sample CLI exit codes', () => {
  for (const [file, status] of [
    ['base', 0],
    ['next', 2],
    ['missing', 1],
  ] as const)
    assert.equal(
      spawnSync(process.execPath, [
        'dist/specturn.mjs',
        'examples/base.json',
        'examples/' + file + '.json',
        '--check',
      ]).status,
      status,
    )
})
