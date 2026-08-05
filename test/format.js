const path = require('path')
const test = require('brittle')
const ips = require('../lib/sources/ips')
const diagnose = require('../lib/diagnose')
const format = require('../lib/format')
const style = require('../lib/style')

const fixtures = path.join(__dirname, 'fixtures')
const tree = path.join(fixtures, 'tree')

const SEGV = path.join(fixtures, 'segv-addon.ips')
const ABORT = path.join(fixtures, 'abort-runtime.ips')
const NOT_BARE = path.join(fixtures, 'not-bare.ips')

const MISMATCHED = {
  cwd: tree,
  root: tree,
  uuidOf: () => 'AAAAAAAA-0000-0000-0000-000000000000',
  runtime: '1.30.3'
}

const QUIET = { cwd: tree, root: tree, runtime: '1.30.3' }

test('renders the diagnosis', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, MISMATCHED)

  const text = format.report(crash, verdict, { width: 80 }).join('\n')

  t.ok(text.includes('bare  SIGSEGV'))
  t.ok(text.includes('Blame    bare-inspector.bare'))
  t.ok(text.includes('bare-inspector@9.9.9'))
  t.ok(text.includes('bare_inspector__on_response +36'))
  t.ok(text.includes('KERN_INVALID_ADDRESS at 0x0000000000000052'))
  t.ok(text.includes('not the installed build'))
  t.ok(text.includes('needs bare >=99.0.0'))
  t.ok(text.includes('… 23 frames  bare, dyld'))
})

test('renders without colors by default', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, QUIET)
  const text = format.report(crash, verdict, { width: 80 }).join('\n')

  t.absent(text.includes('\x1b['), 'no escape codes')
})

test('renders colors when asked', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, QUIET)

  const text = format.report(crash, verdict, { width: 80, painter: style(true) }).join('\n')

  t.ok(text.includes('\x1b['))
})

test('elides C++ arguments before truncating', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, QUIET)
  const text = format.report(crash, verdict, { width: 80 }).join('\n')

  t.ok(
    text.includes('js_inspector_channel_s::send(…) +312'),
    'the qualified name survives, the arguments go'
  )
})

test('falls back to the thread when nothing is to blame', (t) => {
  const crash = ips.load(ABORT)
  const verdict = diagnose(crash, QUIET)
  const text = format.report(crash, verdict, { width: 80 }).join('\n')

  t.ok(text.includes('Blame    thread 0 "brittle"'))
  t.ok(text.includes('abort() called'))
})

test('renders the full stack when asked', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, QUIET)

  const full = format.report(crash, verdict, { width: 80, full: true })
  const folded = format.report(crash, verdict, { width: 80 })

  t.ok(full.length > folded.length)
  t.absent(full.join('\n').includes('… 23 frames'))
})

test('renders a list', (t) => {
  const reports = ips.list({ directory: fixtures })
  const lines = format.list(reports)

  t.is(lines.length, 2)
  t.ok(lines[0].includes('bare'))
  t.ok(lines[0].includes('SIGABRT'))
})

test('keeps every line within the width, folded or not', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, MISMATCHED)

  for (const width of [40, 60, 80, 100]) {
    for (const full of [false, true]) {
      for (const line of format.report(crash, verdict, { width, full })) {
        t.ok(line.length <= width, `width=${width} full=${full} len=${line.length}`)
      }
    }
  }
})

test('counts the repeat suffix against the width budget', (t) => {
  // Folds into a run, so the count suffix is actually rendered
  const image = { name: 'bare-x.bare', addon: true }
  const frames = []

  for (let i = 0; i < 3; i++) {
    frames.push({
      index: i,
      offset: 0,
      symbol: 'lead' + i,
      symbolLocation: 1,
      imageIndex: 0,
      image
    })
  }

  for (let i = 3; i < 8; i++) {
    frames.push({
      index: i,
      offset: 0,
      symbol: 'a'.repeat(200),
      symbolLocation: 1,
      imageIndex: 0,
      image
    })
  }

  const crash = {
    process: { name: 'bare', version: null },
    time: null,
    crash: { signal: 'SIGSEGV', type: null, subtype: null, reason: null, indicator: null },
    thread: { index: 0, name: null, queue: null, frames }
  }

  const verdict = { culprit: null, resolved: null, identity: null, compat: null }
  const lines = format.report(crash, verdict, { width: 80 })

  t.ok(
    lines.some((line) => line.includes('×5')),
    'the run is rendered'
  )

  for (const line of lines) t.ok(line.length <= 80, `len=${line.length}`)
})

test('renders images with their resolution', (t) => {
  const crash = ips.load(SEGV)
  const addon = crash.images.find((i) => i.name === 'bare-inspector.bare')

  const resolved = new Map()
  resolved.set(addon.index, {
    package: 'bare-inspector',
    version: '6.1.0',
    engines: null,
    path: '/somewhere/bare-inspector.bare',
    uuid: 'AAAAAAAA-0000-0000-0000-000000000000'
  })

  const text = format.images(crash, resolved).join('\n')

  t.ok(text.includes('bare-inspector.bare'))
  t.ok(text.includes('bare-inspector@6.1.0'))
  t.ok(text.includes('different build'), 'the uuids disagree')
  t.absent(text.includes('✓'))
})

test('marks an image whose build matches', (t) => {
  const crash = ips.load(SEGV)
  const addon = crash.images.find((i) => i.name === 'bare-inspector.bare')

  const resolved = new Map()
  resolved.set(addon.index, {
    package: 'bare-inspector',
    version: '6.1.0',
    engines: null,
    path: '/somewhere/bare-inspector.bare',
    // The report carries it lowercased, the tool reads it uppercased
    uuid: '3EF64D6D-4EFF-30C9-AB20-5978E97FFC4E'
  })

  const text = format.images(crash, resolved).join('\n')

  t.ok(text.includes('✓'))
  t.absent(text.includes('different build'))
})

test('renders unresolved images without claiming anything', (t) => {
  const crash = ips.load(SEGV)
  const text = format.images(crash, new Map()).join('\n')

  t.ok(text.includes('not resolved'), 'redacted and unfound')
  t.ok(text.includes('/usr/lib/dyld'), 'system paths are not redacted')
  t.absent(text.includes('different build'))
  t.absent(text.includes('✓'))
})

test('renders an image with no name', (t) => {
  const crash = ips.load(NOT_BARE)
  const text = format.images(crash, new Map()).join('\n')

  t.ok(text.includes('???'))
})
