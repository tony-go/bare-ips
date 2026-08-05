const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

// macOS redacts paths, so find the package on disk to recover version and UUID

// Reports use Mach-O arch names, prebuilds use Node ones
const ARCHITECTURES = {
  arm64: 'arm64',
  x86_64: 'x64'
}

exports.resolve = function resolve(image, opts = {}) {
  const {
    cwd = require('process').cwd(),
    // Outermost directory to search, for tests that must not reach ours
    root = null,
    platform = 'darwin',
    uuidOf = exports.uuidOf
  } = opts

  if (image === null || image.name === null || !image.addon) return null

  const arch = ARCHITECTURES[image.arch] || image.arch
  const prebuilds = path.join('prebuilds', `${platform}-${arch}`, image.name)

  // The addon file is usually named after its package
  const expected = image.name.slice(0, -'.bare'.length)

  for (const modules of nodeModules(cwd, root)) {
    const found = []

    for (const name of packages(modules)) {
      const binary = path.join(modules, name, prebuilds)
      if (!exists(binary)) continue

      const pkg = manifest(path.join(modules, name, 'package.json'))
      if (pkg === null) continue

      found.push({
        package: pkg.name || name,
        version: pkg.version || null,
        engines: pkg.engines && pkg.engines.bare ? pkg.engines.bare : null,
        path: binary,
        uuid: null,
        name
      })
    }

    if (found.length === 0) continue

    return pick(found, image, expected, uuidOf)
  }

  return null
}

// Trust the UUID over the name; the wrong package invents a mismatch
function pick(found, image, expected, uuidOf) {
  for (const candidate of found) {
    candidate.uuid = uuidOf(candidate.path, image.arch)
  }

  const chosen =
    found.find(
      (candidate) =>
        candidate.uuid !== null &&
        image.uuid !== null &&
        candidate.uuid.toLowerCase() === image.uuid.toLowerCase()
    ) ||
    found.find((candidate) => candidate.name === expected) ||
    found[0]

  delete chosen.name

  return chosen
}

// /usr/bin/symbols ships with the base system, unlike xcrun dwarfdump
exports.uuidOf = function uuidOf(binary, arch) {
  let result

  try {
    result = spawnSync('/usr/bin/symbols', ['-uuid', binary], {
      encoding: 'utf8'
    })
  } catch {
    return null
  }

  // bare-subprocess ignores the encoding option and hands back a buffer
  if (!result || result.stdout === null || result.stdout === undefined) {
    return null
  }

  for (const line of result.stdout.toString().split('\n')) {
    const match = line.match(/^\s*([0-9A-Fa-f-]{36})\s+(\S+)/)
    if (match === null) continue
    if (arch !== undefined && match[2] !== arch) continue

    return match[1].toLowerCase()
  }

  return null
}

// Walk up from cwd the way require does, never leaving root.
function* nodeModules(cwd, root) {
  let directory = path.resolve(cwd)
  const stop = root === null ? null : path.resolve(root)

  while (true) {
    if (stop !== null && !within(directory, stop)) break

    const modules = path.join(directory, 'node_modules')
    if (exists(modules)) yield modules

    if (directory === stop) break

    const parent = path.dirname(directory)
    if (parent === directory) break
    directory = parent
  }
}

function within(directory, root) {
  return directory === root || directory.startsWith(root + path.sep)
}

// Package names within node_modules, expanding scopes.
function packages(modules) {
  const names = []

  for (const name of readdir(modules)) {
    if (name[0] === '.') continue

    if (name[0] === '@') {
      for (const scoped of readdir(path.join(modules, name))) {
        names.push(`${name}/${scoped}`)
      }

      continue
    }

    names.push(name)
  }

  return names
}

function manifest(filename) {
  try {
    return JSON.parse(fs.readFileSync(filename, 'utf8'))
  } catch {
    return null
  }
}

function readdir(directory) {
  try {
    return fs.readdirSync(directory)
  } catch {
    return []
  }
}

function exists(filename) {
  try {
    fs.statSync(filename)
    return true
  } catch {
    return false
  }
}
