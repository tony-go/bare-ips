interface Image {
  index: number
  name: string | null
  path: string | null
  base: number
  size: number
  uuid: string | null
  arch: string | null
  /** macOS redacts user paths, so the binary has to be found on disk. */
  redacted: boolean
  /** A Bare addon, i.e. a `*.bare` image. */
  addon: boolean
}

interface Frame {
  index: number
  offset: number
  symbol: string | null
  symbolLocation: number | null
  imageIndex: number
  image: Image | null
}

interface Thread {
  index: number
  name: string | null
  queue: string | null
  triggered: boolean
  frames: Frame[]
}

interface Report {
  id: string | null
  path: string
  time: Date | null
  /** Whether any loaded image is a Bare addon. */
  isBare: boolean
  process: {
    name: string | null
    pid: number | null
    path: string | null
    version: string | null
    parent: string | null
    responsible: string | null
  }
  os: string | null
  arch: string | null
  crash: {
    type: string | null
    signal: string | null
    subtype: string | null
    indicator: string | null
    /** Flattened from `asi`, where SIGABRT keeps its reason. */
    reason: string | null
  }
  thread: Thread
  threads: Thread[]
  images: Image[]
}

interface Resolved {
  package: string
  version: string | null
  engines: string | null
  path: string
  uuid: string | null
}

interface Verdict {
  /** The topmost frame belonging to an addon. */
  culprit: Frame | null
  resolved: Resolved | null
  /** Null when the comparison cannot be made. */
  identity: { match: boolean; crash: string; local: string } | null
  /** Null when the range or the runtime is unknown. */
  compat: { satisfied: boolean; range: string; runtime: string } | null
}

interface ListOptions {
  directory?: string
}

interface ResolveOptions {
  cwd?: string
  /** Where to stop walking up looking for node_modules. */
  root?: string
  platform?: string
  uuidOf?: (binary: string, arch?: string) => string | null
}

interface DiagnoseOptions extends ResolveOptions {
  runtime?: string | null
}

/** Bare crash reports, most recent first. */
export function list(opts?: ListOptions): Report[]

export function load(filename: string): Report

export function diagnose(crash: Report, opts?: DiagnoseOptions): Verdict

export function resolve(image: Image | null, opts?: ResolveOptions): Resolved | null

export { Report, Thread, Frame, Image, Resolved, Verdict }
