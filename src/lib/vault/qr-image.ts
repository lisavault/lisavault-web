/**
 * Read a QR code out of a picture — a screenshot, a photo, a pasted image.
 *
 * Everything happens in this tab: the picture is drawn to a canvas and decoded here. It is
 * never uploaded. (The site's Permissions-Policy switches the camera off altogether, which
 * is why this reads pictures and not a live camera.)
 *
 * `jsqr` is imported on demand so the decoder is only downloaded by someone who uses it.
 */
const SIZES = [1600, 1000, 2400, 640]

export async function readQrFromImage(file: Blob): Promise<string | null> {
  const { default: jsQR } = await import('jsqr')
  const bitmap = await createImageBitmap(file)
  try {
    const longest = Math.max(bitmap.width, bitmap.height)
    const tried = new Set<number>()
    // A QR that fills a 4000px photo and one tucked in the corner of a screenshot want
    // different scales, so try a few rather than trusting one.
    for (const target of [...SIZES, longest]) {
      const scale = Math.min(1, target / longest)
      const w = Math.max(1, Math.round(bitmap.width * scale))
      const h = Math.max(1, Math.round(bitmap.height * scale))
      if (tried.has(w)) continue
      tried.add(w)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return null
      // White behind it: a transparent PNG would otherwise decode as solid black.
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(bitmap, 0, 0, w, h)
      const pixels = ctx.getImageData(0, 0, w, h)
      const found = jsQR(pixels.data, w, h, { inversionAttempts: 'attemptBoth' })
      // The pixels held a secret; don't leave them in a detached canvas.
      canvas.width = 0
      if (found?.data) return found.data
    }
    return null
  } finally {
    bitmap.close()
  }
}
