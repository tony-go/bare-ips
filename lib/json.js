// The --json contract. Images by name, not index, so a frame reads alone.
module.exports = function serialize(report, verdict) {
  return {
    version: 1,
    id: report.id,
    path: report.path,
    time: report.time === null ? null : report.time.toISOString(),
    process: report.process,
    os: report.os,
    arch: report.arch,
    crash: report.crash,
    thread: thread(report.thread),
    threads: report.threads.map(thread),
    images: report.images.map((image) => ({
      name: image.name,
      path: image.path,
      base: image.base,
      uuid: image.uuid,
      arch: image.arch,
      redacted: image.redacted,
      addon: image.addon
    })),
    verdict: {
      culprit: verdict.culprit === null ? null : frame(verdict.culprit),
      resolved: verdict.resolved,
      identity: verdict.identity,
      compat: verdict.compat
    }
  }
}

function thread(current) {
  return {
    index: current.index,
    name: current.name,
    queue: current.queue,
    triggered: current.triggered === true,
    frames: current.frames.map(frame)
  }
}

function frame(current) {
  return {
    index: current.index,
    offset: current.offset,
    symbol: current.symbol,
    symbolLocation: current.symbolLocation,
    image: current.image === null ? null : current.image.name
  }
}
