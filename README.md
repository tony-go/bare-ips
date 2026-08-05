# bare-ips

Crash triage for Bare native addons on macOS.

When a test crashes you get `exit 139` and nothing else. macOS wrote a full crash
report to `~/Library/Logs/DiagnosticReports`, but reading it costs more than the
analysis is worth. `bare-ips` finds the report, names the addon that crashed, and
checks it against what is actually installed.

```
npm install -g bare-ips
```

## Usage

```
bare-ips                the most recent Bare crash
bare-ips inspector      the most recent crash involving bare-inspector
bare-ips <file.ips>     that report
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

### Options

```
--list        pick from recent crashes
--full        the whole stack, unfolded
--images      every loaded image and how it resolves
--json        structured output
--open        open the raw .ips
-n <count>    how many with --list (default 10)
```

## What it actually does

Reading the stack is the easy part, and `xcrun crashlog` already does it. What no
other tool does is correlate the crash against your `node_modules`:

- **Blame.** The topmost frame belonging to a `*.bare` image. The runtime and
  libsystem frames around it are scenery.
- **Identity.** macOS redacts binary paths in crash reports, so an addon image
  only gives a filename. `bare-ips` finds the package on disk and compares the
  UUID of the build that crashed against the build that is installed. When they
  differ, you are not debugging the code you think you are.
- **Compatibility.** The resolved addon's `engines.bare` against the running
  runtime.

Any of the three can come back undetermined — the package is not installed, it
declares no `engines`, the runtime is unknown. In that case it stays quiet rather
than guessing.

Reports without a single `*.bare` image are not ours: they never appear in
`--list`, and naming one explicitly is an error.

## Notes

Symbolication is not implemented, because it has not been needed: every frame in
every report seen so far was already symbolicated by macOS. When it is, it goes
in `lib/resolve.js`, behind the same UUID check — symbolicating against a
mismatched build silently returns the wrong function name.

UUIDs are read with `/usr/bin/symbols`, which ships with the base system. It does
not need Xcode, and unlike Homebrew's `dwarfdump` it always supports the lookup.

`lib/sources/` is the only place that knows about `.ips` and `~/Library`. An
Android source (`dumpsys dropbox`, tombstones) would produce the same normalized
report and reuse the rest unchanged.

## License

Apache-2.0
