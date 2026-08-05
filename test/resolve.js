const path = require('path')
const test = require('brittle')
const ips = require('../lib/sources/ips')
const { resolve } = require('../lib/resolve')

const fixtures = path.join(__dirname, 'fixtures')
const tree = path.join(fixtures, 'tree')
const ambiguous = path.join(fixtures, 'ambiguous')

const SEGV = path.join(fixtures, 'segv-addon.ips')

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
