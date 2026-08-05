const ips = require('./lib/sources/ips')

exports.list = ips.list
exports.load = ips.load
exports.diagnose = require('./lib/diagnose')
exports.resolve = require('./lib/resolve').resolve
