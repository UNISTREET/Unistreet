// Zero-dependency logo handling: the picked image is shrunk + compressed entirely in the browser
// to a tiny data URI, which is stored directly in the token's on-chain `image` field. There is no
// upload, no server, no PHP, no external service — the logo lives on-chain and renders anywhere an
// <img src> can point at a data: URI.

export interface CompressedImage {
  dataUri: string
  bytes: number // length of the on-chain string (base64 chars ≈ bytes stored)
}

// maxLen caps the on-chain string so a launch stays affordable (~3000 chars ≈ a couple KB, well
// under the block limit — a 128px WebP logo is ~1.9KB, and detailed images fall back to a 64px icon).
export async function compressImage(file: File, maxDim = 128, maxLen = 3000): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) throw new Error('please choose an image file')

  const src = await loadImage(file)
  let dataUri = ''
  let tooBig = false
  try {
    const scale = Math.min(1, maxDim / Math.max(src.width, src.height))
    const w = Math.max(1, Math.round(src.width * scale))
    const h = Math.max(1, Math.round(src.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas unsupported')
    ctx.drawImage(src.image, 0, 0, w, h)

    // WebP keeps transparency (logos) and is smallest; fall back to JPEG on ancient browsers.
    const type = canSupport('image/webp') ? 'image/webp' : 'image/jpeg'
    let quality = 0.82
    dataUri = canvas.toDataURL(type, quality)
    while (dataUri.length > maxLen && quality > 0.3) {
      quality = Math.round((quality - 0.12) * 100) / 100
      dataUri = canvas.toDataURL(type, quality)
    }
    tooBig = dataUri.length > maxLen
  } finally {
    src.done() // always release the object URL / bitmap, even if the canvas step threw
  }

  if (tooBig && maxDim > 64) return compressImage(file, 64, maxLen) // one more shrink to a small icon
  if (tooBig) throw new Error('image too detailed to store cheaply — try a simpler logo')
  return { dataUri, bytes: dataUri.length }
}

function canSupport(type: string): boolean {
  try {
    return document.createElement('canvas').toDataURL(type).startsWith(`data:${type}`)
  } catch {
    return false
  }
}

async function loadImage(file: File): Promise<{ image: CanvasImageSource; width: number; height: number; done: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file)
      return { image: bmp, width: bmp.width, height: bmp.height, done: () => bmp.close() }
    } catch { /* fall through to <img> */ }
  }
  const url = URL.createObjectURL(file)
  const img = new Image()
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('could not read image'))
    }
    img.src = url
  })
  return { image: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) }
}
