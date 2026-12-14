export type DrawingPoint = {
  x: number
  y: number
}

export type DrawingStroke = {
  color: string
  id: string
  points: DrawingPoint[]
  width: number
}

export type DrawingStrokeInput = Omit<DrawingStroke, "id">

function distanceToSegment(
  point: DrawingPoint,
  start: DrawingPoint,
  end: DrawingPoint,
) {
  const deltaX = end.x - start.x
  const deltaY = end.y - start.y
  const lengthSquared = deltaX * deltaX + deltaY * deltaY
  if (lengthSquared === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y)
  }

  const projection = Math.max(
    0,
    Math.min(
      1,
      ((point.x - start.x) * deltaX + (point.y - start.y) * deltaY) /
        lengthSquared,
    ),
  )
  return Math.hypot(
    point.x - (start.x + projection * deltaX),
    point.y - (start.y + projection * deltaY),
  )
}

function strokeTouchesEraser(
  stroke: DrawingStroke,
  center: DrawingPoint,
  radius: number,
) {
  const effectiveRadius = radius + stroke.width / 2
  if (stroke.points.length === 1) {
    return (
      Math.hypot(
        stroke.points[0].x - center.x,
        stroke.points[0].y - center.y,
      ) <= effectiveRadius
    )
  }

  return stroke.points
    .slice(1)
    .some(
      (point, index) =>
        distanceToSegment(center, stroke.points[index], point) <=
        effectiveRadius,
    )
}

function sampleStroke(points: DrawingPoint[], spacing: number) {
  if (points.length < 2) {
    return points.map((point) => ({ ...point }))
  }

  const sampledPoints: DrawingPoint[] = [{ ...points[0] }]
  points.slice(1).forEach((point, index) => {
    const start = points[index]
    const distance = Math.hypot(point.x - start.x, point.y - start.y)
    const steps = Math.max(1, Math.ceil(distance / spacing))
    for (let step = 1; step <= steps; step += 1) {
      const progress = step / steps
      sampledPoints.push({
        x: start.x + (point.x - start.x) * progress,
        y: start.y + (point.y - start.y) * progress,
      })
    }
  })
  return sampledPoints
}

export function eraseStrokesAtPoint(
  strokes: DrawingStroke[],
  center: DrawingPoint,
  radius: number,
  createId: () => string,
): DrawingStroke[] {
  return strokes.flatMap((stroke) => {
    if (!strokeTouchesEraser(stroke, center, radius)) {
      return stroke
    }

    const effectiveRadius = radius + stroke.width / 2
    const sampledPoints = sampleStroke(stroke.points, 3)
    const remainingSegments: DrawingPoint[][] = []
    let currentSegment: DrawingPoint[] = []

    sampledPoints.forEach((point) => {
      const isErased =
        Math.hypot(point.x - center.x, point.y - center.y) <= effectiveRadius
      if (isErased) {
        if (currentSegment.length > 0) {
          remainingSegments.push(currentSegment)
          currentSegment = []
        }
      } else {
        currentSegment.push(point)
      }
    })
    if (currentSegment.length > 0) {
      remainingSegments.push(currentSegment)
    }

    return remainingSegments.map((points) => ({
      ...stroke,
      id: createId(),
      points,
    }))
  })
}

export function getDrawingPath(points: DrawingPoint[]) {
  if (points.length === 0) {
    return ""
  }
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y} l 0.01 0`
  }
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`
  }

  const commands = [`M ${points[0].x} ${points[0].y}`]
  for (let index = 1; index < points.length - 1; index += 1) {
    const midpoint = {
      x: (points[index].x + points[index + 1].x) / 2,
      y: (points[index].y + points[index + 1].y) / 2,
    }
    commands.push(
      `Q ${points[index].x} ${points[index].y} ${midpoint.x} ${midpoint.y}`,
    )
  }
  const penultimate = points[points.length - 2]
  const last = points[points.length - 1]
  commands.push(`Q ${penultimate.x} ${penultimate.y} ${last.x} ${last.y}`)
  return commands.join(" ")
}
