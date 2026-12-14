type IdentifiedPhaseObject = {
  id: string
}

type CloneablePhasePlayData = {
  ballActions: IdentifiedPhaseObject[]
  drawings?: IdentifiedPhaseObject[]
  movementRoutes: IdentifiedPhaseObject[]
  playerMovements: Record<string, IdentifiedPhaseObject>
}

type PhaseObjectIdFactories = {
  ballAction: () => string
  drawing?: () => string
  independentMovement: () => string
  playerMovement: () => string
}

type Coordinate = {
  x: number
  y: number
}

type CarryOverPlayer = Coordinate & {
  formation: string
  id: string
}

type CarryOverPlayerMovement = {
  destination: Coordinate
  id: string
  playerId: string
}

type CarryOverBallAction = {
  id: string
  originPlayerId: string
  receiverPlayerId: string
  type: "pass"
} | {
  destination: Coordinate
  id: string
  originPlayerId: string
  type: "kick"
}

type ResolvablePhasePlayData = {
  ball: Coordinate & { id: string } | null
  ballActions: CarryOverBallAction[]
  ballPossessionPlayerId: string | null
  drawings: unknown[]
  drawingsVisible: boolean
  movementRoutes: IdentifiedPhaseObject[]
  playerMovements: Record<string, CarryOverPlayerMovement>
  playerPositions: Record<string, CarryOverPlayer>
}

type CarryOverIdFactories = {
  independentMovement: () => string
}

function isCoordinate(value: unknown): value is Coordinate {
  if (typeof value !== "object" || value === null) {
    return false
  }
  const coordinate = value as Partial<Coordinate>
  return (
    typeof coordinate.x === "number" &&
    Number.isFinite(coordinate.x) &&
    typeof coordinate.y === "number" &&
    Number.isFinite(coordinate.y)
  )
}

export function clonePhasePlayData<T extends CloneablePhasePlayData>(
  playData: T,
  createId: PhaseObjectIdFactories,
): T {
  const clone = structuredClone(playData)

  clone.ballActions.forEach((action) => {
    action.id = createId.ballAction()
  })
  if (createId.drawing) {
    clone.drawings?.forEach((drawing) => {
      drawing.id = createId.drawing?.() ?? drawing.id
    })
  }
  clone.movementRoutes.forEach((movement) => {
    movement.id = createId.independentMovement()
  })
  Object.values(clone.playerMovements).forEach((movement) => {
    movement.id = createId.playerMovement()
  })

  return clone
}

export function resolvePhaseCarryOver<T extends ResolvablePhasePlayData>(
  playData: T,
  createId: CarryOverIdFactories,
): T {
  const nextPlayData = structuredClone(playData)

  Object.entries(nextPlayData.playerPositions).forEach(([playerId, player]) => {
    const movement = nextPlayData.playerMovements[playerId]
    if (
      movement &&
      movement.playerId === playerId &&
      isCoordinate(movement.destination)
    ) {
      nextPlayData.playerPositions[playerId] = {
        ...player,
        x: movement.destination.x,
        y: movement.destination.y,
      }
    }
  })

  const resolvedPlayers = nextPlayData.playerPositions
  const possessingPlayerId = nextPlayData.ballPossessionPlayerId
  const possessionCandidate = possessingPlayerId
    ? resolvedPlayers[possessingPlayerId]
    : undefined
  const possessingPlayer =
    possessionCandidate?.id === possessingPlayerId
      ? possessionCandidate
      : undefined
  const existingBall = isCoordinate(nextPlayData.ball)
    ? { ...nextPlayData.ball, id: "rugby-ball" }
    : null
  let resolvedBall = possessingPlayer
    ? {
        id: "rugby-ball",
        x: possessingPlayer.x,
        y: possessingPlayer.y,
      }
    : existingBall
  let resolvedPossession = possessingPlayer ? possessingPlayer.id : null

  const possessionActions = possessingPlayerId
    ? nextPlayData.ballActions.filter(
        (action) => action.originPlayerId === possessingPlayerId,
      )
    : []
  if (possessingPlayer && possessionActions.length === 1) {
    const action = possessionActions[0]
    if (action.type === "pass") {
      const receiver = resolvedPlayers[action.receiverPlayerId]
      if (
        receiver &&
        receiver.id === action.receiverPlayerId &&
        receiver.id !== possessingPlayer.id &&
        receiver.formation === possessingPlayer.formation
      ) {
        resolvedPossession = receiver.id
        resolvedBall = {
          id: "rugby-ball",
          x: receiver.x,
          y: receiver.y,
        }
      }
    } else if (action.type === "kick" && isCoordinate(action.destination)) {
      resolvedPossession = null
      resolvedBall = {
        id: "rugby-ball",
        x: action.destination.x,
        y: action.destination.y,
      }
    }
  }

  nextPlayData.ball = resolvedBall
  nextPlayData.ballPossessionPlayerId = resolvedPossession
  nextPlayData.ballActions = []
  nextPlayData.playerMovements = {}
  nextPlayData.drawings = []
  nextPlayData.drawingsVisible = true
  nextPlayData.movementRoutes.forEach((movement) => {
    movement.id = createId.independentMovement()
  })

  return nextPlayData
}
