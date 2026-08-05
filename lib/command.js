const { command, arg, flag, summary } = require('paparam')

const pkg = require('../package')

// Kept out of bin.js so the definition can be parsed without running it
module.exports = function cli(run) {
  return command(
    pkg.name,
    summary(pkg.description),
    arg('[target]', 'A package name to filter by, or a path to a .ips file'),
    flag('--version|-v', 'Print the current version'),
    flag('--list', 'Pick from the recent crashes'),
    flag('--full', 'Print the whole stack, unfolded'),
    flag('--images', 'Print every loaded image and how it resolves'),
    flag('--json', 'Print the report and the verdict as JSON'),
    flag('--open', 'Open the raw .ips file'),
    flag('--count|-n <count>', 'How many crashes to offer with --list'),
    run
  )
}
