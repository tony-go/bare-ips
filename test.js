const path = require('path')
const test = require('brittle')

const cli = require('./lib/command')
const ips = require('./lib/sources/ips')
const report = require('./lib/report')
const diagnose = require('./lib/diagnose')
const { resolve } = require('./lib/resolve')
const format = require('./lib/format')
const style = require('./lib/style')
const serialize = require('./lib/json')
const { isFile, matches } = require('./lib/target')

const fixtures = path.join(__dirname, 'test/fixtures')
const tree = path.join(fixtures, 'tree')
const ambiguous = path.join(fixtures, 'ambiguous')

const SEGV = path.join(fixtures, 'segv-addon.ips')
const ABORT = path.join(fixtures, 'abort-runtime.ips')
const NOT_BARE = path.join(fixtures, 'not-bare.ips')

// command definition

const parse = (argv) => cli(() => {}).parse(argv, { run: false })

test('parses nothing into nothing', (t) => {
  const { args, flags } = parse([])

  t.is(args.target, undefined)
  t.is(flags.list, false)
  t.is(flags.json, false)
  t.is(flags.count, undefined)
})

test('parses a positional target', (t) => {
  t.is(parse(['inspector']).args.target, 'inspector')
  t.is(parse(['a.ips']).args.target, 'a.ips')
})

test('parses flags in any order', (t) => {
  const { args, flags } = parse(['--json', 'inspector', '--full'])

  t.is(args.target, 'inspector')
  t.is(flags.json, true)
  t.is(flags.full, true)
})

test('parses a count long or short', (t) => {
  t.is(parse(['-n', '5']).flags.count, '5')
  t.is(parse(['--count', '25']).flags.count, '25')
})

test('exposes every documented flag', (t) => {
  const { flags } = parse([])

  for (const name of ['list', 'full', 'images', 'json', 'open', 'version', 'help']) {
    t.is(flags[name], false, name)
  }
})

test('bails on bad input', (t) => {
  t.exception(() => parse(['--bogus']), /UNKNOWN_FLAG/)
  t.exception(() => parse(['-n']), /INVALID_FLAG/)
  t.exception(() => parse(['one', 'two']), /UNKNOWN_ARG/)
})

// parsing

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

// enumeration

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

// culprit and folding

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

// resolving and diagnosing

test('resolves an addon to its package', (t) => {
  const crash = ips.load(SEGV)
  const image = crash.images.find((i) => i.name === 'bare-inspector.bare')

  const found = resolve(image, { cwd: tree, root: tree, uuidOf: () => 'DEADBEEF' })

  t.is(found.package, 'bare-inspector')
  t.is(found.version, '9.9.9')
  t.is(found.engines, '>=99.0.0')
  t.is(found.uuid, 'DEADBEEF')
})

test('resolves nothing for a non addon image', (t) => {
  const crash = ips.load(SEGV)
  const image = crash.images.find((i) => i.name === 'dyld')

  t.is(resolve(image, { cwd: tree, root: tree }), null)
})

test('resolves nothing when the package is absent', (t) => {
  const crash = ips.load(SEGV)
  const image = crash.images.find((i) => i.name === 'bare-tcp.bare')

  t.is(resolve(image, { cwd: tree, root: tree, uuidOf: () => null }), null)
})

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

// formatting

test('renders the diagnosis', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, {
    cwd: tree,
    root: tree,
    uuidOf: () => 'AAAAAAAA-0000-0000-0000-000000000000',
    runtime: '1.30.3'
  })

  const lines = format.report(crash, verdict, { width: 80 })
  const text = lines.join('\n')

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
  const verdict = diagnose(crash, { cwd: tree, root: tree, runtime: '1.30.3' })
  const text = format.report(crash, verdict, { width: 80 }).join('\n')

  t.absent(text.includes('\x1b['), 'no escape codes')
})

test('renders colors when asked', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, { cwd: tree, root: tree, runtime: '1.30.3' })

  const text = format.report(crash, verdict, { width: 80, painter: style(true) }).join('\n')

  t.ok(text.includes('\x1b['))
})

