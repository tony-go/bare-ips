#!/usr/bin/env bare
const process = require('process')
const tty = require('tty')
const { spawnSync } = require('child_process')

const cli = require('./lib/command')
const ips = require('./lib/sources/ips')
const diagnose = require('./lib/diagnose')
const { resolve } = require('./lib/resolve')
const { isFile, matches } = require('./lib/target')
const serialize = require('./lib/json')
const format = require('./lib/format')
const style = require('./lib/style')
const select = require('./lib/select')
const pkg = require('./package')

const cmd = cli(main)

try {
  const program = cmd.parse()

  // Nothing awaits the runner, so an escaping rejection would abort the process
  if (program !== null && program.running !== null) {
    program.running.catch((err) => fail(err.message, 1))
  }
} catch (err) {
  // paparam bails on usage errors
  fail(err.message, 2)
}

async function main(cmd) {
  const { target = null } = cmd.args
  const { list, full, images, json, open, version } = cmd.flags

  if (version) return say(`v${pkg.version}`)

  const count = Number(cmd.flags.count ?? 10)
  if (!Number.isInteger(count) || count < 1) {
    return fail(`Invalid count: ${cmd.flags.count}`, 2)
  }

  // Colors depend on where we write, interactivity on where we also read
  const interactive = isatty(0) && isatty(1)
  const painter = style(isatty(1) && !process.env.NO_COLOR)

  let reports

  if (isFile(target)) {
    let report

    try {
      report = ips.load(target)
    } catch (err) {
      return fail(`Cannot read ${target}: ${err.message}`, 1)
    }

    // Strict scope: this tool only speaks about Bare crashes
    if (!report.isBare) {
      return fail(`${target} is not a Bare crash — no addon images in the report.`, 1)
    }

    reports = [report]
  } else {
    reports = ips.list()
    if (target !== null) reports = reports.filter(matches(target))
  }

  if (reports.length === 0) {
    const scope = target === null ? '' : ` matching "${target}"`
    return fail(`No Bare crash reports found${scope}.`, 1)
  }

  const opts = { full, images, json, open }

  if (list) {
    const shown = reports.slice(0, count)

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
