const path = require('path')
const test = require('brittle')
const ips = require('../lib/sources/ips')
const report = require('../lib/report')

const fixtures = path.join(__dirname, 'fixtures')

const SEGV = path.join(fixtures, 'segv-addon.ips')
const ABORT = path.join(fixtures, 'abort-runtime.ips')

test('blames the topmost addon frame', (t) => {
  const frame = report.culprit(ips.load(SEGV))

  t.is(frame.symbol, 'bare_inspector__on_response')
  t.is(frame.image.name, 'bare-inspector.bare')
})

test('blames nothing when no addon is on the stack', (t) => {
  t.is(report.culprit(ips.load(ABORT)), null)
})

test('folds runtime frames but keeps addon frames', (t) => {
  const crash = ips.load(SEGV)
  const folded = report.fold(crash.thread.frames)

  const kept = folded.filter((f) => f.hidden === undefined)
  const hidden = folded.filter((f) => f.hidden !== undefined)

  t.is(kept.length, 4, 'three leading frames plus the second addon frame')
  t.is(kept[3].symbol, 'bare_inspector_post')
  t.is(hidden.length, 2)
  t.is(hidden[1].hidden, 23)
  t.alike(hidden[1].images, ['bare', 'dyld'])
})

test('folding accounts for every frame', (t) => {
  const crash = ips.load(SEGV)

  const total = report
    .fold(crash.thread.frames)
    .reduce((sum, f) => sum + (f.hidden === undefined ? f.count : f.hidden), 0)

  t.is(total, crash.thread.frames.length)
})

test('collapses repeated frames', (t) => {
  const crash = ips.load(SEGV)
  const folded = report.fold(crash.thread.frames, { lead: 30, minRun: 99 })
  const repeated = folded.filter((f) => f.count > 1)

  t.ok(repeated.length > 0, 'V8 stacks repeat trampolines')
})

test('counts the lead in real frames, not collapsed entries', (t) => {
  const image = { name: 'bare', addon: false }
  const frames = []

  // A ten deep run, then distinct frames
  for (let i = 0; i < 10; i++) {
    frames.push({ index: i, symbol: 'trampoline', symbolLocation: 1, imageIndex: 0, image })
  }

  for (let i = 10; i < 16; i++) {
    frames.push({ index: i, symbol: 'other' + i, symbolLocation: 1, imageIndex: 0, image })
  }

  const folded = report.fold(frames)
  const kept = folded.filter((f) => f.hidden === undefined)

  t.is(kept.length, 1, 'the run alone covers the whole lead')
  t.is(kept[0].count, 10)
  t.is(folded.filter((f) => f.hidden !== undefined).length, 1)
  t.is(folded.find((f) => f.hidden !== undefined).hidden, 6, 'the rest is hidden')
})
