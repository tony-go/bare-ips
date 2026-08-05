const path = require('path')
const test = require('brittle')
const ips = require('../lib/sources/ips')
const diagnose = require('../lib/diagnose')

const fixtures = path.join(__dirname, 'fixtures')
const tree = path.join(fixtures, 'tree')

const SEGV = path.join(fixtures, 'segv-addon.ips')
const ABORT = path.join(fixtures, 'abort-runtime.ips')

test('reports a build mismatch', (t) => {
  const verdict = diagnose(ips.load(SEGV), {
    cwd: tree,
    root: tree,
    uuidOf: () => 'AAAAAAAA-0000-0000-0000-000000000000',
    runtime: '1.30.3'
  })

  t.is(verdict.identity.match, false)
  t.is(verdict.identity.crash, '3ef64d6d-4eff-30c9-ab20-5978e97ffc4e')
  t.is(verdict.identity.local, 'aaaaaaaa-0000-0000-0000-000000000000')
})

test('reports a matching build, case insensitively', (t) => {
  const verdict = diagnose(ips.load(SEGV), {
    cwd: tree,
    root: tree,
    uuidOf: () => '3EF64D6D-4EFF-30C9-AB20-5978E97FFC4E',
    runtime: '1.30.3'
  })

  t.is(verdict.identity.match, true)
})

test('reports an unsatisfied engines range', (t) => {
  const verdict = diagnose(ips.load(SEGV), {
    cwd: tree,
    root: tree,
    uuidOf: () => null,
    runtime: '1.30.3'
  })

  t.is(verdict.compat.satisfied, false)
  t.is(verdict.compat.range, '>=99.0.0')
  t.is(verdict.compat.runtime, '1.30.3')
})

test('reports a satisfied engines range', (t) => {
  const verdict = diagnose(ips.load(SEGV), {
    cwd: tree,
    root: tree,
    uuidOf: () => null,
    runtime: '99.1.0'
  })

  t.is(verdict.compat.satisfied, true)
})

test('stays silent when the identity is undeterminable', (t) => {
  const verdict = diagnose(ips.load(SEGV), {
    cwd: tree,
    root: tree,
    uuidOf: () => null,
    runtime: '1.30.3'
  })

  t.is(verdict.identity, null, 'no local uuid means no claim')
  t.ok(verdict.culprit !== null, 'the culprit is still known')
})

test('stays silent when the package cannot be found', (t) => {
  const verdict = diagnose(ips.load(SEGV), { cwd: '/', runtime: '1.30.3' })

  t.is(verdict.resolved, null)
  t.is(verdict.identity, null)
  t.is(verdict.compat, null)
  t.ok(verdict.culprit !== null)
})

test('stays silent when the runtime version is unknown', (t) => {
  const verdict = diagnose(ips.load(SEGV), {
    cwd: tree,
    root: tree,
    uuidOf: () => null,
    runtime: null
  })

  t.is(verdict.compat, null)
})

test('stays silent when there is nothing to blame', (t) => {
  const verdict = diagnose(ips.load(ABORT), { cwd: tree, root: tree, runtime: '1.30.3' })

  t.is(verdict.culprit, null)
  t.is(verdict.resolved, null)
})

test('satisfies the comparators addons actually use', (t) => {
  const { satisfies } = diagnose

  t.is(satisfies('1.30.3', '>=1.29.0'), true)
  t.is(satisfies('1.28.0', '>=1.29.0'), false)
  t.is(satisfies('1.30.0', '>1.29.0'), true)
  t.is(satisfies('1.29.0', '>1.29.0'), false)
  t.is(satisfies('1.28.0', '<=1.29.0'), true)
  t.is(satisfies('1.30.0', '<=1.29.0'), false)
  t.is(satisfies('1.28.0', '<1.29.0'), true)
  t.is(satisfies('1.29.0', '=1.29.0'), true)
  t.is(satisfies('1.30.0', '=1.29.0'), false)
  t.is(satisfies('1.9.0', '^1.2.3'), true)
  t.is(satisfies('2.0.0', '^1.2.3'), false)
  t.is(satisfies('1.2.9', '~1.2.3'), true)
  t.is(satisfies('1.3.0', '~1.2.3'), false)
  t.is(satisfies('9.9.9', '*'), true)
})

test('stays undetermined on compound ranges rather than answering wrongly', (t) => {
  const { satisfies } = diagnose

  // Answering on the first comparator would be confidently wrong
  t.is(satisfies('5.0.0', '>=1.2.3 <2.0.0'), null)
  t.is(satisfies('2.0.0', '1.2.3 || 2.0.0'), null)
  t.is(satisfies('1.5.0', '1.2.3 - 2.0.0'), null)
})

test('stays undetermined on ranges it does not model', (t) => {
  const { satisfies } = diagnose

  t.is(satisfies('1.5.0', '1.x'), null)
  t.is(satisfies('1.5.0', '>=1'), null)
  t.is(satisfies('1.5.0', 'garbage'), null)
  t.is(satisfies('not-a-version', '>=1.0.0'), null)
})
