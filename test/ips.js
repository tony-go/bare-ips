const path = require('path')
const test = require('brittle')
const ips = require('../lib/sources/ips')

const fixtures = path.join(__dirname, 'fixtures')

const SEGV = path.join(fixtures, 'segv-addon.ips')
const ABORT = path.join(fixtures, 'abort-runtime.ips')
const NOT_BARE = path.join(fixtures, 'not-bare.ips')

test('parses the header and body split', (t) => {
  const crash = ips.load(SEGV)

  t.is(crash.process.name, 'bare')
  t.is(crash.os, 'macOS 26.5.2 (25F84)')
  t.is(crash.arch, 'arm64')
  t.is(crash.id, '91A8E044-53D2-42E4-9C09-1B5EA3A96A41')
})

test('picks the triggered thread', (t) => {
  const crash = ips.load(SEGV)

  t.is(crash.thread.index, 0)
  t.is(crash.thread.name, 'brittle')
  t.is(crash.thread.queue, 'com.apple.main-thread')
  t.is(crash.thread.triggered, true)
  t.is(crash.thread.frames.length, 30)
})

test('resolves frames to their image', (t) => {
  const crash = ips.load(SEGV)
  const frame = crash.thread.frames[0]

  t.is(frame.symbol, 'bare_inspector__on_response')
  t.is(frame.symbolLocation, 36)
  t.is(frame.image.name, 'bare-inspector.bare')
  t.is(frame.image.uuid, '3ef64d6d-4eff-30c9-ab20-5978e97ffc4e')
})

test('reads the exception subtype on SIGSEGV', (t) => {
  const crash = ips.load(SEGV)

  t.is(crash.crash.type, 'EXC_BAD_ACCESS')
  t.is(crash.crash.signal, 'SIGSEGV')
  t.is(crash.crash.subtype, 'KERN_INVALID_ADDRESS at 0x0000000000000052')
  t.is(crash.crash.indicator, 'Segmentation fault: 11')
  t.is(crash.crash.reason, null)
})

test('flattens asi on SIGABRT, where subtype is null', (t) => {
  const crash = ips.load(ABORT)

  t.is(crash.crash.signal, 'SIGABRT')
  t.is(crash.crash.subtype, null)
  t.is(crash.crash.reason, 'abort() called')
})

test('normalizes an empty app version to null', (t) => {
  t.is(ips.load(SEGV).process.version, null)
})

test('parses Apple local time into a Date', (t) => {
  const crash = ips.load(SEGV)

  t.ok(crash.time instanceof Date)
  t.is(crash.time.toISOString(), '2026-08-05T09:10:15.966Z')
})

test('marks redacted paths and addon images', (t) => {
  const crash = ips.load(SEGV)
  const addon = crash.images.find((i) => i.name === 'bare-inspector.bare')
  const system = crash.images.find((i) => i.name === 'dyld')

  t.is(addon.redacted, true)
  t.is(addon.addon, true)
  t.is(system.redacted, false)
  t.is(system.addon, false)
})

test('survives an image with no path or name', (t) => {
  const crash = ips.load(NOT_BARE)
  const empty = crash.images.filter((image) => image.name === null)

  t.is(empty.length, 1)
  t.is(empty[0].redacted, true)
})

test('detects whether a report is ours', (t) => {
  t.is(ips.load(SEGV).isBare, true)
  t.is(ips.load(ABORT).isBare, true)
  t.is(ips.load(NOT_BARE).isBare, false)
})

test('lists only Bare .ips files, without recursing', (t) => {
  const reports = ips.list({ directory: fixtures })

  t.is(reports.length, 2)

  const names = reports.map((r) => path.basename(r.path))
  t.ok(names.includes('segv-addon.ips'))
  t.ok(names.includes('abort-runtime.ips'))
  t.absent(names.includes('not-bare.ips'), 'not a Bare crash')
  t.absent(names.includes('ignored.diag'), 'not an .ips')
  t.absent(names.includes('nested.ips'), 'lives under Retired/')
})

test('lists most recent first', (t) => {
  const reports = ips.list({ directory: fixtures })

  t.ok(reports[0].time > reports[1].time)
})

test('returns nothing for a missing directory', (t) => {
  t.alike(ips.list({ directory: path.join(fixtures, 'nope') }), [])
})
