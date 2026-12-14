import {
  type AnimatablePlayerMovement,
  type AnimationCoordinate,
} from "./animation"
import { resolvePhaseCarryOver } from "./phaseCarryOver"

type RuntimePlayer = AnimationCoordinate & {
  formation: string
  id: string
}

type RuntimeBallPlacement = AnimationCoordinate & {
  id: "rugby-ball"
}

type RuntimeBallAction = {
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

export type RuntimeCompatiblePlayData = {
  ball: RuntimeBallPlacement | null
  ballActions: RuntimeBallAction[]
  ballPossessionPlayerId: string | null
  drawings: unknown[]
  drawingsVisible: boolean
  movementRoutes: { id: string }[]
  playerMovements: Record<string, AnimatablePlayerMovement>
  playerPositions: Record<string, RuntimePlayer>
}

export type RuntimeBallState = {
  kind: "none"
  position: null
} | {
  kind: "possessed"
  playerId: string
  position: AnimationCoordinate
} | {
  kind: "loose"
  position: AnimationCoordinate
}

export type RuntimePhaseState = {
  ball: RuntimeBallState
  phaseId: string
  playerMovements: Record<string, AnimatablePlayerMovement>
  playerPositions: Record<string, AnimationCoordinate>
}

function cloneCoordinate(coordinate: AnimationCoordinate): AnimationCoordinate {
  return { x: coordinate.x, y: coordinate.y }
}

function getRuntimeBallState(
  playData: Pick<RuntimeCompatiblePlayData, "ball" | "ballPossessionPlayerId" | "playerPositions">,
): RuntimeBallState {
  const possessingPlayer = playData.ballPossessionPlayerId
    ? playData.playerPositions[playData.ballPossessionPlayerId]
    : undefined
  if (possessingPlayer) {
    return {
      kind: "possessed",
      playerId: possessingPlayer.id,
      position: cloneCoordinate(possessingPlayer),
    }
  }
  if (playData.ball) {
    return {
      kind: "loose",
      position: cloneCoordinate(playData.ball),
    }
  }
  return { kind: "none", position: null }
}

function getPlayerCoordinates(playData: RuntimeCompatiblePlayData) {
  return Object.fromEntries(
    Object.entries(playData.playerPositions).map(([playerId, player]) => [
      playerId,
      cloneCoordinate(player),
    ]),
  )
}

export function rebasePlayerMovement(
  movement: AnimatablePlayerMovement,
  runtimeStart: AnimationCoordinate,
): AnimatablePlayerMovement {
  const offsetX = runtimeStart.x - movement.start.x
  const offsetY = runtimeStart.y - movement.start.y
  const translate = (coordinate: AnimationCoordinate) => ({
    x: coordinate.x + offsetX,
    y: coordinate.y + offsetY,
  })

  return {
    ...movement,
    controlPoints: movement.controlPoints.map(translate),
    destination: translate(movement.destination),
    start: cloneCoordinate(runtimeStart),
  }
}

export function rebasePlayerMovements(
  movements: Record<string, AnimatablePlayerMovement>,
  runtimePositions: Record<string, AnimationCoordinate>,
): Record<string, AnimatablePlayerMovement> {
  return Object.fromEntries(
    Object.entries(movements)
      .filter(([playerId]) => Boolean(runtimePositions[playerId]))
      .map(([playerId, movement]) => [
        playerId,
        rebasePlayerMovement(movement, runtimePositions[playerId]),
      ]),
  )
}

export function initializePhaseRuntime(
  phaseId: string,
  playData: RuntimeCompatiblePlayData,
): RuntimePhaseState {
  const playerPositions = getPlayerCoordinates(playData)
  return {
    ball: getRuntimeBallState(playData),
    phaseId,
    playerMovements: rebasePlayerMovements(
      playData.playerMovements,
      playerPositions,
    ),
    playerPositions,
  }
}

function createRuntimeResolvablePlayData(
  runtime: RuntimePhaseState,
  authoredPlayData: RuntimeCompatiblePlayData,
): RuntimeCompatiblePlayData {
  const playData = structuredClone(authoredPlayData)
  Object.entries(playData.playerPositions).forEach(([playerId, player]) => {
    const runtimePosition = runtime.playerPositions[playerId]
    if (runtimePosition) {
      playData.playerPositions[playerId] = {
        ...player,
        ...runtimePosition,
      }
    }
  })
  playData.playerMovements = structuredClone(runtime.playerMovements)

  if (runtime.ball.kind === "none") {
    playData.ball = null
    playData.ballPossessionPlayerId = null
  } else if (runtime.ball.kind === "loose") {
    playData.ball = { id: "rugby-ball", ...runtime.ball.position }
    playData.ballPossessionPlayerId = null
  } else {
    playData.ball = { id: "rugby-ball", ...runtime.ball.position }
    playData.ballPossessionPlayerId = runtime.ball.playerId
  }
  return playData
}

export function resolveRuntimePhaseFinal(
  runtime: RuntimePhaseState,
  authoredPlayData: RuntimeCompatiblePlayData,
  actualBallOutcome?: RuntimeBallState,
): RuntimePhaseState {
  const resolvablePlayData = createRuntimeResolvablePlayData(
    runtime,
    authoredPlayData,
  )
  if (actualBallOutcome) {
    resolvablePlayData.ballActions = []
  }
  const resolved = resolvePhaseCarryOver(resolvablePlayData, {
    independentMovement: () => "runtime-movement",
  })
  const playerPositions = getPlayerCoordinates(resolved)
  const ball = actualBallOutcome
    ? actualBallOutcome.kind === "possessed"
      ? playerPositions[actualBallOutcome.playerId]
        ? {
            kind: "possessed" as const,
            playerId: actualBallOutcome.playerId,
            position: cloneCoordinate(
              playerPositions[actualBallOutcome.playerId],
            ),
          }
        : { kind: "none" as const, position: null }
      : structuredClone(actualBallOutcome)
    : getRuntimeBallState(resolved)
  return {
    ball,
    phaseId: runtime.phaseId,
    playerMovements: {},
    playerPositions,
  }
}

function getExpectedCarryOver(playData: RuntimeCompatiblePlayData) {
  return resolvePhaseCarryOver(playData, {
    independentMovement: () => "runtime-baseline-movement",
  })
}

function initializeLinkedBall(
  authoredPlayData: RuntimeCompatiblePlayData,
  expectedPlayData: RuntimeCompatiblePlayData,
  incoming: RuntimePhaseState,
  playerPositions: Record<string, AnimationCoordinate>,
): RuntimeBallState {
  const authored = getRuntimeBallState(authoredPlayData)
  const expected = getRuntimeBallState(expectedPlayData)

  if (incoming.ball.kind === "possessed") {
    const position = playerPositions[incoming.ball.playerId]
    return position
      ? {
          kind: "possessed",
          playerId: incoming.ball.playerId,
          position: cloneCoordinate(position),
        }
      : { kind: "none", position: null }
  }
  if (
    incoming.ball.kind === "loose" &&
    authored.kind === "loose" &&
    expected.kind === "loose"
  ) {
    return {
      kind: "loose",
      position: {
        x: incoming.ball.position.x + authored.position.x - expected.position.x,
        y: incoming.ball.position.y + authored.position.y - expected.position.y,
      },
    }
  }
  return structuredClone(incoming.ball)
}

export function initializeLinkedPhaseRuntime(
  phaseId: string,
  authoredPlayData: RuntimeCompatiblePlayData,
  previousAuthoredPlayData: RuntimeCompatiblePlayData,
  incoming: RuntimePhaseState,
): RuntimePhaseState {
  const expectedPlayData = getExpectedCarryOver(previousAuthoredPlayData)
  const playerPositions = Object.fromEntries(
    Object.entries(authoredPlayData.playerPositions).map(
      ([playerId, authoredPlayer]) => {
        const expectedPlayer = expectedPlayData.playerPositions[playerId]
        const incomingPlayer = incoming.playerPositions[playerId]
        const position =
          expectedPlayer && incomingPlayer
            ? {
                x: incomingPlayer.x + authoredPlayer.x - expectedPlayer.x,
                y: incomingPlayer.y + authoredPlayer.y - expectedPlayer.y,
              }
            : cloneCoordinate(authoredPlayer)
        return [playerId, position]
      },
    ),
  )

  return {
    ball: initializeLinkedBall(
      authoredPlayData,
      expectedPlayData,
      incoming,
      playerPositions,
    ),
    phaseId,
    playerMovements: rebasePlayerMovements(
      authoredPlayData.playerMovements,
      playerPositions,
    ),
    playerPositions,
  }
}

export function getRuntimeBallPlacement(
  ball: RuntimeBallState,
): RuntimeBallPlacement | null {
  return ball.kind === "none"
    ? null
    : { id: "rugby-ball", ...cloneCoordinate(ball.position) }
}

export function getRuntimePossessionPlayerId(ball: RuntimeBallState) {
  return ball.kind === "possessed" ? ball.playerId : null
}
