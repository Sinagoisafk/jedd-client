import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import StarMark from '../StarMark'

export { formatDate, formatMb, formatTime } from '../../api'

export function DashCard({
  title,
  right,
  children,
  className = '',
  bodyClassName = '',
  delay = 0
}: {
  title: string
  right?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  delay?: number
}) {
  return (
    <section
      className={`jd-card relative flex min-h-0 flex-col ${className}`}
      style={delay ? { animationDelay: `${delay}ms` } : undefined}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <StarMark size={11} />
          <h2 className="label-bright text-[12px]">{title}</h2>
        </div>
        {right}
      </header>
      <div className={`min-h-0 flex-1 p-4 ${bodyClassName}`}>{children}</div>
    </section>
  )
}

export function StatusPill({
  tone = 'neutral',
  children
}: {
  tone?: 'neutral' | 'ready' | 'starting' | 'running' | 'error' | 'amber'
  children: ReactNode
}) {
  return <span className={`jd-status-pill jd-status-pill--${tone}`}>{children}</span>
}

export function Dot({ tone = 'neutral' }: { tone?: 'neutral' | 'green' | 'red' | 'amber' }) {
  return <span className={`jd-dot jd-dot--${tone}`} />
}

export function Avatar({
  name,
  size = 32,
  className = ''
}: {
  name: string
  size?: number
  className?: string
}) {
  const initial = (name.trim().slice(0, 1) || '?').toUpperCase()
  return (
    <span
      className={`jd-avatar shrink-0 ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.46) }}
      aria-hidden
    >
      {initial}
    </span>
  )
}

// Floating dropdown rendered in a portal on document.body so it is never
// clipped or covered by neighbouring glass cards (backdrop-filter creates
// stacking contexts). Positioned from the anchor's bounding rect.
export function PortalMenu({
  open,
  anchorRef,
  onClose,
  width,
  align = 'left',
  label,
  children
}: {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
  width?: number
  align?: 'left' | 'right'
  label: string
  children: ReactNode
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{
    top?: number
    bottom?: number
    left: number
    width: number
    maxHeight: number
    openUp: boolean
  } | null>(null)

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) {
      setPos(null)
      return
    }
    const gap = 6
    const edge = 8
    const r = anchorRef.current.getBoundingClientRect()
    const w = width ?? r.width
    const rawLeft = align === 'right' ? r.right - w : r.left
    const maxLeft = Math.max(edge, window.innerWidth - w - edge)
    const left = Math.min(Math.max(edge, rawLeft), maxLeft)
    const spaceBelow = window.innerHeight - r.bottom - gap - edge
    const spaceAbove = r.top - gap - edge
    // Long account/profile lists scroll inside the menu and flip above the
    // anchor when there is not enough room below it.
    const openUp = spaceBelow < 200 && spaceAbove > spaceBelow
    const maxHeight = Math.max(0, openUp ? spaceAbove : spaceBelow)
    if (openUp) {
      setPos({
        bottom: window.innerHeight - r.top + gap,
        left,
        width: w,
        maxHeight,
        openUp
      })
    } else {
      setPos({ top: r.bottom + gap, left, width: w, maxHeight, openUp })
    }
  }, [open, anchorRef, width, align])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (menuRef.current?.contains(target) || anchorRef.current?.contains(target)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onScroll = (e: Event) => {
      const target = e.target
      if (target instanceof Node && menuRef.current?.contains(target)) return
      onClose()
    }
    const onResize = () => onClose()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open, onClose, anchorRef])

  if (!open || !pos) return null

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      aria-label={label}
      className="jd-menu"
      style={{
        top: pos.top,
        bottom: pos.bottom,
        left: pos.left,
        width: pos.width,
        maxHeight: pos.maxHeight,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        transformOrigin: pos.openUp ? 'bottom center' : 'top center'
      }}
    >
      {children}
    </div>,
    document.body
  )
}

export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}
