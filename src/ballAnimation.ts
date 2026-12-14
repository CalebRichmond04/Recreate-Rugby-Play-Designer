import {
  evaluateLinearMovement,
  getPlayerPositionAtProgress,
  prepareMovementPath,
  type AnimatablePlayerMovement,
  type AnimationCoordinate,
  type PreparedMovementPath,
} from "./animation"
import type { RuntimeBallState } from "./phaseRuntime"

export type BallAnimationAction = {
  id: string
  originPlayerId: string
  receiverPlayerId: string
  type: "pass"
} | {
  destination: AnimationCoordinate
  id: string
  originPlayerId: string
  type: "kick"
}

export type BallAnimationPlayer = AnimationCoordinate & {
  formation: "attack" | "defense"
  id: string
}

type BallAnimationContext = {
  paths: Record<string, PreparedMovementPath>
  players: Record<string, BallAnimationPlayer>
}

export type BallAnimationPlan = BallAnimationContext & {
  kind: "held"
  playerId: string
  warning: string | null
} | BallAnimationContext & {
  kind: "invalid-pass"
  playerId: string
  warning: string
} | BallAnimationContext & {
  intercept: AnimationCoordinate
  interceptProgress: number
  kind: "pass"
  origin: AnimationCoordinate
  receiverId: string
  warning: null
} | BallAnimationContext & {
  catchProgress: number | null
  catcherId: string | null
  destination: AnimationCoordinate
  kind: "kick"
  origin: AnimationCoordinate
  warning: null
} | BallAnimationContext & {
  ball: RuntimeBallState
  kind: "static"
  warning: null
}

const passMaximumSpeed = 320
const catchRadius = 38
const phaseDurationSeconds = 4
const sampleCount = 480
const simultaneousArrivalTolerance = 1 / sampleCount
const directionTolerance = 0.5

function cloneCoordinate(point: AnimationCoordinate): AnimationCoordinate {
  return { x: point.x, y: point.y }
}

function preparePaths(movements: Record<string, AnimatablePlayerMovement>) {
  return Object.fromEntries(
    Object.entries(movements).map(([playerId, movement]) => [
      playerId,
      prepareMovementPath(movement),
    ]),
  )
}

export function getAnimatedPlayerPosition(
  playerId: string,
  progress: number,
  context: BallAnimationContext,
) {
  const path = context.paths[playerId]
  return path
    ? getPlayerPositionAtProgress(path, progress)
    : context.players[playerId]
      ? cloneCoordinate(context.players[playerId])
      : null
}

function isLegalPassDirection(
  formation: BallAnimationPlayer["formation"],
  origin: AnimationCoordinate,
  destination: AnimationCoordinate,
) {
  return formation === "attack"
    ? destination.x <= origin.x + directionTolerance
    : destination.x >= origin.x - directionTolerance
}

function createInvalidPassPlan(
  context: BallAnimationContext,
  playerId: string,
  reason: string,
): BallAnimationPlan {
  return {
    ...context,
    kind: "invalid-pass",
    playerId,
    warning: `Pass not played: ${reason}.`,
  }
}

function createPassPlan(
  context: BallAnimationContext,
  action: Extract<BallAnimationAction, { type: "pass" }>,
  possessionPlayerId: string,
): BallAnimationPlan {
  const originPlayer = context.players[action.originPlayerId]
  const receiver = context.players[action.receiverPlayerId]
  if (
    !originPlayer ||
    !receiver ||
    possessionPlayerId !== action.originPlayerId ||
    originPlayer.formation !== receiver.formation ||
    originPlayer.id === receiver.id
  ) {
    return createInvalidPassPlan(
      context,
      possessionPlayerId,
      "the selected receiver is unavailable",
    )
  }

  const origin = cloneCoordinate(originPlayer)
  for (let index = 1; index <= sampleCount; index += 1) {
    const interceptProgress = index / sampleCount
    const intercept = getAnimatedPlayerPosition(
      receiver.id,
      interceptProgress,
      context,
    )
    if (
      !intercept ||
      !isLegalPassDirection(originPlayer.formation, origin, intercept)
    ) {
      continue
    }
    const travelSeconds = interceptProgress * phaseDurationSeconds
    const requiredSpeed =
      Math.hypot(intercept.x - origin.x, intercept.y - origin.y) / travelSeconds
    if (requiredSpeed <= passMaximumSpeed) {
      return {
        ...context,
        intercept,
        interceptProgress,
        kind: "pass",
        origin,
        receiverId: receiver.id,
        warning: null,
      }
    }
  }

  return createInvalidPassPlan(
    context,
    possessionPlayerId,
    "no legal interception is reachable",
  )
}

export function isKickCatchEligible(
  player: BallAnimationPlayer,
  kicker: BallAnimationPlayer,
) {
  if (player.id === kicker.id) {
    return false
  }
  if (player.formation !== kicker.formation) {
    return true
  }
  return kicker.formation === "attack"
    ? player.x <= kicker.x + directionTolerance
    : player.x >= kicker.x - directionTolerance
}

