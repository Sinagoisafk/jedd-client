import { useEffect, useRef } from 'react'
import wall from '../assets/wall.png'
import { mountBackgroundFx } from './backgroundFx'

// One continuous skull + flame artwork behind the entire launcher (title bar,
// sidebar, every page, dialogs). The artwork itself is drawn untouched; the
// effect canvas re-draws only the artwork's own flame / blue-outline / emblem
// pixels so flame breathing, contour electricity and the metallic logo glint
// stay inside the original shapes. The whole camera drifts toward the pointer
// with a soft ease and a slight 3D tilt, then eases back to rest when the
// pointer stops or leaves the window. All parallax work is a single
// GPU-composited transform on the camera wrapper.
export default function Background() {
  const cameraRef = useRef<HTMLDivElement>(null)
  const artRef = useRef<HTMLImageElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const camera = cameraRef.current
    const art = artRef.current
    const canvas = canvasRef.current
    if (!camera || !art || !canvas) return
    return mountBackgroundFx(camera, art, canvas)
  }, [])

  return (
    <div
      data-app-bg="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#040407]"
      aria-hidden
    >
      <div ref={cameraRef} className="bg-camera">
        <img ref={artRef} src={wall} alt="" className="bg-art" draggable={false} />
        <canvas ref={canvasRef} className="bg-fx" />
      </div>
      {/* soft edge vignette — the artwork drifts beneath it */}
      <div className="bg-edge-vignette" />
      {/* static readability washes — the artwork drifts beneath them */}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(6,6,9,0.54)_0%,rgba(6,6,9,0.28)_20%,rgba(6,6,9,0.05)_38%,rgba(6,6,9,0)_50%)]" />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(6,6,9,0.3)_0%,rgba(6,6,9,0.03)_11%,rgba(6,6,9,0)_28%,rgba(6,6,9,0)_80%,rgba(6,6,9,0.36)_100%)]" />
    </div>
  )
}
