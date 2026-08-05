# bare-ips

Crash triage for Bare native addons on macOS. It reads the crash reports written by macOS to `~/Library/Logs/DiagnosticReports`, picks out the ones involving Bare, names the addon that crashed, and correlates it against what is installed in `node_modules` by version, Mach-O UUID, and declared `engines.bare` range.

Reading the stack is the easy part and <https://developer.apple.com/documentation/xcode/diagnosing-issues-using-crash-reports-and-device-logs> already covers it with `xcrun crashlog`. What `bare-ips` adds is the correlation: macOS redacts binary paths in crash reports, so an addon image only gives a filename, and finding the package it belongs to is already most of the diagnosis.

A [CLI](#cli) is also included and provides support for triaging the most recent crash from the command line.

```
npm i [-g] bare-ips
```

## Usage

```js
const ips = require('bare-ips')

const [crash] = ips.list()

const verdict = ips.diagnose(crash)

console.log(verdict.culprit.symbol) // 'bare_inspector__on_response'
console.log(verdict.resolved.package) // 'bare-inspector'
console.log(verdict.identity.match) // false, the installed build differs
```

Or equivalently from the command line:

```console
$ bare-ips
```

```
  ●  bare  SIGSEGV  3 minutes ago

  Blame    bare-inspector.bare
           bare-inspector@6.1.0
           bare_inspector__on_response +36
           KERN_INVALID_ADDRESS at 0x0000000000000052

  ⚠ not the installed build of bare-inspector@6.1.0
    crash 3ef64d6d…   local e800378a…

  Stack
    0  bare-inspector.bare  bare_inspector__on_response +36
    1  bare                 js_inspector_channel_s::send(…) +312
    2  bare                 js_inspector_channel_s::sendNotification(…) +56
      … 3 frames  bare
    6  bare-inspector.bare  bare_inspector_post +104
      … 23 frames  bare, dyld
```

## Diagnosis

A report is in scope if any loaded image is a `*.bare` addon, which also covers `bare-kit` embedded in a host process rather than the `bare` binary itself. Reports outside that scope are never listed, and naming one explicitly is an error.

Three checks run against the crash:

- **Blame**: The topmost frame belonging to an addon. The runtime and libsystem frames around it are scenery.
- **Identity**: The UUID of the image that crashed against the UUID of the build installed on disk, read with `/usr/bin/symbols`. When they differ, the code being debugged is not the code that ran.
- **Compatibility**: The resolved addon's `engines.bare` against the running runtime.

Each check can come back undetermined, when the package is not installed, declares no `engines`, or the range is compound. It then stays quiet rather than guessing.

Symbolication is not implemented: every frame in every report seen so far was already symbolicated by macOS. When it is needed it belongs behind the same UUID check, since symbolicating against a mismatched build silently returns the wrong function name.

## API

#### `const reports = ips.list([options])`

List the Bare crash reports on disk, most recent first. Reports that are not parseable, and reports with no addon images, are omitted.

Options include:

```js
options = {
  directory
}
```

- `directory`: The directory to read reports from. Defaults to `~/Library/Logs/DiagnosticReports`. Only `.ips` files directly inside it are read; the directory is not traversed.

#### `const report = ips.load(filename)`

Parse a single `.ips` file. Throws if the file cannot be read or is not a crash report. The returned report carries `isBare`, the process and exception details, the triggered thread, every thread, and the loaded images.

#### `const verdict = ips.diagnose(report[, options])`

Correlate `report` against what is installed on disk. Returns `{ culprit, resolved, identity, compat }`, where every field but `culprit` may be `null` when the corresponding check is undetermined.

Options include:

```js
options = {
  cwd,
  root,
  platform,
  runtime,
  uuidOf
}
```

- `cwd`: The directory to resolve `node_modules` from. Defaults to the current working directory.
- `root`: The outermost directory to search. The walk never leaves it. Defaults to the filesystem root.
- `platform`: The platform whose prebuilds to look for. Defaults to `'darwin'`.
- `runtime`: The runtime version to check `engines.bare` against. Defaults to the running `Bare.versions.bare`.
- `uuidOf`: A function mapping a binary path and architecture to a UUID. Defaults to reading it with `/usr/bin/symbols`.

#### `const resolved = ips.resolve(image[, options])`

Find the package a `*.bare` image belongs to, returning `{ package, version, engines, path, uuid }` or `null`. Takes the same options as `diagnose()`. When more than one package ships an addon of the same name, the one whose UUID matches the crash wins over the one named after it.

## CLI

#### `bare-ips [flags] [target]`

Triage the most recent Bare crash. `<target>` is a package or addon name to filter by, or a path to a `.ips` file to read directly.

```console
--list
--full
--images
--json
--open
-n <count>
--help|-h
--version|-v
```

##### `--list`

Pick from the recent crashes. On a terminal this is an arrow key selector; anywhere else it prints a plain list, one crash per line.

##### `--full`

Print the whole stack. By default the first frames and every addon frame are shown, and runs of three or more uninteresting frames are folded away.

##### `--images`

Print every loaded image and how it resolves, including the packages whose installed build does not match the one that crashed.

##### `--json`

Print the report and the verdict as JSON. The shape is versioned, timestamps are ISO-8601, and frames carry the image name rather than an index so a single frame stays readable on its own.

##### `--open`

Open the raw `.ips` file instead of printing anything.

##### `-n <count>`

How many crashes to offer with `--list`. Defaults to `10`.

##### Exit codes

| Code | Meaning                                       |
| :--- | :-------------------------------------------- |
| `0`  | A crash was found and printed                 |
| `1`  | No Bare crash found, or the target is not one |
| `2`  | Bad usage                                     |

## License

Apache-2.0
