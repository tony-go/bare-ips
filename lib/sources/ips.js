const fs = require('fs')
const path = require('path')
const os = require('os')

// The only module that knows about macOS, ~/Library and the .ips format.

const DEFAULT_DIRECTORY = path.join(os.homedir(), 'Library/Logs/DiagnosticReports')

exports.DEFAULT_DIRECTORY = DEFAULT_DIRECTORY

// Most recent first. Match .ips only and do not recurse.
exports.list = function list(opts = {}) {
  const { directory = DEFAULT_DIRECTORY } = opts

  let names

  try {
    names = fs.readdirSync(directory)
  } catch {
    return []
  }

  const reports = []

  for (const name of names) {
    if (!name.endsWith('.ips')) continue

    const filename = path.join(directory, name)

    let report

    try {
      report = exports.load(filename)
    } catch {
      // Unparseable is undiagnosable
      continue
    }

    if (report.isBare) reports.push(report)
  }

  return reports.sort((a, b) => b.time - a.time)
}

// Parse one .ips into the normalized shape.
exports.load = function load(filename) {
  const contents = fs.readFileSync(filename, 'utf8')

  // Line one is a metadata header, the rest is the body
  const split = contents.indexOf('\n')
  if (split === -1) throw new Error(`Not a crash report: ${filename}`)

  const header = JSON.parse(contents.slice(0, split))
  const body = JSON.parse(contents.slice(split + 1))

  return normalize(header, body, filename)
}

function normalize(header, body, filename) {
  const images = (body.usedImages || []).map((image, index) => ({
    index,
    name: image.name || null,
    path: image.path || null,
    base: image.base,
    size: image.size,
    uuid: image.uuid || null,
    arch: image.arch || null,
    // macOS redacts user paths as /Users/USER/*/<name>
    redacted: !image.path || image.path.includes('/*/'),
    addon: typeof image.name === 'string' && image.name.endsWith('.bare')
  }))

  const threads = (body.threads || []).map((thread, index) => ({
    index,
    name: thread.name || null,
    queue: thread.queue || null,
    triggered: thread.triggered === true,
    frames: (thread.frames || []).map((frame, position) => ({
      index: position,
      offset: frame.imageOffset,
      symbol: frame.symbol || null,
      symbolLocation: frame.symbolLocation ?? null,
      imageIndex: frame.imageIndex,
      image: images[frame.imageIndex] || null
    }))
  }))

  const triggered = threads.find((thread) => thread.triggered) ||
    threads[body.faultingThread] ||
    threads[0] || { index: 0, name: null, queue: null, frames: [] }

  const exception = body.exception || {}

  return {
    id: header.incident_id || null,
    path: filename,
    time: parseTime(body.captureTime || header.timestamp),
    isBare: images.some((image) => image.addon),
    process: {
      name: body.procName || header.app_name || null,
      pid: body.pid ?? null,
      path: body.procPath || null,
      version: version(header, body),
      parent: body.parentProc || null,
      responsible: body.responsibleProc || null
    },
    os: header.os_version || null,
    arch: images.length > 0 ? images[0].arch : null,
    crash: {
      type: exception.type || null,
      signal: exception.signal || null,
      subtype: exception.subtype || null,
      indicator: body.termination ? body.termination.indicator || null : null,
      // On SIGABRT the useful detail lives in asi, not in the subtype
      reason: reason(body.asi)
    },
    thread: triggered,
    threads,
    images
  }
}

function version(header, body) {
  if (body.bundleInfo && body.bundleInfo.CFBundleShortVersionString) {
    return body.bundleInfo.CFBundleShortVersionString
  }

  // A bare binary carries empty version strings rather than absent ones
  return header.app_version || null
}

function reason(asi) {
  if (!asi) return null

  for (const messages of Object.values(asi)) {
    if (Array.isArray(messages) && messages.length > 0) return messages[0]
  }

  return null
}

// Apple local time is not parseable by Date; rewrite as ISO-8601
function parseTime(time) {
  if (typeof time !== 'string') return null

  const match = time.match(
    /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.(\d+))? ([+-]\d{2})(\d{2})$/
  )

  if (match === null) return null

  const [, date, clock, fraction = '0', hours, minutes] = match
  const milliseconds = fraction.slice(0, 3).padEnd(3, '0')

  const parsed = new Date(`${date}T${clock}.${milliseconds}${hours}:${minutes}`)

  return isNaN(parsed.getTime()) ? null : parsed
}
