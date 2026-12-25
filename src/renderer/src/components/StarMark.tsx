import { useId } from 'react'

const STAR_POINTS = '50,2 61.2,34.6 95.7,35.2 68.1,55.9 78.2,88.8 50,69 21.8,88.8 31.9,55.9 4.3,35.2 38.8,34.6'

// The chrome star from the reference artwork — JEDD's logo mark.
export default function StarMark({ size = 16 }: { size?: number }) {
  const uid = useId()
  const gradId = `star-chrome-${uid.replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden
      style={{ filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.35))' }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.45" stopColor="#E4E9F1" />
          <stop offset="0.55" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#A2ABC0" />
        </linearGradient>
      </defs>
      <polygon points={STAR_POINTS} fill={`url(#${gradId})`} stroke="#FFFFFF" strokeWidth={5} strokeLinejoin="round" />
      <polygon points={STAR_POINTS} fill="none" stroke="#D01F2E" strokeWidth={1.4} opacity={0.55} transform="translate(-1.6 0)" />
      <polygon points={STAR_POINTS} fill="none" stroke="#2A4FE4" strokeWidth={1.4} opacity={0.55} transform="translate(1.6 0)" />
    </svg>
  )
}
