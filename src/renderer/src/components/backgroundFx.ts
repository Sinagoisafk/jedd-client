/* JEDD — animated background engine.
 *
 * The original artwork (wall.png) is drawn untouched as the base layer. Every
 * animated effect is a non-destructive overlay derived from the artwork's own
 * pixels, so the composition, colours and silhouettes stay exactly as painted:
 *
 *   • flame breathing + internal shimmer  → masked to the artwork's warm pixels
 *   • electric-blue contour pulses        → follow the real blue outlines (BFS)
 *   • metallic emblem reflection          → masked to the lightning-bolt region
 *   • mouse parallax                      → GPU transform on the camera wrapper
 *
 * All per-frame work is confined to the masked pixels of small precomputed
 * buffers (420 px / 364 px wide); the heavy pixel analysis runs once at boot.
 */

const SOURCE_RATIO = 1456 / 819 // original wall.png aspect ratio, kept exactly
const PARALLAX_X = 16 // px at ~1600 wide
const PARALLAX_Y = 10
const PARALLAX_TILT_DEG = 0.35
const EASE_TAU = 0.28 // s, pointer follow time constant
const PARALLAX_IDLE_MS = 1500 // ease back to rest once the mouse stops
const TILT_MARGIN = 30 // px reserved for the perspective tilt at the corners
const MAX_DPR = 2 // high-DPI backing scale cap
const MAX_BACKING_W = 6144 // hard cap on effect canvas width in device pixels

type Rgb = readonly [number, number, number]
const WARM_TINT: Rgb = [255, 92, 46]
const COOL_TINT: Rgb = [120, 170, 255]

// mask thresholds (from the artwork's actual colour distribution)
const RED_MIN_R = 46
const RED_RATIO_G = 1.45
const RED_RATIO_B = 1.35
const BLUE_MIN_B = 62
const BLUE_RATIO_R = 1.1
const BLUE_RATIO_G = 1.02
// The metallic sweep is restricted to the lightning-bolt logo region so the
// grey flame outlines elsewhere are never touched by the reflection.
const SILVER_MIN = 120
const SILVER_MAX_CHROMA = 46
const SILVER_ROI = { minX: 860, minY: 140, maxX: 1260, maxY: 560 }

const SWEEP_FIRST_DELAY = 2200
const SWEEP_GAP_MIN = 5200
const SWEEP_GAP_MAX = 8200
const SWEEP_DURATION = 1500

const ELECTRIC_PERIOD = 5200 // ms per travelling energy pulse
const ELECTRIC_BAND = 0.2 // band width in diagonal units

// Effect buffer widths (the source art is 1456x819). These are precomputed
// once at boot; the per-frame work only touches the masked pixels.
const BLUE_MINI_W = 420 // ~1/3.5 of source width
const SILVER_MINI_W = 364 // 1/4 of source width
const FLAME_SMALL_W = 420
const FLICKER_SIZE = 1024
const TWO_PI = Math.PI * 2

