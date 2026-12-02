import { useEffect, useMemo, useRef, useState } from 'react'

export type WorksWheelItem = {
  id: string
  title: string
  image: string | null
  onOpen: () => void
}

type WorksWheelProps = {
  items: WorksWheelItem[]
}

const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value))
const STEP = 38
const WHEEL_UNITS = 820
const DRAG_UNITS = 360

export function WorksWheel({ items }: WorksWheelProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const wheelRef = useRef<HTMLDivElement>(null)
  const cardsRef = useRef<(HTMLButtonElement | null)[]>([])
  const facesRef = useRef<(HTMLSpanElement | null)[]>([])
  const turn = useRef(0)
  const target = useRef(0)
  const dragY = useRef<number | null>(null)
  const settleTimer = useRef(0)
  const [active, setActive] = useState(0)
  const [stage, setStage] = useState({ width: 0, height: 0 })
  const last = Math.max(0, items.length - 1)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const resize = () => setStage({ width: stage.clientWidth, height: stage.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(stage)
    return () => observer.disconnect()
  }, [items.length > 0])

  const metrics = useMemo(() => {
    const mobile = stage.width < 800
    const cardWidth = Math.min(stage.width * (mobile ? 0.5 : 0.42), stage.height * (mobile ? 0.36 : 0.46))
    const cardHeight = cardWidth * 0.64
    const ringRadius = cardWidth * (mobile ? 0.62 : 0.7)
    const ringScale = items.length ? clamp((((2 * Math.PI * ringRadius) / items.length) * 0.82) / cardWidth, 0.3, 1) : 1
    return { cardWidth, cardHeight, ringRadius, ringScale, drumRadius: cardHeight * 2.12, depth: cardHeight * 3.2 }
  }, [items.length, stage])

  useEffect(() => {
    if (!stage.height) return
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const gap = target.current - turn.current
      turn.current = Math.abs(gap) < 0.001 ? target.current : turn.current + gap * 0.12
      const transition = clamp(turn.current, 0, 1)
      const position = Math.max(0, turn.current - 1)
      if (wheelRef.current) wheelRef.current.style.transform = `translateZ(${-transition * metrics.drumRadius}px)`

      for (let index = 0; index < items.length; index += 1) {
        const distance = index - position
        const ringAngle = distance * (360 / Math.max(1, items.length))
        const drumAngle = distance * STEP
        const card = cardsRef.current[index]
        if (!card) continue
        const bow = -metrics.cardHeight * 1.76 * (1 - Math.cos((drumAngle * Math.PI) / 180))
        card.style.transform = `translateX(${transition * bow}px) rotateZ(${(1 - transition) * ringAngle}deg) translateY(${-(1 - transition) * metrics.ringRadius}px) rotateX(${transition * drumAngle}deg) translateZ(${transition * metrics.drumRadius}px)`
        card.style.opacity = transition > 0.45 && Math.abs(distance) > 1.65 ? '0' : '1'
        card.style.zIndex = String(Math.round(100 - Math.abs(distance) * 3))
        card.style.pointerEvents = transition > 0.45 && Math.abs(distance) > 1.65 ? 'none' : 'auto'
        if (facesRef.current[index]) facesRef.current[index]!.style.transform = `scale(${metrics.ringScale + (1 - metrics.ringScale) * transition})`
      }
      const next = clamp(Math.round(position), 0, last)
      setActive((current) => current === next ? current : next)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [items.length, last, metrics, stage.height])

  const moveTo = (value: number) => { target.current = clamp(value, 0, last + 1) }

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const onWheel = (event: WheelEvent) => {
      const next = target.current + event.deltaY / WHEEL_UNITS
      if (next > 0 && next < last + 1) event.preventDefault()
      moveTo(next)
      window.clearTimeout(settleTimer.current)
      settleTimer.current = window.setTimeout(() => moveTo(Math.round(target.current)), 140)
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => { stage.removeEventListener('wheel', onWheel); window.clearTimeout(settleTimer.current) }
  }, [items.length, last])

  if (!items.length) return <p className="works-wheel__empty">Approved videos assigned to Video work will appear here.</p>

  return (
    <section className="works-wheel" aria-label="Video work">
      <div
        ref={stageRef}
        className="works-wheel__stage"
        role="listbox"
        aria-label="Video work"
        aria-activedescendant={`video-wheel-${items[active]?.id}`}
        tabIndex={0}
        style={{ perspective: `${metrics.depth}px` }}
        onPointerDown={(event) => {
          if (event.target instanceof Element && event.target.closest('button')) return
          dragY.current = event.clientY
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          if (dragY.current === null) return
          moveTo(target.current + (dragY.current - event.clientY) / DRAG_UNITS)
          dragY.current = event.clientY
        }}
        onPointerUp={() => { dragY.current = null; moveTo(Math.round(target.current)) }}
        onPointerCancel={() => { dragY.current = null }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowRight') moveTo(Math.round(target.current) + 1)
          else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') moveTo(Math.round(target.current) - 1)
          else return
          event.preventDefault()
        }}
      >
        <div ref={wheelRef} className="works-wheel__ring">
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={(element) => { cardsRef.current[index] = element }}
              id={`video-wheel-${item.id}`}
              type="button"
              role="option"
              aria-selected={index === active}
              className="works-wheel__card"
              style={{ width: metrics.cardWidth, height: metrics.cardHeight, marginLeft: -metrics.cardWidth / 2, marginTop: -metrics.cardHeight / 2 }}
              onClick={item.onOpen}
            >
              <span className="works-wheel__face" ref={(element) => { facesRef.current[index] = element }}>
                {item.image ? <img src={item.image} alt="" loading="lazy" /> : <span className="works-wheel__poster" aria-hidden="true">▶</span>}
                <span className="works-wheel__shade" />
                <span className="works-wheel__card-title">{item.title}</span>
                <span className="works-wheel__play">Play</span>
              </span>
            </button>
          ))}
        </div>
        <p className="works-wheel__label">{items[active]?.title}</p>
        <p className="works-wheel__instruction">Scroll, drag or use arrow keys to browse · tap a video to play</p>
        <ol className="works-wheel__index" aria-label="Video index">
          {items.map((item, index) => <li key={item.id}><button type="button" className={index === active ? 'is-active' : ''} onClick={() => moveTo(index + 1)}>{String(index + 1).padStart(2, '0')}</button></li>)}
        </ol>
      </div>
    </section>
  )
}
