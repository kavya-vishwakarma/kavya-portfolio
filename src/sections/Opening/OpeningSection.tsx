import { useEffect, useState } from 'react'
import { LiquidGlassK } from '../../components/ui/liquid-glass-logo-reveal'

export function OpeningSection({ onEnter }: { onEnter: () => void }) {
  const [exiting, setExiting] = useState(false)

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let exitTimer = 0
    const settleTimer = window.setTimeout(() => {
      setExiting(true)
      exitTimer = window.setTimeout(onEnter, reducedMotion ? 0 : 700)
    }, reducedMotion ? 350 : 3500)
    return () => {
      window.clearTimeout(settleTimer)
      window.clearTimeout(exitTimer)
    }
  }, [onEnter])

  return (
    <section className={`opening${exiting ? ' opening--exiting' : ''}`} aria-label="Portfolio introduction">
      <div className="opening__grain" aria-hidden="true" />
      <LiquidGlassK className="opening__glass" style={{ position: 'absolute', inset: 0 }} look="dark" background="#070b14" logoColor="#eaf0fa" tileSize={760} logoScale={0.8} finalScale={0.8} loop={false} speed={1} />
    </section>
  )
}
