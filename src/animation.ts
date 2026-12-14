export type AnimationCoordinate = {
  x: number
  y: number
}

export type AnimatablePlayerMovement = {
  controlPoints: AnimationCoordinate[]
  destination: AnimationCoordinate
  id: string
  playerId: string
  start: AnimationCoordinate
}

export type ArcLengthSample = {
  distance: number
  parameter: number
}

export type PreparedMovementPath = {
  arcLengths: ArcLengthSample[]
  movement: AnimatablePlayerMovement
  totalLength: number
}

const DEFAULT_CURVE_SAMPLES = 240

function clampProgress(progress: number) {
  if (!Number.isFinite(progress)) {
    return 0
  }
  return Math.min(1, Math.max(0, progress))
}

function isCoordinate(point: AnimationCoordinate | undefined) {
  return (
    point !== undefined && Number.isFinite(point.x) && Number.isFinite(point.y)
  )
}

export function evaluateLinearMovement(
  start: AnimationCoordinate,
  destination: AnimationCoordinate,
  parameter: number,
): AnimationCoordinate {
  const t = clampProgress(parameter)
  return {
    x: start.x + (destination.x - start.x) * t,
    y: start.y + (destination.y - start.y) * t,
  }
}

export function evaluateQuadraticBezier(
  start: AnimationCoordinate,
  control: AnimationCoordinate,
  destination: AnimationCoordinate,
  parameter: number,
): AnimationCoordinate {
  const t = clampProgress(parameter)
  const inverse = 1 - t
  return {
    x:
      inverse * inverse * start.x +
      2 * inverse * t * control.x +
      t * t * destination.x,
    y:
      inverse * inverse * start.y +
      2 * inverse * t * control.y +
      t * t * destination.y,
  }
}

export function evaluateCubicBezier(
  start: AnimationCoordinate,
  firstControl: AnimationCoordinate,
  secondControl: AnimationCoordinate,
  destination: AnimationCoordinate,
  parameter: number,
): AnimationCoordinate {
  const t = clampProgress(parameter)
  const inverse = 1 - t
  return {
    x:
      inverse * inverse * inverse * start.x +
      3 * inverse * inverse * t * firstControl.x +
      3 * inverse * t * t * secondControl.x +
      t * t * t * destination.x,
    y:
      inverse * inverse * inverse * start.y +
      3 * inverse * inverse * t * firstControl.y +
      3 * inverse * t * t * secondControl.y +
      t * t * t * destination.y,
  }
}

export function evaluateMovementPath(
  movement: AnimatablePlayerMovement,
  parameter: number,
): AnimationCoordinate {
  if (!isCoordinate(movement.start) || !isCoordinate(movement.destination)) {
    return isCoordinate(movement.start) ? { ...movement.start } : { x: 0, y: 0 }
  }

  if (
    movement.controlPoints.length >= 2 &&
    isCoordinate(movement.controlPoints[0]) &&
    isCoordinate(movement.controlPoints[1])
  ) {
    return evaluateCubicBezier(
      movement.start,
      movement.controlPoints[0],
      movement.controlPoints[1],
      movement.destination,
      parameter,
    )
  }
  if (
    movement.controlPoints.length === 1 &&
    isCoordinate(movement.controlPoints[0])
  ) {
    return evaluateQuadraticBezier(
      movement.start,
      movement.controlPoints[0],
      movement.destination,
      parameter,
    )
  }
  return evaluateLinearMovement(movement.start, movement.destination, parameter)
}

export function createArcLengthLookup(
  movement: AnimatablePlayerMovement,
  sampleCount = DEFAULT_CURVE_SAMPLES,
): ArcLengthSample[] {
  const steps =
    movement.controlPoints.length === 0
      ? 1
      : Math.max(2, Math.floor(sampleCount))
  const samples: ArcLengthSample[] = [{ distance: 0, parameter: 0 }]
  let previous = evaluateMovementPath(movement, 0)
  let cumulativeDistance = 0

  for (let index = 1; index <= steps; index += 1) {
    const parameter = index / steps
    const point = evaluateMovementPath(movement, parameter)
    cumulativeDistance += Math.hypot(point.x - previous.x, point.y - previous.y)
    samples.push({ distance: cumulativeDistance, parameter })
    previous = point
  }

  return samples
}

export function calculateTraveledDistance(
  arcLengths: ArcLengthSample[],
  parameter: number,
): number {
  if (arcLengths.length === 0) {
    return 0
  }
  const t = clampProgress(parameter)
  const exactIndex = arcLengths.findIndex((sample) => sample.parameter >= t)
  if (exactIndex <= 0) {
    return exactIndex === 0 ? arcLengths[0].distance : 0
  }
  if (exactIndex === -1) {
    return arcLengths[arcLengths.length - 1].distance
  }

  const before = arcLengths[exactIndex - 1]
  const after = arcLengths[exactIndex]
  const interval = after.parameter - before.parameter
  const interpolation = interval > 0 ? (t - before.parameter) / interval : 0
  return before.distance + (after.distance - before.distance) * interpolation
}

export function elapsedTimeToProgress(
  elapsedMilliseconds: number,
  durationMilliseconds: number,
): number {
  if (!Number.isFinite(durationMilliseconds) || durationMilliseconds <= 0) {
    return elapsedMilliseconds > 0 ? 1 : 0
  }
  return clampProgress(elapsedMilliseconds / durationMilliseconds)
}

export function prepareMovementPath(
  movement: AnimatablePlayerMovement,
): PreparedMovementPath {
  const arcLengths = createArcLengthLookup(movement)
  return {
    arcLengths,
    movement,
    totalLength: arcLengths[arcLengths.length - 1]?.distance ?? 0,
  }
}

function getParameterAtDistance(
  arcLengths: ArcLengthSample[],
  targetDistance: number,
) {
  let low = 0
  let high = arcLengths.length - 1

  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (arcLengths[middle].distance < targetDistance) {
      low = middle + 1
    } else {
      high = middle
    }
  }

  const afterIndex = low
  if (afterIndex === 0) {
    return arcLengths[0]?.parameter ?? 0
  }
  const before = arcLengths[afterIndex - 1]
  const after = arcLengths[afterIndex]
  const interval = after.distance - before.distance
  const interpolation =
    interval > Number.EPSILON
      ? (targetDistance - before.distance) / interval
      : 0
  return before.parameter + (after.parameter - before.parameter) * interpolation
}

export function getPlayerPositionAtProgress(
  path: PreparedMovementPath,
  normalizedProgress: number,
): AnimationCoordinate {
  const progress = clampProgress(normalizedProgress)
  if (progress === 0) {
    return { ...path.movement.start }
  }
  if (progress === 1) {
    return { ...path.movement.destination }
  }
  if (path.totalLength <= Number.EPSILON) {
    return { ...path.movement.destination }
  }

  const targetDistance = path.totalLength * progress
  const parameter = getParameterAtDistance(path.arcLengths, targetDistance)
  return evaluateMovementPath(path.movement, parameter)
}
