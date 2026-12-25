import { useEffect, useRef } from 'react'
import Panel from '../components/Panel'
import { useStore } from '../state/store'

export default function Console() {
  const { launchState, logLines } = useStore()
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [logLines])

  return (
    <div className="flex h-full flex-col gap-4 p-5">
      <Panel
        title="Console"
        className="min-h-0 flex-1"
        bodyClassName="p-0"
        right={
          <span className="badge">
            {launchState.status === 'running'
              ? 'RUNNING'
              : launchState.status === 'starting'
                ? 'STARTING'
                : launchState.status === 'exited'
                  ? `EXIT ${launchState.code ?? 0}`
                  : 'IDLE'}
          </span>
        }
      >
        <div ref={bodyRef} className="h-full overflow-y-auto bg-black/40 p-4">
          {logLines.length === 0 ? (
            <p className="text-[11px] italic text-chrome-500">Game output will stream here.</p>
          ) : (
            logLines.map((line, i) => (
              <div
                key={`${i}-${line.slice(0, 12)}`}
                className={`whitespace-pre-wrap break-all font-mono text-[11px] leading-[1.5] ${
                  line.startsWith('[JEDD]') ? 'font-semibold text-chrome-50' : 'text-chrome-300'
                }`}
              >
                {line}
              </div>
            ))
          )}
        </div>
      </Panel>
    </div>
  )
}
