import { useEffect, useRef, useState } from 'react'

type LiquidApp = {
  liquidPlane: { material: { metalness: number; roughness: number }; uniforms: { displacementScale: { value: number } } }
  loadImage: (src: string) => void
  setRain: (enabled: boolean) => void
  dispose?: () => void
}

export function ContactWater() {
  const hostRef = useRef<HTMLDivElement>(null)
  const [fallback, setFallback] = useState(false)

  useEffect(() => {
    const host = hostRef.current
    const canvas = host?.querySelector('canvas')
    if (!host || !canvas) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const simple = window.matchMedia('(max-width: 700px), (pointer: coarse)').matches
    if (still || simple || !('WebGLRenderingContext' in window)) {
      setFallback(true)
      return
    }

    let app: LiquidApp | undefined
    let disposed = false
    let visible = false
    const start = async () => {
      if (!visible || app || disposed) return
      try {
        const module = await import('threejs-components/build/backgrounds/liquid1.min.js') as { default: (canvas: HTMLCanvasElement) => LiquidApp }
        if (!visible || disposed) return
        app = module.default(canvas)
        app.loadImage('/assets/textures/contact-water.svg')
        app.liquidPlane.material.metalness = 0.55
        app.liquidPlane.material.roughness = 0.38
        app.liquidPlane.uniforms.displacementScale.value = 2.2
        app.setRain(false)
      } catch {
        setFallback(true)
      }
    }
    const stop = () => {
      app?.dispose?.()
      app = undefined
      canvas.width = 1
      canvas.height = 1
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) void start()
      else stop()
    }, { rootMargin: '150px' })
    observer.observe(host)

    return () => {
      disposed = true
      observer.disconnect()
      stop()
    }
  }, [])

  return (
    <div ref={hostRef} className={`contact-water${fallback ? ' contact-water--fallback' : ''}`} aria-hidden="true">
      <canvas className="contact-water__canvas" />
      <div className="contact-water__fallback" />
    </div>
  )
}
