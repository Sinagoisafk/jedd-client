export default function ProgressBar({ current, total }: { current: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((current / total) * 100))) : 0
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 flex-1 overflow-hidden border border-line bg-void">
        {/* scaleX instead of width keeps the fill on the compositor — no layout per tick */}
        <div
          className="chrome-fill h-full w-full origin-left transition-transform duration-100 ease-linear"
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      </div>
      <span className="w-12 shrink-0 text-right font-mono text-[11px] text-chrome-300">{pct}%</span>
    </div>
  )
}
