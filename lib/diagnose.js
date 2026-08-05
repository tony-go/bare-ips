const semver = require('bare-semver')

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

// bare-semver throws on anything it cannot read. A range we cannot evaluate is
// not a claim we can make, so it comes back undetermined.
function satisfies(version, range) {
  try {
    return semver.satisfies(version, range)
  } catch {
    return null
  }
}
