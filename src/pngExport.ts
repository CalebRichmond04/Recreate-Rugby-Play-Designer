const SVG_NAMESPACE = "http://www.w3.org/2000/svg"

function copyComputedStyles(source: Element, target: Element) {
  const computed = window.getComputedStyle(source)
  const declarations: string[] = []

  for (let index = 0; index < computed.length; index += 1) {
    const property = computed.item(index)
    const value = computed.getPropertyValue(property)
    if (value) {
      declarations.push(`${property}:${value}`)
    }
  }

  if (declarations.length > 0) {
    target.setAttribute("style", declarations.join(";"))
  }

  const sourceChildren = Array.from(source.children)
  const targetChildren = Array.from(target.children)
  sourceChildren.forEach((child, index) => {
    const targetChild = targetChildren[index]
    if (targetChild) {
      copyComputedStyles(child, targetChild)
    }
  })
}

async function makeSvgExportClone(source: SVGSVGElement): Promise<SVGSVGElement> {
  const clone = source.cloneNode(true) as SVGSVGElement
  clone.setAttribute("xmlns", SVG_NAMESPACE)
  clone.setAttribute("width", "1612.005")
  clone.setAttribute("height", "952")
  clone.setAttribute("viewBox", "0 0 1612.005 952")

  // Copy styles before removing editor-only nodes so source/clone trees align.
  copyComputedStyles(source, clone)
  clone.setAttribute(
    "style",
    `${clone.getAttribute("style") ?? ""};width:1612.005px;height:952px;max-width:none`,
  )

  // Remove editor-only controls while retaining the actual play diagram.
  clone
    .querySelectorAll(
      '[data-export-ignore], .arrow-endpoint-control, foreignObject, [aria-label="Drawing interaction layer"]',
    )
    .forEach((element) => element.remove())

  // Inline referenced images before serializing. Browsers commonly block or
  // fail to resolve external image resources inside an SVG loaded from a Blob
  // URL, even when the original SVG displayed them correctly in the document.
  // Embedding the asset also makes the canvas export deterministic and avoids
  // a missing rugby-ball image in the downloaded PNG.
  const imageElements = Array.from(clone.querySelectorAll("image"))
  await Promise.all(
    imageElements.map(async (image) => {
      const href = image.getAttribute("href") ?? image.getAttributeNS(
        "http://www.w3.org/1999/xlink",
        "href",
      )
      if (!href || href.startsWith("data:") || href.startsWith("#")) {
        return
      }

      const absoluteUrl = new URL(href, document.baseURI)
      const response = await fetch(absoluteUrl.href, {
        credentials: absoluteUrl.origin === window.location.origin
          ? "same-origin"
          : "omit",
      })
      if (!response.ok) {
        throw new Error(`Could not load an image used by the pitch (${response.status}).`)
      }

      const blob = await response.blob()
      const mimeType = blob.type || "application/octet-stream"
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ""
      const chunkSize = 0x8000
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
      }
      image.setAttribute("href", `data:${mimeType};base64,${btoa(binary)}`)
      image.removeAttributeNS("http://www.w3.org/1999/xlink", "href")
    }),
  )

  return clone
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  anchor.style.display = "none"
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Export the currently rendered rugby pitch SVG as a high-resolution PNG. */
export async function exportPitchPng(
  source: SVGSVGElement,
  filename: string,
  scale = 2,
): Promise<void> {
  if (!source.isConnected) {
    throw new Error("The rugby pitch is not currently available for export.")
  }

  await document.fonts?.ready

  const clone = await makeSvgExportClone(source)
  const serialized = new XMLSerializer().serializeToString(clone)
  const svgBlob = new Blob([serialized], {
    type: "image/svg+xml;charset=utf-8",
  })
  const svgUrl = URL.createObjectURL(svgBlob)

  try {
    const image = new Image()
    image.decoding = "async"
    image.src = svgUrl
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () =>
        reject(new Error("The pitch image could not be rendered."))
    })

    const canvas = document.createElement("canvas")
    canvas.width = Math.round(1612.005 * scale)
    canvas.height = Math.round(952 * scale)
    const context = canvas.getContext("2d")
    if (!context) {
      throw new Error("Your browser could not create an image export canvas.")
    }

    context.fillStyle = "#00980a"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob)
        } else {
          reject(new Error("The PNG image could not be generated."))
        }
      }, "image/png")
    })

    downloadBlob(pngBlob, filename)
  } finally {
    URL.revokeObjectURL(svgUrl)
  }
}

export function makePngFilename(projectName: string, phaseName: string): string {
  const clean = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[. ]+$/g, "")

  const project = clean(projectName) || "Rugby Play"
  const phase = clean(phaseName) || "Phase"
  return `${project} - ${phase}.png`
}
