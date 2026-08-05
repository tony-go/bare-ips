const path = require('path')
const test = require('brittle')
const ips = require('../lib/sources/ips')
const diagnose = require('../lib/diagnose')
const serialize = require('../lib/json')

const fixtures = path.join(__dirname, 'fixtures')
const tree = path.join(fixtures, 'tree')

const SEGV = path.join(fixtures, 'segv-addon.ips')
const NOT_BARE = path.join(fixtures, 'not-bare.ips')

test('serializes the report and the verdict', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, {
    cwd: tree,
    root: tree,
    uuidOf: () => 'AAAAAAAA-0000-0000-0000-000000000000',
    runtime: '1.30.3'
  })

  const json = serialize(crash, verdict)

  t.is(json.version, 1, 'the shape is versioned')
  t.is(json.time, '2026-08-05T09:10:15.966Z', 'sortable, not Apple local time')
  t.is(json.arch, 'arm64')
  t.alike(json.crash, crash.crash)
  t.is(json.threads.length, crash.threads.length)
})

test('serializes frames with the image name, not an index', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, { cwd: tree, root: tree, runtime: '1.30.3' })

  const json = serialize(crash, verdict)

  t.alike(json.thread.frames[0], {
    index: 0,
    offset: 15460,
    symbol: 'bare_inspector__on_response',
    symbolLocation: 36,
    image: 'bare-inspector.bare'
  })

  t.alike(json.verdict.culprit, {
    index: 0,
    offset: 15460,
    symbol: 'bare_inspector__on_response',
    symbolLocation: 36,
    image: 'bare-inspector.bare'
  })
})

test('serializes a null image without throwing', (t) => {
  const crash = ips.load(NOT_BARE)
  const json = serialize(crash, { culprit: null, resolved: null, identity: null, compat: null })

  t.is(json.verdict.culprit, null)
  t.ok(json.images.some((image) => image.name === null))
})

test('serializes to valid JSON', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, { cwd: tree, root: tree, runtime: '1.30.3' })

  const round = JSON.parse(JSON.stringify(serialize(crash, verdict)))

  t.is(round.verdict.culprit.symbol, 'bare_inspector__on_response')
})
