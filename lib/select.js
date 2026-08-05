const tty = require('tty')
const process = require('process')

const format = require('./format')

// Arrow key picker for --list, only reached on a tty
module.exports = function select(reports, opts = {}) {
  const { painter } = opts

  return new Promise((complete) => {
    const lines = format.list(reports, { now: Date.now(), painter })

    let cursor = 0
    let stdin

    try {
      stdin = new tty.ReadStream(0)
      stdin.setMode(tty.constants.mode.RAW)
    } catch {
      // No usable tty, fall back to the plain list
      console.log(lines.join('\n'))
      return complete(null)
    }

    draw(true)

    stdin.on('data', (data) => {
      const key = data.toString()

      if (key === '\x1b[A' || key === 'k') {
        cursor = cursor === 0 ? reports.length - 1 : cursor - 1
        return draw(false)
      }

      if (key === '\x1b[B' || key === 'j') {
        cursor = cursor === reports.length - 1 ? 0 : cursor + 1
        return draw(false)
      }

      if (key === '\r' || key === '\n') return done(reports[cursor])
      if (key === 'q' || key === '\x03' || key === '\x1b') return done(null)
    })

    // Input closed under us, so there is nothing left to pick
    stdin.on('end', () => done(null))
    stdin.on('error', () => done(null))

    function draw(first) {
      let out = ''

      // Redraw in place rather than scrolling the terminal
      if (!first) out += `\x1b[${lines.length}A`

      for (let i = 0; i < lines.length; i++) {
        const marker = i === cursor ? painter.cyan('❯') : ' '
        out += `\x1b[2K ${marker}${lines[i]}\n`
      }

      process.stdout.write(out)
    }

    let settled = false

    function done(picked) {
      if (settled) return
      settled = true

      try {
        stdin.setMode(tty.constants.mode.NORMAL)
        stdin.destroy()
      } catch {
        // Nothing left to restore
      }

      complete(picked)
    }
  })
}
