// Minimal ANSI, disabled off a tty or under NO_COLOR

const CODES = {
  bold: [1, 22],
  dim: [2, 22],
  red: [31, 39],
  green: [32, 39],
  yellow: [33, 39],
  cyan: [36, 39]
}

module.exports = function style(enabled) {
  const painter = {}

  for (const [name, [on, off]] of Object.entries(CODES)) {
    painter[name] = enabled ? (text) => `\x1b[${on}m${text}\x1b[${off}m` : (text) => text
  }

  painter.enabled = enabled

  return painter
}
