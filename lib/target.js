// A target is a file if it looks like a path rather than a package name
exports.isFile = function isFile(target) {
  if (target === null || target === undefined) return false

  return target.endsWith('.ips') || target.includes('/')
}

// Match the process name or any loaded image
exports.matches = function matches(target) {
  const needle = target.toLowerCase()

  return (report) => {
    if ((report.process.name || '').toLowerCase().includes(needle)) return true

    return report.images.some(
      (image) => image.name !== null && image.name.toLowerCase().includes(needle)
    )
  }
}
