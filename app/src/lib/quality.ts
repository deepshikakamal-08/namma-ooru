export interface QualityInfo { blur: number; brightness: number; glare: number }

// Starting values. Tune them on the real phone with real documents.
const BLUR_MIN = 60        // Laplacian variance below this = blurry
const BRIGHTNESS_MIN = 70  // mean grey level below this = too dark
const GLARE_MAX_PCT = 8    // % of pixels brighter than 245 above this = glare

export type BadReason = 'blur' | 'dark' | 'glare'
export interface Inspection {
  ok: boolean
  reason?: BadReason
  quality: QualityInfo
  phash: string // 64-bit difference hash, 16 hex characters
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image load failed'))
    img.src = src
  })
}

function grey(img: HTMLImageElement, w: number, h: number): Uint8ClampedArray {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h).data
  const g = new Uint8ClampedArray(w * h)
  for (let i = 0; i < w * h; i++) {
    g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
  }
  return g
}

function laplacianVariance(g: Uint8ClampedArray, w: number, h: number): number {
  const vals: number[] = []
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      vals.push(g[i - w] + g[i + w] + g[i - 1] + g[i + 1] - 4 * g[i])
    }
  }
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length
  return vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length
}

// 9x8 grey image; bit = left pixel brighter than right pixel -> 64 bits -> 16 hex chars.
function dHash(img: HTMLImageElement): string {
  const g = grey(img, 9, 8)
  let bits = ''
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits += g[y * 9 + x] > g[y * 9 + x + 1] ? '1' : '0'
    }
  }
  let hex = ''
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16)
  return hex
}

export async function inspect(dataUrl: string): Promise<Inspection> {
  const img = await loadImage(dataUrl)
  // 256 px on the longest side
  const scale = 256 / Math.max(img.width, img.height)
  const w = Math.max(3, Math.round(img.width * scale))
  const h = Math.max(3, Math.round(img.height * scale))
  const g = grey(img, w, h)

  const blur = laplacianVariance(g, w, h)
  let sum = 0
  let bright = 0
  for (let i = 0; i < g.length; i++) {
    sum += g[i]
    if (g[i] > 245) bright++
  }
  const brightness = sum / g.length
  const glare = (bright / g.length) * 100

  let reason: BadReason | undefined
  if (blur < BLUR_MIN) reason = 'blur'
  else if (brightness < BRIGHTNESS_MIN) reason = 'dark'
  else if (glare > GLARE_MAX_PCT) reason = 'glare'

  return {
    ok: !reason,
    reason,
    quality: { blur: Math.round(blur), brightness: Math.round(brightness), glare: Math.round(glare * 10) / 10 },
    phash: dHash(img),
  }
}
