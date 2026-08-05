// Hand-rolled argv parsing. Pure function so it can be tested without spawning.
module.exports = function parse(argv) {
  const opts = {
    help: false,
    version: false,
    target: null,
    list: false,
    full: false,
    images: false,
    json: false,
    open: false,
    count: 10
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]

    // Everything after -- is positional
    if (arg === '--') {
      if (argv[i + 1] !== undefined && opts.target === null) opts.target = argv[i + 1]
      break
    }

    if (arg[0] === '-' && arg.length > 1) {
      const eq = arg.indexOf('=')
      const flag = eq === -1 ? arg : arg.slice(0, eq)
      const inline = eq === -1 ? null : arg.slice(eq + 1)

      switch (flag) {
        case '-h':
        case '--help':
          opts.help = true
          break
        case '-v':
        case '--version':
          opts.version = true
          break
        case '--list':
          opts.list = true
          break
        case '--full':
          opts.full = true
          break
        case '--images':
          opts.images = true
          break
        case '--json':
          opts.json = true
          break
        case '--open':
          opts.open = true
          break
        case '-n':
        case '--count': {
          const value = inline === null ? argv[++i] : inline
          const count = Number(value)
          if (!Number.isInteger(count) || count < 1) {
            throw new Error(`Invalid count: ${value}`)
          }
          opts.count = count
          break
        }
        default:
          throw new Error(`Unknown option: ${flag}`)
      }

      continue
    }

    if (opts.target !== null) throw new Error(`Unexpected argument: ${arg}`)
    opts.target = arg
  }

  return opts
}
