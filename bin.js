#!/usr/bin/env bare
const process = require('process')
const tty = require('tty')
const { spawnSync } = require('child_process')

const parse = require('./lib/argv')
const ips = require('./lib/sources/ips')
const diagnose = require('./lib/diagnose')
const { resolve } = require('./lib/resolve')
const { isFile, matches } = require('./lib/target')
const serialize = require('./lib/json')
const format = require('./lib/format')
const style = require('./lib/style')
const select = require('./lib/select')
const pkg = require('./package')

const USAGE = `Usage: bare-ips [target] [options]

  bare-ips                the most recent Bare crash
  bare-ips inspector      the most recent crash involving bare-inspector
  bare-ips <file.ips>     that report

Options:
  --list        pick from recent crashes
  --full        the whole stack, unfolded
  --images      every loaded image and how it resolves
  --json        structured output
  --open        open the raw .ips
  -n <count>    how many with --list (default 10)
  -h, --help    this message
  -v, --version print the version`

// Nothing awaits main(), so a rejection would abort with a raw stack trace
main().catch((err) => fail(err.message, 1))

async function main() {
  let opts

  try {
    opts = parse(process.argv.slice(2))
  } catch (err) {
    return fail(err.message, 2)
  }

  if (opts.help) return say(USAGE)
  if (opts.version) return say(`v${pkg.version}`)

  // Colors depend on where we write, interactivity on where we also read
  const interactive = isatty(0) && isatty(1)
  const painter = style(isatty(1) && !process.env.NO_COLOR)

  let reports

  if (isFile(opts.target)) {
    let report

    try {
      report = ips.load(opts.target)
    } catch (err) {
      return fail(`Cannot read ${opts.target}: ${err.message}`, 1)
    }

    // Strict scope: this tool only speaks about Bare crashes
    if (!report.isBare) {
      return fail(`${opts.target} is not a Bare crash — no addon images in the report.`, 1)
    }

    reports = [report]
  } else {
    reports = ips.list()
    if (opts.target !== null) reports = reports.filter(matches(opts.target))
  }

  if (reports.length === 0) {
    const scope = opts.target === null ? '' : ` matching "${opts.target}"`
    return fail(`No Bare crash reports found${scope}.`, 1)
  }

  if (opts.list) {
    const shown = reports.slice(0, opts.count)

    if (!interactive || shown.length === 1) {
      return say(format.list(shown, { now: Date.now(), painter }).join('\n'))
    }

    const picked = await select(shown, { painter })
    if (picked === null) return
    return show(picked, opts, painter)
  }

  return show(reports[0], opts, painter)
}

function show(report, opts, painter) {
  if (opts.open) {
    spawnSync('/usr/bin/open', [report.path])
    return
  }

  const verdict = diagnose(report)

  if (opts.json) {
    return say(JSON.stringify(serialize(report, verdict), null, 2))
  }

  const width = Math.min(process.stdout.columns || 80, 100)

  say(
    format.report(report, verdict, { width, full: opts.full, now: Date.now(), painter }).join('\n')
  )

  if (opts.images) {
    const resolved = new Map()
    for (const image of report.images) {
      resolved.set(image.index, resolve(image))
    }

    say(format.images(report, resolved, { painter }).join('\n'))
  }
}

function isatty(fd) {
  try {
    return tty.isatty(fd)
  } catch {
    return false
  }
}

function say(message) {
  console.log(message)
}

function fail(message, code) {
  console.error(`bare-ips: ${message}`)
  process.exitCode = code
}