test('keeps every stack line within the width', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, { cwd: tree, root: tree, runtime: '1.30.3' })

  for (const width of [60, 80, 100]) {
    for (const line of format.report(crash, verdict, { width, full: true })) {
      t.ok(line.length <= width, `${line.length} <= ${width}`)
    }
  }
})

test('elides C++ arguments before truncating', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, { cwd: tree, root: tree, runtime: '1.30.3' })
  const text = format.report(crash, verdict, { width: 80 }).join('\n')

  t.ok(
    text.includes('js_inspector_channel_s::send(…) +312'),
    'the qualified name survives, the arguments go'
  )
})

test('falls back to the thread when nothing is to blame', (t) => {
  const crash = ips.load(ABORT)
  const verdict = diagnose(crash, { cwd: tree, root: tree, runtime: '1.30.3' })
  const text = format.report(crash, verdict, { width: 80 }).join('\n')

  t.ok(text.includes('Blame    thread 0 "brittle"'))
  t.ok(text.includes('abort() called'))
})

test('renders the full stack when asked', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, { cwd: tree, root: tree, runtime: '1.30.3' })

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

// semver ranges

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

// the --json contract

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

// target interpretation

test('tells a file from a package name', (t) => {
  t.is(isFile('a.ips'), true)
  t.is(isFile('./some/path'), true)
  t.is(isFile('/abs/report.ips'), true)
  t.is(isFile('inspector'), false)
  t.is(isFile('bare-inspector'), false)
  t.is(isFile(null), false)
})

test('matches a report on its process name or any image', (t) => {
  const crash = ips.load(SEGV)

  t.is(matches('inspector')(crash), true, 'by image')
  t.is(matches('INSPECTOR')(crash), true, 'case insensitively')
  t.is(matches('bare')(crash), true, 'by process name')
  t.is(matches('sqlite')(crash), false)
})

// the images table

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

// width

test('keeps every line within the width, folded or not', (t) => {
  const crash = ips.load(SEGV)
  const verdict = diagnose(crash, {
    cwd: tree,
    root: tree,
    uuidOf: () => 'AAAAAAAA-0000-0000-0000-000000000000',
    runtime: '1.30.3'
  })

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

// resolution bounds and ambiguity

test('never walks outside root, even when root is not an ancestor', (t) => {
  const crash = ips.load(SEGV)
  const image = crash.images.find((i) => i.name === 'bare-inspector.bare')

  // A root off the cwd chain must not degrade into an unbounded walk
  t.is(resolve(image, { cwd: tree, root: '/nonexistent', uuidOf: () => null }), null)
  t.ok(resolve(image, { cwd: tree, root: tree, uuidOf: () => null }) !== null)
})

test('picks the package whose build matches, not the one named alike', (t) => {
  const image = {
    name: 'twin.bare',
    addon: true,
    arch: 'arm64',
    uuid: 'bbbbbbbb-0000-0000-0000-000000000000'
  }

  const uuids = {}
  uuids[path.join(ambiguous, 'node_modules/twin/prebuilds/darwin-arm64/twin.bare')] =
    'aaaaaaaa-0000-0000-0000-000000000000'
  uuids[path.join(ambiguous, 'node_modules/@scope/twin/prebuilds/darwin-arm64/twin.bare')] =
    'BBBBBBBB-0000-0000-0000-000000000000'

  const found = resolve(image, {
    cwd: ambiguous,
    root: ambiguous,
    uuidOf: (binary) => uuids[binary] || null
  })

  t.is(found.package, '@scope/twin', 'the uuid wins over the name')
  t.is(found.version, '3.0.0')
})

test('falls back to the package named after the addon when uuids say nothing', (t) => {
  const image = { name: 'twin.bare', addon: true, arch: 'arm64', uuid: null }

  const found = resolve(image, {
    cwd: ambiguous,
    root: ambiguous,
    uuidOf: () => null
  })

  t.is(found.package, 'twin')
})

test('does not leak the internal name field', (t) => {
  const image = { name: 'twin.bare', addon: true, arch: 'arm64', uuid: null }
  const found = resolve(image, { cwd: ambiguous, root: ambiguous, uuidOf: () => null })

  t.alike(Object.keys(found).sort(), ['engines', 'package', 'path', 'uuid', 'version'])
})

// folding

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
