const { fold } = require('./report')
const style = require('./style')

// Pure rendering. Width and colors are injected.

const INDENT = '  '
const MAX_IMAGE = 22

exports.report = function report(crash, verdict, opts = {}) {
  const { width = 80, full = false, now = null, painter = style(false) } = opts

  const lines = []

  lines.push('')
  lines.push(INDENT + heading(crash, now, painter))
  lines.push('')

  lines.push(...blame(crash, verdict, width, painter))
  lines.push(...warnings(verdict, width, painter))

  lines.push(INDENT + painter.bold('Stack'))
  lines.push(...stack(crash, full, width, painter))
  lines.push('')

  return lines
}

function heading(crash, now, painter) {
  const parts = [painter.red('●'), painter.bold(crash.process.name || '?')]

  if (crash.process.version !== null) parts.push(painter.dim(crash.process.version))

  parts.push(painter.red(crash.crash.signal || crash.crash.type || 'crashed'))

  const when = relative(crash.time, now)
  if (when !== null) parts.push(painter.dim(when))

  return parts.join('  ')
}

function blame(crash, verdict, width, painter) {
  const lines = []
  const label = 'Blame'.padEnd(9)
  const pad = INDENT + ' '.repeat(label.length)

  // Room left once the label is spent
  const room = Math.max(8, width - pad.length)

  const detail = crash.crash.subtype || crash.crash.reason || crash.crash.indicator

  if (verdict.culprit === null) {
    // No addon on the stack, so point at the thread
    lines.push(INDENT + painter.bold(label) + truncate(thread(crash.thread), room))
    if (detail !== null) lines.push(pad + painter.dim(truncate(detail, room)))
    lines.push('')

    return lines
  }

  const frame = verdict.culprit
  const name = frame.image === null ? '???' : frame.image.name

  lines.push(INDENT + painter.bold(label) + painter.yellow(truncate(name, room)))

  if (verdict.resolved !== null && verdict.resolved.version !== null) {
    const { package: pkg, version } = verdict.resolved
    lines.push(pad + painter.dim(truncate(`${pkg}@${version}`, room)))
  }

  lines.push(pad + shorten(symbol(frame), room))
  if (detail !== null) lines.push(pad + painter.dim(truncate(detail, room)))
  lines.push('')

  return lines
}

function warnings(verdict, width, painter) {
  const lines = []

  // Two for the indent, two for the marker
  const room = Math.max(8, width - INDENT.length - 2)

  if (verdict.identity !== null && !verdict.identity.match) {
    const { package: pkg, version } = verdict.resolved

    lines.push(
      INDENT + painter.yellow('⚠ ') + truncate(`not the installed build of ${pkg}@${version}`, room)
    )
    lines.push(
      INDENT +
        '  ' +
        painter.dim(
          `crash ${short(verdict.identity.crash)}   local ${short(verdict.identity.local)}`
        )
    )
    lines.push('')
  }

  if (verdict.compat !== null && !verdict.compat.satisfied) {
    const { package: pkg, version } = verdict.resolved
    const { range, runtime } = verdict.compat

    lines.push(
      INDENT + painter.yellow('⚠ ') + truncate(`${pkg}@${version} needs bare ${range}`, room)
    )
    lines.push(INDENT + '  ' + painter.dim(`running ${runtime}`))
    lines.push('')
  }

  return lines
}

