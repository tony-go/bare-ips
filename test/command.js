const test = require('brittle')
const cli = require('../lib/command')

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
