import {
  parseProject,
  serializeProject,
  type ProjectDocument,
  type ProjectLoadResult,
} from "./projectPersistence"

export async function readProjectFile<TPhase>(
  file: File,
): Promise<ProjectLoadResult<TPhase>> {
  if (!file.name.toLowerCase().endsWith(".rpd")) {
    return {
      message: "Choose a Rugby Play Designer file with the .rpd extension.",
      status: "error",
    }
  }

  try {
    return parseProject<TPhase>(await file.text())
  } catch {
    return {
      message: "The selected project file could not be read.",
      status: "error",
    }
  }
}

export function normalizeProjectFilename(filename: string) {
  const trimmedFilename = filename.trim() || "rugby-play"
  return trimmedFilename.toLowerCase().endsWith(".rpd")
    ? trimmedFilename
    : `${trimmedFilename}.rpd`
}

export function downloadProjectFile<TPhase>(
  project: ProjectDocument<TPhase>,
  filename: string,
) {
  const blob = new Blob([serializeProject(project)], {
    type: "application/json",
  })
  const downloadUrl = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.download = normalizeProjectFilename(filename)
  link.href = downloadUrl
  link.style.display = "none"
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(downloadUrl)
}
