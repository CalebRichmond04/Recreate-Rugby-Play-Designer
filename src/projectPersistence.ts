export const PROJECT_STORAGE_KEY = "rugby_play_designer"
export const PROJECT_SCHEMA_VERSION = 3
export const PROJECT_FILE_FORMAT = "rugby-play-designer"

export type ProjectMetadata = {
  createdAt: string
  lastModifiedAt: string
  name: string
}

export type ProjectDocument<TPhase,> = {
  currentPhaseId: string
  format: typeof PROJECT_FILE_FORMAT
  metadata: ProjectMetadata
  phases: TPhase[]
  version: typeof PROJECT_SCHEMA_VERSION
}

export type ProjectLoadResult<TPhase,> = { status: "empty" } | {
  message: string
  status: "error"
} | {
  project: ProjectDocument<TPhase>
  status: "success"
}

export type ProjectSaveResult = { status: "success" } | {
  message: string
  status: "error"
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === "string"
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

function isCoordinate(value: unknown): boolean {
  return isRecord(value) && isFiniteNumber(value.x) && isFiniteNumber(value.y)
}

function isPlayer(value: unknown): boolean {
  return (
    isCoordinate(value) &&
    isRecord(value) &&
    (value.formation === "attack" || value.formation === "defense") &&
    isString(value.id) &&
    isFiniteNumber(value.jerseyNumber) &&
    isString(value.position)
  )
}

function isPlayerMovement(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.playerId) &&
    isCoordinate(value.start) &&
    isCoordinate(value.destination) &&
    Array.isArray(value.controlPoints) &&
    value.controlPoints.every(isCoordinate)
  )
}

function isMovementRoute(value: unknown): boolean {
  const directions = new Set([
    "forward",
    "back",
    "left",
    "right",
    "up-left",
    "up-right",
    "down-left",
    "down-right",
  ])

  return (
    isCoordinate(value) &&
    isRecord(value) &&
    value.type === "directional" &&
    isString(value.id) &&
    isString(value.direction) &&
    directions.has(value.direction) &&
    isCoordinate(value.start) &&
    isCoordinate(value.end)
  )
}

function isBallAction(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isString(value.id) ||
    !isString(value.originPlayerId)
  ) {
    return false
  }

  return value.type === "pass"
    ? isString(value.receiverPlayerId)
    : value.type === "kick" && isCoordinate(value.destination)
}

function isDrawingStroke(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isString(value.color) &&
    value.color.length > 0 &&
    isFiniteNumber(value.width) &&
    value.width > 0 &&
    Array.isArray(value.points) &&
    value.points.length > 0 &&
    value.points.every(isCoordinate)
  )
}

function isPhase(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isString(value.id) ||
    !isString(value.name) ||
    !isRecord(value.playData)
  ) {
    return false
  }

  const playData = value.playData
  const ballIsValid =
    playData.ball === null ||
    (isCoordinate(playData.ball) &&
      isRecord(playData.ball) &&
      playData.ball.id === "rugby-ball")
  const possessionIsValid =
    playData.ballPossessionPlayerId === null ||
    isString(playData.ballPossessionPlayerId)

  return (
    ballIsValid &&
    possessionIsValid &&
    Array.isArray(playData.ballActions) &&
    playData.ballActions.every(isBallAction) &&
    Array.isArray(playData.movementRoutes) &&
    playData.movementRoutes.every(isMovementRoute) &&
    Array.isArray(playData.drawings) &&
    playData.drawings.every(isDrawingStroke) &&
    typeof playData.drawingsVisible === "boolean" &&
    isRecord(playData.playerMovements) &&
    Object.values(playData.playerMovements).every(isPlayerMovement) &&
    isRecord(playData.playerPositions) &&
    Object.values(playData.playerPositions).every(isPlayer)
  )
}

function isMetadata(value: unknown): value is ProjectMetadata {
  return (
    isRecord(value) &&
    isString(value.name) &&
    value.name.trim().length > 0 &&
    isString(value.createdAt) &&
    Number.isFinite(Date.parse(value.createdAt)) &&
    isString(value.lastModifiedAt) &&
    Number.isFinite(Date.parse(value.lastModifiedAt))
  )
}

