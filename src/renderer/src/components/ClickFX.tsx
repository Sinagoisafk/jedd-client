import { useEffect, useRef } from 'react'

// Chromatic click ripple: one expanding double-ring + a quick core flash at the
// pointer. Appended straight to the DOM so clicks never trigger React renders.
export default function ClickFX() {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const onDown = (e: PointerEvent): void => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const fx = document.createElement('span')
      fx.className = 'click-fx'
      fx.style.left = `${e.clientX}px`
      fx.style.top = `${e.clientY}px`
      fx.innerHTML = '<span class="click-fx-ring"></span><span class="click-fx-star"></span>'
      host.appendChild(fx)
      window.setTimeout(() => fx.remove(), 520)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [])

  return <div ref={hostRef} className="pointer-events-none fixed inset-0 z-[100]" aria-hidden />
}