interface Rect {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

interface Masks {
  red: Uint8Array
  blue: Uint8Array
  silver: Uint8Array
  redBounds: Rect
  blueBounds: Rect
  silverBounds: Rect
}

interface Sprites {
  red: HTMLCanvasElement
  blue: HTMLCanvasElement
  silver: HTMLCanvasElement
  redSmall: HTMLCanvasElement
  redSmallW: number
  redSmallH: number
}

interface BlueFlow {
  components: number
  n: number
  offs: Int32Array
  fidx: Uint16Array
  strand: Float32Array
  phase: Uint16Array
  a0: Float32Array
  work: ImageData
}

interface SilverFlow {
  n: number
  offs: Int32Array
  xs: Int16Array
  yOff: Float32Array
  a0: Float32Array
  work: ImageData
}

function pulseAt(f: number, p: number, w: number): number {
  let dd = f - p
  if (dd < -0.5) dd += 1
  const v = 1 - Math.abs(dd) / w
  return v > 0 ? v * v * (3 - 2 * v) : 0 // smoothstep
}

/**
 * Mounts the animated background on a camera wrapper holding the base artwork
 * <img> and the effect <canvas>. Returns a dispose function that removes all
 * listeners and stops the render loop.
 */
export function mountBackgroundFx(
  camera: HTMLElement,
  art: HTMLImageElement,
  canvas: HTMLCanvasElement
): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}

  let disposed = false
  let raf = 0

  // ---------------------------------------------------------------- masks
  let W = 0
  let H = 0
  let masks: Masks | null = null
  let masksReady = false
  let sprites: Sprites | null = null

  function buildMasks(img: HTMLImageElement): void {
    W = img.naturalWidth
    H = img.naturalHeight
    const tmp = document.createElement('canvas')
    tmp.width = W
    tmp.height = H
    const tctx = tmp.getContext('2d', { willReadFrequently: true })
    if (!tctx) return
    tctx.drawImage(img, 0, 0)
    const px = tctx.getImageData(0, 0, W, H).data

    const red = new Uint8Array(W * H)
    const blue = new Uint8Array(W * H)
    const silver = new Uint8Array(W * H)

    let rMinX = W, rMinY = H, rMaxX = 0, rMaxY = 0
    let bMinX = W, bMinY = H, bMaxX = 0, bMaxY = 0
    let sMinX = W, sMinY = H, sMaxX = 0, sMaxY = 0

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x
        const o = i * 4
        const r = px[o]
        const g = px[o + 1]
        const b = px[o + 2]
        const mx = r > g ? (r > b ? r : b) : g > b ? g : b
        const mn = r < g ? (r < b ? r : b) : g < b ? g : b

        if (r >= RED_MIN_R && r >= g * RED_RATIO_G && r >= b * RED_RATIO_B) {
          red[i] = Math.min(255, Math.round(((r - RED_MIN_R) / 120) * 255))
          if (x < rMinX) rMinX = x
          if (x > rMaxX) rMaxX = x
          if (y < rMinY) rMinY = y
          if (y > rMaxY) rMaxY = y
        }

        if (b >= BLUE_MIN_B && b >= r * BLUE_RATIO_R && b >= g * BLUE_RATIO_G) {
          blue[i] = Math.min(255, Math.round(((b - BLUE_MIN_B) / 130) * 255))
          if (x < bMinX) bMinX = x
          if (x > bMaxX) bMaxX = x
          if (y < bMinY) bMinY = y
          if (y > bMaxY) bMaxY = y
        }

        if (
          x >= SILVER_ROI.minX && x <= SILVER_ROI.maxX &&
          y >= SILVER_ROI.minY && y <= SILVER_ROI.maxY &&
          mn >= SILVER_MIN && mx - mn <= SILVER_MAX_CHROMA
        ) {
          silver[i] = 255
          if (x < sMinX) sMinX = x
          if (x > sMaxX) sMaxX = x
          if (y < sMinY) sMinY = y
          if (y > sMaxY) sMaxY = y
        }
      }
    }

    masks = {
      red,
      blue,
      silver,
      redBounds: { minX: rMinX, minY: rMinY, maxX: rMaxX, maxY: rMaxY },
      blueBounds: { minX: bMinX, minY: bMinY, maxX: bMaxX, maxY: bMaxY },
      silverBounds: { minX: sMinX, minY: sMinY, maxX: sMaxX, maxY: sMaxY }
    }
    masksReady = true
  }

  function tintedSprite(
    mask: Uint8Array,
    tint: Rgb,
    threshold: number,
    gain: number
  ): HTMLCanvasElement {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const x = c.getContext('2d')
    if (!x) return c
    const img = x.createImageData(W, H)
    const d = img.data
    for (let i = 0; i < mask.length; i++) {
      const m = mask[i]
      if (m < threshold) continue
      const o = i * 4
      d[o] = tint[0]
      d[o + 1] = tint[1]
      d[o + 2] = tint[2]
      d[o + 3] = Math.min(255, Math.round(((m / 255) * gain + 0.2) * 255))
    }
    x.putImageData(img, 0, 0)
    return c
  }

  function buildSprites(): void {
    if (!masks) return
    const built: Sprites = {
      red: tintedSprite(masks.red, WARM_TINT, 50, 0.85),
      blue: tintedSprite(masks.blue, COOL_TINT, 40, 1.0),
      silver: tintedSprite(masks.silver, [255, 255, 255], 60, 1.0),
      redSmall: document.createElement('canvas'),
      redSmallW: FLAME_SMALL_W,
      redSmallH: Math.round(FLAME_SMALL_W * (H / W))
    }
    // Low-res copy of the red mask: the internal shimmer is soft, so drawing it
    // small keeps the per-frame cost negligible while looking identical.
    built.redSmall.width = built.redSmallW
    built.redSmall.height = built.redSmallH
    const x = built.redSmall.getContext('2d')
    if (x) {
      x.imageSmoothingEnabled = true
      x.drawImage(built.red, 0, 0, built.redSmallW, built.redSmallH)
    }
    sprites = built
  }

  // ---------------------------------------------------------------- layout
  let viewW = 0
  let viewH = 0
  let dpr = 1
  let camW = 0
  let camH = 0
  let flameGlow: { g: CanvasGradient } | null = null

  function buildFlameGlow(): void {
    if (!masks) {
      flameGlow = null
      return
    }
    const rb = masks.redBounds
    const k = camW / W
    const cx = ((rb.minX + rb.maxX) / 2) * k
    const cy = ((rb.minY + rb.maxY) / 2) * k
    const rad = Math.max((rb.maxX - rb.minX) * k, (rb.maxY - rb.minY) * k) * 0.55
    const g = ctx!.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad)
    g.addColorStop(0, 'rgba(255, 58, 26, 1)')
    g.addColorStop(0.55, 'rgba(150, 16, 20, 0.45)')
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    flameGlow = { g }
  }

  function computeDpr(): number {
    const raw = window.devicePixelRatio || 1
    return Math.max(0.5, Math.min(raw, MAX_DPR, MAX_BACKING_W / camW))
  }

  function layout(): void {
    if (disposed) return
    viewW = window.innerWidth
    viewH = window.innerHeight

    // Smallest SOURCE_RATIO rectangle that still covers the viewport once the
    // camera has travelled the full parallax range and tilted. Both axes get
    // the margin, so the artwork can never expose an edge in any direction.
    const margin = 2 * Math.max(PARALLAX_X, PARALLAX_Y) + TILT_MARGIN
    const needW = viewW + margin
    const needH = viewH + margin
    if (needW / needH > SOURCE_RATIO) {
      camW = Math.ceil(needW)
      camH = Math.ceil(camW / SOURCE_RATIO)
    } else {
      camH = Math.ceil(needH)
      camW = Math.ceil(camH * SOURCE_RATIO)
    }
    dpr = computeDpr()

    camera.style.width = camW + 'px'
    camera.style.height = camH + 'px'

    canvas.width = Math.max(1, Math.round(camW * dpr))
    canvas.height = Math.max(1, Math.round(camH * dpr))
    canvas.style.width = camW + 'px'
    canvas.style.height = camH + 'px'

    buildFlameGlow()
  }

  // ---------------------------------------------------------------- pointer
  const pointer = { nx: 0, ny: 0, tx: 0, ty: 0, lastMove: -1e9 }

  function onPointerMove(e: PointerEvent): void {
    if (e.pointerType === 'touch') return
    pointer.nx = Math.max(-1, Math.min(1, (e.clientX / window.innerWidth - 0.5) * 2))
    pointer.ny = Math.max(-1, Math.min(1, (e.clientY / window.innerHeight - 0.5) * 2))
    pointer.tx = pointer.nx * PARALLAX_X
    pointer.ty = pointer.ny * PARALLAX_Y
    pointer.lastMove = performance.now()
  }

  function onPointerLeave(): void {
    pointer.nx = pointer.ny = pointer.tx = pointer.ty = 0
    pointer.lastMove = -1e9
  }

  // ---------------------------------------------------------------- sweep state
  let sweepStart = 0
  let sweepNext = 0
  let sweepInit = false

  // ---------------------------------------------------------------- animated render
  let last = 0
  let elapsed = 0
  const cam = { x: 0, y: 0, rx: 0, ry: 0 }
  let lastTransform = ''

  const perf = { workMs: 0, workPeak: 0, frames: 0 }
  const blueMini = { c: null as HTMLCanvasElement | null, w: BLUE_MINI_W, h: 0 }
  const silverMini = { c: null as HTMLCanvasElement | null, w: SILVER_MINI_W, h: 0 }
  let blueFlow: BlueFlow | null = null
  let silverFlow: SilverFlow | null = null

  const lut1 = new Float32Array(256)
  const lut2 = new Float32Array(256)
  const flickTab = new Float32Array(FLICKER_SIZE)
  for (let k = 0; k < FLICKER_SIZE; k++) {
    flickTab[k] = 0.72 + 0.28 * Math.sin((k / FLICKER_SIZE) * TWO_PI)
  }

  function applyCamera(dt: number, now: number): void {
    const k = 1 - Math.exp(-dt / EASE_TAU)
    // Ease back to rest once the pointer stops moving (or leaves the window).
    const active = now - pointer.lastMove <= PARALLAX_IDLE_MS
    const tx = active ? pointer.tx : 0
    const ty = active ? pointer.ty : 0
    const trx = active ? -pointer.ny * PARALLAX_TILT_DEG : 0
    const tryy = active ? pointer.nx * PARALLAX_TILT_DEG : 0
    cam.x += (tx - cam.x) * k
    cam.y += (ty - cam.y) * k
    cam.rx += (trx - cam.rx) * k
    cam.ry += (tryy - cam.ry) * k
    const tf =
      `translate3d(calc(-50% + ${cam.x.toFixed(2)}px), calc(-50% + ${cam.y.toFixed(2)}px), 0) ` +
      `perspective(1400px) rotateX(${cam.rx.toFixed(3)}deg) rotateY(${cam.ry.toFixed(3)}deg)`
    if (tf !== lastTransform) {
      lastTransform = tf
      camera.style.transform = tf
    }
  }

  function drawFlames(t: number): void {
    const sp = sprites
    if (!sp) return
    // Breathing: a very soft ambient red light around the flame cluster plus a
    // masked breathing pass on the flame mass itself, so the dark background
    // stays dark and the flame silhouettes are preserved.
    const breath = 0.5 + 0.5 * Math.sin(t * 0.00115 + 0.3 * Math.sin(t * 0.00043)) // ~5.5 s period
    ctx!.save()
    ctx!.globalCompositeOperation = 'screen'
    if (flameGlow) {
      ctx!.globalAlpha = 0.03 + breath * 0.035
      ctx!.fillStyle = flameGlow.g
      ctx!.fillRect(0, 0, camW, camH)
    }

    // breathing on the flame mass itself (masked by the artwork's red pixels)
    ctx!.imageSmoothingEnabled = true
    ctx!.globalAlpha = 0.09 + breath * 0.11
    ctx!.drawImage(sp.redSmall, 0, 0, camW, camH)

    // internal movement: the red mask re-drawn in horizontal slices with a tiny
    // phase-shifted offset, so flame interiors shimmer while silhouettes hold.
    const slices = 16
    const sh = camH / slices
    const ssw = sp.redSmallW
    const ssh = sp.redSmallH
    const srcH = ssh / slices + 1
    for (let s = 0; s < slices; s++) {
      const ph = t * 0.0009 + s * 0.72
      const dx = Math.sin(ph) * 1.5
      const dy = Math.cos(ph * 0.83) * 0.8
      ctx!.globalAlpha = 0.07 + 0.05 * (0.5 + 0.5 * Math.sin(t * 0.0017 + s * 0.55))
      ctx!.drawImage(sp.redSmall, 0, s * (ssh / slices), ssw, srcH, dx, s * sh + dy, camW, sh + 2)
    }
    ctx!.restore()
    ctx!.globalAlpha = 1
  }

  // Geodesic flow field along the blue contours (low-res). Each connected blue
  // region is BFS-walked from its top-most tip so a pulse follows the actual lines.
  function buildBlueFlow(): BlueFlow | null {
    const sp = sprites
    const mini = blueMini.c
    if (!sp || !mini) return null
    const fw = blueMini.w
    const fh = blueMini.h
    const sc = document.createElement('canvas')
    sc.width = fw
    sc.height = fh
    const sx = sc.getContext('2d', { willReadFrequently: true })
    if (!sx) return null
    sx.imageSmoothingEnabled = true
    sx.drawImage(sp.blue, 0, 0, fw, fh)
    const base = sx.getImageData(0, 0, fw, fh)
    const work = new ImageData(new Uint8ClampedArray(base.data), fw, fh)
    const d = base.data
    const present = new Uint8Array(fw * fh)
    for (let i = 0; i < fw * fh; i++) present[i] = d[i * 4 + 3] > 28 ? 1 : 0

    const field = new Float32Array(fw * fh) // 0..1 along-contour coordinate
    const comp = new Uint8Array(fw * fh)
    let cid = 0
    const queue = new Int32Array(fw * fh)
    for (let start = 0; start < fw * fh; start++) {
      if (!present[start] || comp[start]) continue
      cid++
      // collect component
      let qh = 0
      let qt = 0
      queue[qt++] = start
      comp[start] = cid
      let top = start
      while (qh < qt) {
        const i = queue[qh++]
        const x = i % fw
        const y = (i / fw) | 0
        if (y < ((top / fw) | 0)) top = i
        if (x > 0 && present[i - 1] && !comp[i - 1]) {
          comp[i - 1] = cid
          queue[qt++] = i - 1
        }
        if (x < fw - 1 && present[i + 1] && !comp[i + 1]) {
          comp[i + 1] = cid
          queue[qt++] = i + 1
        }
        if (y > 0 && present[i - fw] && !comp[i - fw]) {
          comp[i - fw] = cid
          queue[qt++] = i - fw
        }
        if (y < fh - 1 && present[i + fw] && !comp[i + fw]) {
          comp[i + fw] = cid
          queue[qt++] = i + fw
        }
      }
      const size = qt
      if (size < 6) continue
      // BFS distances from the top-most pixel of this component
      qh = 0
      qt = 0
      const dist = new Int16Array(size) // parallel to queue order
      queue[qt] = top
      dist[qt++] = 0
      const seen = new Uint8Array(fw * fh)
      seen[top] = 1
      let maxD = 0
      while (qh < qt) {
        const i = queue[qh]
        const dd = dist[qh]
        qh++
        if (dd > maxD) maxD = dd
        const x = i % fw
        const y = (i / fw) | 0
        const push = (j: number): void => {
          if (present[j] && comp[j] === cid && !seen[j]) {
            seen[j] = 1
            queue[qt] = j
            dist[qt] = dd + 1
            qt++
          }
        }
        if (x > 0) push(i - 1)
        if (x < fw - 1) push(i + 1)
        if (y > 0) push(i - fw)
        if (y < fh - 1) push(i + fw)
      }
      if (maxD < 4) continue
      for (let q = 0; q < qt; q++) field[queue[q]] = dist[q] / maxD
    }

    // Flatten the per-pixel inputs into typed arrays so each frame only visits
    // the masked pixels and does no allocation or field lookups.
    let count = 0
    for (let i = 0; i < fw * fh; i++) if (d[i * 4 + 3] !== 0) count++
    const offs = new Int32Array(count)
    const fidx = new Uint16Array(count)
    const strand = new Float32Array(count)
    const phase = new Uint16Array(count)
    const a0 = new Float32Array(count)
    let k = 0
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const i = y * fw + x
        const o = i * 4
        const a = d[o + 3]
        if (a === 0) continue
        const f = field[i]
        // thin bright filament riding the contour's own edge
        const edge =
          Math.abs(x > 0 ? f - field[i - 1] : 0) + Math.abs(y > 0 ? f - field[i - fw] : 0)
        offs[k] = o
        fidx[k] = Math.round(f * 255)
        strand[k] = edge > 0.02 ? 0.18 : 0
        phase[k] = Math.round(((x * 1.7 + y * 2.3) / TWO_PI) * FLICKER_SIZE) & (FLICKER_SIZE - 1)
        a0[k] = a / 255
        k++
      }
    }
    return { components: cid, n: count, offs, fidx, strand, phase, a0, work }
  }

  function drawElectric(t: number): void {
    if (!blueFlow) blueFlow = buildBlueFlow()
    const bf = blueFlow
    const sc = blueMini.c
    if (!bf || !sc) return
    const sx = sc.getContext('2d')
    if (!sx) return

    const p1 = (t % ELECTRIC_PERIOD) / ELECTRIC_PERIOD // main pulse: root -> tips
    const p2 = ((t + ELECTRIC_PERIOD * 0.52) % ELECTRIC_PERIOD) / ELECTRIC_PERIOD
    for (let k = 0; k < 256; k++) {
      const f = k / 255
      lut1[k] = pulseAt(f, p1, ELECTRIC_BAND)
      lut2[k] = pulseAt(f, p2, ELECTRIC_BAND * 0.7) * 0.55
    }

    const d = bf.work.data
    const n = bf.n
    const offs = bf.offs
    const fidx = bf.fidx
    const strand = bf.strand
    const phase = bf.phase
    const a0 = bf.a0
    const tShift = Math.floor(((t * 0.011) / TWO_PI) * FLICKER_SIZE)

    for (let p = 0; p < n; p++) {
      const o = offs[p]
      const fi = fidx[p]
      let e = lut1[fi] + lut2[fi] + strand[p]
      if (e > 1) e = 1
      const flick = flickTab[(tShift + phase[p]) & (FLICKER_SIZE - 1)]
      d[o] = (118 + 100 * e + 0.5) | 0
      d[o + 1] = (176 + 70 * e + 0.5) | 0
      d[o + 2] = 255
      const al = a0[p] * (0.16 + e * 0.95) * flick * 255 + 0.5
      d[o + 3] = al > 255 ? 255 : al | 0
    }
    sx.putImageData(bf.work, 0, 0)

    ctx!.save()
    ctx!.globalCompositeOperation = 'screen'
    ctx!.globalAlpha = 0.85
    ctx!.imageSmoothingEnabled = true
    ctx!.drawImage(sc, 0, 0, camW, camH)
    ctx!.restore()
    ctx!.globalAlpha = 1
  }

  function buildSilverFlow(): SilverFlow | null {
    const sp = sprites
    const sc = silverMini.c
    const m = masks
    if (!sp || !sc || !m) return null
    const mw = silverMini.w
    const mh = silverMini.h
    const sx = sc.getContext('2d', { willReadFrequently: true })
    if (!sx) return null
    sx.clearRect(0, 0, mw, mh)
    sx.imageSmoothingEnabled = true
    sx.drawImage(sp.silver, 0, 0, mw, mh)
    const base = sx.getImageData(0, 0, mw, mh)
    const d = base.data
    let count = 0
    for (let i = 0; i < mw * mh; i++) if (d[i * 4 + 3] !== 0) count++
    const offs = new Int32Array(count)
    const xs = new Int16Array(count)
    const yOff = new Float32Array(count)
    const a0 = new Float32Array(count)
    const slant = 0.8 // band runs across the bolt, perpendicular to its axis
    const mid = mh * 0.5
    let k = 0
    for (let y = 0; y < mh; y++) {
      const ro = (y - mid) * slant
      for (let x = 0; x < mw; x++) {
        const o = (y * mw + x) * 4
        const a = d[o + 3]
        if (a === 0) continue
        offs[k] = o
        xs[k] = x
        yOff[k] = ro
        a0[k] = a / 255
        k++
      }
    }
    return { n: count, offs, xs, yOff, a0, work: new ImageData(new Uint8ClampedArray(base.data), mw, mh) }
  }

  function drawSweep(t: number): void {
    if (!sweepInit) {
      sweepInit = true
      sweepNext = t + SWEEP_FIRST_DELAY
    }
    if (sweepStart === 0 && t >= sweepNext) sweepStart = t
    if (sweepStart === 0) return

    const p = (t - sweepStart) / SWEEP_DURATION
    if (p >= 1) {
      sweepStart = 0
      sweepNext = t + SWEEP_GAP_MIN + Math.random() * (SWEEP_GAP_MAX - SWEEP_GAP_MIN)
      return
    }
    if (p < 0) return

    if (!silverFlow) silverFlow = buildSilverFlow()
    const sf = silverFlow
    const sc = silverMini.c
    const m = masks
    if (!sf || !sc || !m) return
    const sx = sc.getContext('2d')
    if (!sx) return

    const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2
    const b = m.silverBounds
    const pad = (b.maxX - b.minX) * 0.45
    const x0 = b.minX - pad
    const x1 = b.maxX + pad
    const posX = x0 + (x1 - x0) * e

    const mw = silverMini.w
    const kx = mw / W
    const px = posX * kx
    const bandW = (W * 0.07) * kx // ~7% of artwork width
    const d = sf.work.data
    const n = sf.n
    const offs = sf.offs
    const xs = sf.xs
    const yOff = sf.yOff
    const a0 = sf.a0

    for (let k = 0; k < n; k++) {
      const o = offs[k]
      const v = 1 - Math.abs(xs[k] - yOff[k] - px) / bandW
      if (v <= 0) {
        d[o + 3] = 0
        continue
      }
      const core = v * v * v
      const halo = Math.pow(v, 1.25) * 0.5
      let g = core + halo
      if (g > 1) g = 1
      // polished metal: a cool silver halo with a white-hot core
      d[o] = (196 + 59 * core + 0.5) | 0
      d[o + 1] = (214 + 41 * core + 0.5) | 0
      d[o + 2] = 255
      d[o + 3] = (g * a0[k] * 255 + 0.5) | 0
    }
    sx.putImageData(sf.work, 0, 0)

    ctx!.save()
    ctx!.globalCompositeOperation = 'screen'
    ctx!.globalAlpha = 0.95
    ctx!.imageSmoothingEnabled = true
    ctx!.drawImage(sc, 0, 0, camW, camH)
    ctx!.restore()
    ctx!.globalAlpha = 1
  }

  // ---------------------------------------------------------------- main loop
  function frame(now: number): void {
    if (disposed) return
    raf = requestAnimationFrame(frame)
    const dt = Math.min(64, Math.max(0, now - last))
    last = now
    elapsed += dt
    const t = elapsed

    // follow DPI / display-scale changes without a window resize event
    const wantDpr = camW > 0 ? computeDpr() : dpr
    if (Math.abs(wantDpr - dpr) > 0.001) layout()

    applyCamera(dt, now)

    if (masksReady) {
      const workStart = performance.now()
      ctx!.setTransform(1, 0, 0, 1, 0, 0)
      ctx!.clearRect(0, 0, canvas.width, canvas.height)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawFlames(t)
      drawElectric(t)
      drawSweep(t)
      const work = performance.now() - workStart
      perf.frames++
      perf.workMs = perf.frames === 1 ? work : perf.workMs * 0.95 + work * 0.05
      if (work > perf.workPeak) perf.workPeak = work
    }
  }

  // ---------------------------------------------------------------- boot
  function onArtReady(): void {
    if (disposed) return
    buildMasks(art)
    if (!masksReady) return
    buildSprites()
    blueMini.h = Math.round(blueMini.w * (H / W))
    blueMini.c = document.createElement('canvas')
    blueMini.c.width = blueMini.w
    blueMini.c.height = blueMini.h
    silverMini.h = Math.round(silverMini.w * (H / W))
    silverMini.c = document.createElement('canvas')
    silverMini.c.width = silverMini.w
    silverMini.c.height = silverMini.h
    blueFlow = null
    silverFlow = null

    layout()
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }

  function onArtLoad(): void {
    onArtReady()
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  document.documentElement.addEventListener('mouseleave', onPointerLeave)
  window.addEventListener('blur', onPointerLeave)
  window.addEventListener('resize', layout)

  if (art.complete && art.naturalWidth > 0) onArtReady()
  else art.addEventListener('load', onArtLoad, { once: true })

  return () => {
    disposed = true
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    window.removeEventListener('pointermove', onPointerMove)
    document.documentElement.removeEventListener('mouseleave', onPointerLeave)
    window.removeEventListener('blur', onPointerLeave)
    window.removeEventListener('resize', layout)
    art.removeEventListener('load', onArtLoad)
  }
}