function migrateProject(value: unknown): unknown {
  if (!isRecord(value)) {
    return value
  }

  let migratedProject: Record<string, unknown> = value
  if (migratedProject.version === 1 && Array.isArray(migratedProject.phases)) {
    migratedProject = {
      ...migratedProject,
      phases: migratedProject.phases.map((phase) => {
        if (!isRecord(phase) || !isRecord(phase.playData)) {
          return phase
        }
        return {
          ...phase,
          playData: {
            ...phase.playData,
            drawings: [],
            drawingsVisible: true,
          },
        }
      }),
      version: 2,
    }
  }

  if (migratedProject.version === 2) {
    const now = new Date().toISOString()
    migratedProject = {
      ...migratedProject,
      format: PROJECT_FILE_FORMAT,
      metadata: {
        createdAt: now,
        lastModifiedAt: now,
        name: "Untitled Project",
      },
      version: PROJECT_SCHEMA_VERSION,
    }
  }

  return migratedProject
}

function isProjectDocument<TPhase>(
  value: unknown,
): value is ProjectDocument<TPhase> {
  if (
    !isRecord(value) ||
    value.version !== PROJECT_SCHEMA_VERSION ||
    value.format !== PROJECT_FILE_FORMAT ||
    !isMetadata(value.metadata) ||
    !isString(value.currentPhaseId) ||
    !Array.isArray(value.phases) ||
    value.phases.length === 0 ||
    !value.phases.every(isPhase)
  ) {
    return false
  }

  const phaseIds = value.phases.map((phase) => phase.id)
  return (
    new Set(phaseIds).size === phaseIds.length &&
    phaseIds.includes(value.currentPhaseId)
  )
}

export function createProjectDocument<TPhase>(
  phases: TPhase[],
  currentPhaseId: string,
  metadata: Pick<ProjectMetadata, "createdAt" | "name">,
): ProjectDocument<TPhase> {
  return {
    currentPhaseId,
    format: PROJECT_FILE_FORMAT,
    metadata: {
      ...metadata,
      lastModifiedAt: new Date().toISOString(),
    },
    phases,
    version: PROJECT_SCHEMA_VERSION,
  }
}

export function parseProject<TPhase>(
  serializedProject: string,
): ProjectLoadResult<TPhase> {
  try {
    const rawProject: unknown = JSON.parse(serializedProject)
    if (
      isRecord(rawProject) &&
      rawProject.version !== 1 &&
      rawProject.version !== 2 &&
      rawProject.version !== PROJECT_SCHEMA_VERSION
    ) {
      return {
        message: "The project uses an incompatible data version.",
        status: "error",
      }
    }

    const parsedProject = migrateProject(rawProject)
    if (!isProjectDocument<TPhase>(parsedProject)) {
      return {
        message: "The project file is missing required or valid project data.",
        status: "error",
      }
    }
    return { project: parsedProject, status: "success" }
  } catch {
    return {
      message: "The project file does not contain valid JSON.",
      status: "error",
    }
  }
}

export function serializeProject<TPhase>(
  project: ProjectDocument<TPhase>,
): string {
  return JSON.stringify(project, null, 2)
}

export function loadProject<TPhase>(): ProjectLoadResult<TPhase> {
  try {
    const serializedProject = localStorage.getItem(PROJECT_STORAGE_KEY)
    if (serializedProject === null) {
      return { status: "empty" }
    }
    return parseProject<TPhase>(serializedProject)
  } catch {
    return {
      message: "The saved project could not be read from browser storage.",
      status: "error",
    }
  }
}

export function saveProject<TPhase>(
  phases: TPhase[],
  currentPhaseId: string,
  metadata: Pick<ProjectMetadata, "createdAt" | "name"> = {
    createdAt: new Date().toISOString(),
    name: "Untitled Project",
  },
): ProjectSaveResult {
  try {
    const project = createProjectDocument(phases, currentPhaseId, metadata)
    localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(project))
    return { status: "success" }
  } catch {
    return {
      message:
        "The project could not be saved. Browser storage may be unavailable or full.",
      status: "error",
    }
  }
}
