import { useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Project } from '../../types/portfolio'

export function WritingManuscript({ projects, onOpen }: { projects: Project[]; onOpen: (project: Project) => void }) {
  const writings = projects.filter((project) => project.category === 'Writing')
  const stageRef = useRef<HTMLDivElement>(null)
  const glowRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)

  const goTo = (index: number) => {
    const stage = stageRef.current
    if (!stage) return
    const stride = stage.clientHeight + Number.parseFloat(getComputedStyle(stage).rowGap || '0')
    stage.scrollTo({ top: index * stride, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  return (
    <section
      className="writing-manuscript"
      aria-label="Writing portfolio"
      onPointerMove={(event) => {
        if (event.pointerType === 'touch' || !glowRef.current) return
        const bounds = event.currentTarget.getBoundingClientRect()
        glowRef.current.style.left = `${event.clientX - bounds.left}px`
        glowRef.current.style.top = `${event.clientY - bounds.top}px`
        glowRef.current.style.opacity = '1'
      }}
      onPointerLeave={() => { if (glowRef.current) glowRef.current.style.opacity = '0' }}
    >
      <div ref={glowRef} className="writing-manuscript__glow" aria-hidden="true" />
      <div className="writing-manuscript__toolbar">
        <p>{writings.length ? `Reading ${String(active + 1).padStart(2, '0')} / ${String(writings.length).padStart(2, '0')}` : 'A place for the words'}</p>
        {writings.length > 1 && <div>
          <button type="button" aria-label="Previous writing piece" disabled={active === 0} onClick={() => goTo(active - 1)}>↑</button>
          <button type="button" aria-label="Next writing piece" disabled={active === writings.length - 1} onClick={() => goTo(active + 1)}>↓</button>
        </div>}
      </div>
      <div
        ref={stageRef}
        className="writing-manuscript__stage"
        tabIndex={0}
        aria-label="Scroll through writing pieces"
        onScroll={(event) => {
          const stage = event.currentTarget
          const stride = stage.clientHeight + Number.parseFloat(getComputedStyle(stage).rowGap || '0')
          setActive(Math.max(0, Math.min(writings.length - 1, Math.round(stage.scrollTop / stride))))
        }}
      >
        {writings.length ? writings.map((project, index) => (
          <article
            className={`writing-manuscript__page${active === index ? ' is-active' : ''}`}
            key={project.id}
            role="button"
            tabIndex={0}
            aria-label={`Read ${project.title}`}
            aria-haspopup="dialog"
            onClick={() => onOpen(project)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(project) }
            }}
          >
            <div>
              <p className="writing-manuscript__type">{project.category} · {String(index + 1).padStart(2, '0')}</p>
              <h3>{project.title}</h3>
              <p className="writing-manuscript__excerpt">{project.description || 'A selected piece from Kavya’s writing portfolio.'}</p>
            </div>
            <span className="writing-manuscript__read">Read piece <i aria-hidden="true">↗</i></span>
          </article>
        )) : (
          <article className="writing-manuscript__page writing-manuscript__page--empty">
            <div>
              <p className="writing-manuscript__type">Writing · In progress</p>
              <h3>Every story<br />starts somewhere.</h3>
              <p className="writing-manuscript__excerpt">Approved writing pieces will appear here.</p>
            </div>
          </article>
        )}
      </div>
      {writings.length > 1 && <div className="writing-manuscript__progress" aria-hidden="true" style={{ '--writing-progress': `${((active + 1) / writings.length) * 100}%` } as CSSProperties} />}
    </section>
  )
}