function chooseKickCatcher(
  candidateIds: string[],
  players: Record<string, BallAnimationPlayer>,
  kickingFormation: BallAnimationPlayer["formation"],
) {
  return [...candidateIds].sort((firstId, secondId) => {
    const firstOpposesKicker =
      players[firstId].formation !== kickingFormation ? 0 : 1
    const secondOpposesKicker =
      players[secondId].formation !== kickingFormation ? 0 : 1
    return (
      firstOpposesKicker - secondOpposesKicker ||
      firstId.localeCompare(secondId)
    )
  })[0]
}

function createKickPlan(
  context: BallAnimationContext,
  action: Extract<BallAnimationAction, { type: "kick" }>,
  possessionPlayerId: string,
): BallAnimationPlan {
  const kicker = context.players[action.originPlayerId]
  if (!kicker || possessionPlayerId !== kicker.id) {
    return {
      ...context,
      ball: possessionPlayerId
        ? {
            kind: "possessed",
            playerId: possessionPlayerId,
            position: cloneCoordinate(
              context.players[possessionPlayerId] ?? { x: 0, y: 0 },
            ),
          }
        : { kind: "none", position: null },
      kind: "static",
      warning: null,
    }
  }

  const origin = cloneCoordinate(kicker)
  let catchProgress: number | null = null
  let catcherId: string | null = null
  const arrivals = Object.values(context.players)
    .filter((player) => isKickCatchEligible(player, kicker))
    .flatMap((player) => {
      for (let index = 1; index <= sampleCount; index += 1) {
        const progress = index / sampleCount
        const ballPosition = evaluateLinearMovement(
          origin,
          action.destination,
          progress,
        )
        const position = getAnimatedPlayerPosition(player.id, progress, context)
        if (
          position !== null &&
          Math.hypot(
            position.x - ballPosition.x,
            position.y - ballPosition.y,
          ) <= catchRadius
        ) {
          return [{ playerId: player.id, progress }]
        }
      }
      return []
    })
  if (arrivals.length > 0) {
    catchProgress = Math.min(...arrivals.map((arrival) => arrival.progress))
    const simultaneousCandidates = arrivals
      .filter(
        (arrival) =>
          arrival.progress <=
          (catchProgress ?? arrival.progress) + simultaneousArrivalTolerance,
      )
      .map((arrival) => arrival.playerId)
    if (simultaneousCandidates.length > 0) {
      catcherId = chooseKickCatcher(
        simultaneousCandidates,
        context.players,
        kicker.formation,
      )
    }
  }

  return {
    ...context,
    catchProgress,
    catcherId,
    destination: cloneCoordinate(action.destination),
    kind: "kick",
    origin,
    warning: null,
  }
}

export function createBallAnimationPlan(
  initialBall: RuntimeBallState,
  actions: BallAnimationAction[],
  players: BallAnimationPlayer[],
  movements: Record<string, AnimatablePlayerMovement>,
): BallAnimationPlan {
  const context: BallAnimationContext = {
    paths: preparePaths(movements),
    players: Object.fromEntries(players.map((player) => [player.id, player])),
  }
  if (initialBall.kind !== "possessed") {
    return {
      ...context,
      ball: structuredClone(initialBall),
      kind: "static",
      warning: null,
    }
  }
  const applicableActions = actions.filter(
    (action) => action.originPlayerId === initialBall.playerId,
  )
  if (applicableActions.length !== 1) {
    return {
      ...context,
      kind: "held",
      playerId: initialBall.playerId,
      warning: null,
    }
  }
  const action = applicableActions[0]
  return action.type === "pass"
    ? createPassPlan(context, action, initialBall.playerId)
    : createKickPlan(context, action, initialBall.playerId)
}

export function getBallStateAtProgress(
  plan: BallAnimationPlan,
  normalizedProgress: number,
): RuntimeBallState {
  const progress = Math.min(1, Math.max(0, normalizedProgress))
  if (plan.kind === "static") {
    return structuredClone(plan.ball)
  }
  if (plan.kind === "held" || plan.kind === "invalid-pass") {
    const position = getAnimatedPlayerPosition(plan.playerId, progress, plan)
    return position
      ? { kind: "possessed", playerId: plan.playerId, position }
      : { kind: "none", position: null }
  }
  if (plan.kind === "pass") {
    if (progress >= plan.interceptProgress) {
      const position = getAnimatedPlayerPosition(
        plan.receiverId,
        progress,
        plan,
      )
      return position
        ? { kind: "possessed", playerId: plan.receiverId, position }
        : { kind: "loose", position: cloneCoordinate(plan.intercept) }
    }
    return {
      kind: "loose",
      position: evaluateLinearMovement(
        plan.origin,
        plan.intercept,
        progress / plan.interceptProgress,
      ),
    }
  }

  if (
    plan.catchProgress !== null &&
    plan.catcherId &&
    progress >= plan.catchProgress
  ) {
    const position = getAnimatedPlayerPosition(plan.catcherId, progress, plan)
    return position
      ? { kind: "possessed", playerId: plan.catcherId, position }
      : { kind: "loose", position: cloneCoordinate(plan.destination) }
  }
  return {
    kind: "loose",
    position: evaluateLinearMovement(plan.origin, plan.destination, progress),
  }
}
