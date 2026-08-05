const path = require('path')
const test = require('brittle')
const ips = require('../lib/sources/ips')
const { isFile, matches } = require('../lib/target')

const fixtures = path.join(__dirname, 'fixtures')

const SEGV = path.join(fixtures, 'segv-addon.ips')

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
