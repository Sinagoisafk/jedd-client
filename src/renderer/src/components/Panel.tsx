import { ReactNode } from 'react'
import StarMark from './StarMark'

interface Props {
  title?: string
  right?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}

export default function Panel({ title, right, children, className, bodyClassName }: Props) {
  return (
    <section className={`sticker flex min-h-0 flex-col overflow-hidden ${className ?? ''}`}>
      {title && (
        <header className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-5 py-3">
          <div className="flex items-center gap-2">
            <StarMark size={11} />
            <h2 className="label-bright">{title}</h2>
          </div>
          {right}
        </header>
      )}
      <div className={`min-h-0 flex-1 p-5 ${bodyClassName ?? ''}`}>{children}</div>
    </section>
  )
}
