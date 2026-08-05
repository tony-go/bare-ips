// Source agnostic helpers. An Android source would produce the same shape.

// Ours if any loaded image is a Bare addon
exports.isBare = function isBare(report) {
  return report.images.some((image) => image.addon)
}

// Topmost addon frame; the runtime around it is scenery
exports.culprit = function culprit(report) {
  for (const frame of report.thread.frames) {
    if (frame.image !== null && frame.image.addon) return frame
  }

  return null
}

// Collapse identical runs, then hide uninteresting stretches
exports.fold = function fold(frames, opts = {}) {
  const { lead = 3, minRun = 3 } = opts

  const collapsed = []

  for (const frame of frames) {
    const previous = collapsed[collapsed.length - 1]

    if (
      previous !== undefined &&
      previous.symbol === frame.symbol &&
      previous.symbolLocation === frame.symbolLocation &&
      previous.imageIndex === frame.imageIndex
    ) {
      previous.count++
      continue
    }

    collapsed.push({ ...frame, count: 1 })
  }

  // Counted in real frames so a top run cannot eat the allowance
  let seen = 0

  const keep = collapsed.map((frame) => {
    const leading = seen < lead
    seen += frame.count

    return leading || (frame.image !== null && frame.image.addon)
  })

  const folded = []

  for (let i = 0; i < collapsed.length; i++) {
    if (keep[i]) {
      folded.push(collapsed[i])
      continue
    }

    let end = i
    while (end < collapsed.length && !keep[end]) end++

    const run = collapsed.slice(i, end)
    const frameCount = run.reduce((total, frame) => total + frame.count, 0)

    if (frameCount < minRun) {
      folded.push(...run)
    } else {
      const images = []
      for (const frame of run) {
        const name = frame.image === null ? '???' : frame.image.name
        if (!images.includes(name)) images.push(name)
      }

      folded.push({ hidden: frameCount, images })
    }

    i = end - 1
  }

  return folded
}
