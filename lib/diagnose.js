const report = require('./report')
const { resolve } = require('./resolve')

// Correlate the crash with what is installed. Undetermined checks stay silent.
module.exports = function diagnose(crash, opts = {}) {
  const { runtime = runtimeVersion(), ...rest } = opts

  const culprit = report.culprit(crash)

  const verdict = {
    culprit,
    resolved: null,
    identity: null,
    compat: null
  }

  if (culprit === null) return verdict

  const resolved = resolve(culprit.image, rest)
  if (resolved === null) return verdict

  verdict.resolved = resolved

  // The build that crashed may not be the build that is installed
  const crashed = culprit.image.uuid
  if (crashed !== null && resolved.uuid !== null) {
    verdict.identity = {
      match: crashed.toLowerCase() === resolved.uuid.toLowerCase(),
      crash: crashed.toLowerCase(),
      local: resolved.uuid.toLowerCase()
    }
  }

  // The addon may declare a runtime it cannot run against
  if (resolved.engines !== null && runtime !== null) {
    const satisfied = satisfies(runtime, resolved.engines)

    if (satisfied !== null) {
      verdict.compat = { satisfied, range: resolved.engines, runtime }
    }
  }

  return verdict
}

// Exposed for testing
module.exports.satisfies = satisfies

function runtimeVersion() {
  if (typeof Bare === 'undefined') return null
  return Bare.versions && Bare.versions.bare ? Bare.versions.bare : null
}

// Anchored both ends: a compound range must come back null, not wrong
function satisfies(version, range) {
  const trimmed = range.trim()

  if (trimmed === '*' || trimmed === '') return true

  const match = trimmed.match(/^(>=|<=|>|<|\^|~|=)?\s*v?(\d+)\.(\d+)\.(\d+)$/)
  if (match === null) return null

  const [, operator = '='] = match
  const target = [Number(match[2]), Number(match[3]), Number(match[4])]

  const current = parse(version)
  if (current === null) return null

  const order = compare(current, target)

  switch (operator) {
    case '>=':
      return order >= 0
    case '>':
      return order > 0
    case '<=':
      return order <= 0
    case '<':
      return order < 0
    case '=':
      return order === 0
    case '^':
      return order >= 0 && current[0] === target[0]
    case '~':
      return order >= 0 && current[0] === target[0] && current[1] === target[1]
    default:
      return null
  }
}

function parse(version) {
  const match = String(version).match(/^v?(\d+)\.(\d+)\.(\d+)/)
  if (match === null) return null

  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function compare(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1
  }

  return 0
}