function stack(crash, full, width, painter) {
  const frames = full
    ? crash.thread.frames.map((frame) => ({ ...frame, count: 1 }))
    : fold(crash.thread.frames)

  const names = frames
    .filter((frame) => frame.hidden === undefined)
    .map((frame) => (frame.image === null ? '???' : frame.image.name).length)

  // Cap the column so the prefix cannot crowd out the symbol
  const column = Math.min(Math.max(0, ...names), MAX_IMAGE, Math.max(6, Math.floor(width / 3)))

  const lines = []

  for (const frame of frames) {
    if (frame.hidden !== undefined) {
      lines.push(
        INDENT + '    ' + painter.dim(`… ${frame.hidden} frames  ${frame.images.join(', ')}`)
      )

      continue
    }

    const index = String(frame.index).padStart(3)
    const name = frame.image === null ? '???' : frame.image.name
    const image = truncate(name, column).padEnd(column)

    // The symbol gets whatever the prefix and suffix leave
    const prefix = `${INDENT}${index}  ${image}  `
    const suffix = frame.count > 1 ? `  ×${frame.count}` : ''
    const room = Math.max(8, width - prefix.length - suffix.length)

    let text = shorten(symbol(frame), room)
    if (suffix !== '') text += painter.dim(suffix)

    const paint = frame.image !== null && frame.image.addon ? painter.yellow : painter.dim

    lines.push(`${INDENT}${painter.dim(index)}  ${paint(image)}  ${text}`)
  }

  return lines
}

exports.list = function list(reports, opts = {}) {
  const { now = null, painter = style(false) } = opts

  const width = Math.max(0, ...reports.map((report) => (report.process.name || '?').length))

  return reports.map((report) => {
    const when = relative(report.time, now) || stamp(report.time)
    const name = (report.process.name || '?').padEnd(width)
    const signal = report.crash.signal || report.crash.type || '?'

    return `${INDENT}${painter.dim(stamp(report.time))}  ${name}  ${painter.red(signal)}  ${painter.dim(when)}`
  })
}

exports.images = function images(crash, resolved, opts = {}) {
  const { painter = style(false) } = opts

  const width = Math.max(0, ...crash.images.map((image) => (image.name || '???').length))

  const lines = [INDENT + painter.bold('Images'), '']

  for (const image of crash.images) {
    const name = (image.name || '???').padEnd(width)
    const found = resolved.get(image.index)

    let detail

    if (found === undefined || found === null) {
      detail = painter.dim(image.redacted ? 'not resolved' : image.path || '')
    } else {
      const version = `${found.package}@${found.version}`
      const same =
        found.uuid !== null &&
        image.uuid !== null &&
        found.uuid.toLowerCase() === image.uuid.toLowerCase()

      detail = same
        ? `${version}  ${painter.green('✓')}`
        : `${version}  ${painter.yellow('⚠ different build')}`
    }

    const paint = image.addon ? painter.yellow : painter.dim
    lines.push(`${INDENT}${paint(name)}  ${detail}`)
  }

  lines.push('')

  return lines
}

function thread(current) {
  if (current.name !== null) return `thread ${current.index} "${current.name}"`
  if (current.queue !== null) return `thread ${current.index} (${current.queue})`

  return `thread ${current.index}`
}

function symbol(frame) {
  if (frame.symbol === null) return `+${frame.offset}`
  if (frame.symbolLocation === null) return frame.symbol

  return `${frame.symbol} +${frame.symbolLocation}`
}

// Drop C++ arguments before truncating; the qualified name is what you grep
function shorten(text, max) {
  if (text.length <= max) return text

  const close = text.lastIndexOf(')')

  if (close !== -1) {
    let depth = 0

    for (let i = close; i >= 0; i--) {
      if (text[i] === ')') depth++
      else if (text[i] === '(') {
        depth--

        if (depth === 0) {
          const elided = text.slice(0, i) + '(…)' + text.slice(close + 1)
          return elided.length <= max ? elided : truncate(elided, max)
        }
      }
    }
  }

  return truncate(text, max)
}

function truncate(text, max) {
  if (max <= 0) return ''
  return text.length <= max ? text : text.slice(0, max - 1) + '…'
}

function short(uuid) {
  return uuid.slice(0, 8) + '…'
}

function stamp(time) {
  if (time === null) return '?'

  const pad = (value) => String(value).padStart(2, '0')

  return (
    `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())} ` +
    `${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`
  )
}

function relative(time, now) {
  if (time === null || now === null) return null

  const seconds = Math.round((now - time.getTime()) / 1000)

  if (seconds < 0) return null
  if (seconds < 60) return 'just now'

  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`

  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`

  const days = Math.round(hours / 24)

  return `${days} day${days === 1 ? '' : 's'} ago`
}
