import { useEffect, useRef, useState } from 'react'
import type * as THREE from 'three'
import { gsap, ScrollTrigger } from '../../animations/gsap'
import { expertise } from '../../data/portfolio'

export function ExpertiseSection() {
  const sectionRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const active = expertise[activeIndex]

  useEffect(() => {
    const section = sectionRef.current
    const canvas = canvasRef.current
    if (!section || !canvas) return

    let cancelled = false
    let cleanup = () => {}
    const updateContent = (progress: number) => setActiveIndex(Math.min(expertise.length - 1, Math.floor(progress * expertise.length)))
    const contentTrigger = ScrollTrigger.create({
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: (trigger) => updateContent(trigger.progress),
      onRefresh: (trigger) => updateContent(trigger.progress),
    })
    const loadScene = () => {
      if (window.matchMedia('(max-width: 700px), (pointer: coarse), (prefers-reduced-motion: reduce)').matches) return
      void import('three').then((THREE) => {
        if (cancelled) return
        let renderer: THREE.WebGLRenderer
        try {
          renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
        } catch {
          return
        }
  
        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
          camera.position.set(0, 0, 16)
        const staircase = new THREE.Group()
        const stepGeometry = new THREE.BoxGeometry(2.5, 0.075, 0.9)
        const edgeGeometry = new THREE.EdgesGeometry(stepGeometry)
        const lineMaterial = new THREE.LineBasicMaterial({ color: 0x5b8def, transparent: true, opacity: 0.3, depthWrite: false })
        for (let index = 0; index < 36; index += 1) {
          const angle = index * (Math.PI / 6)
          const step = new THREE.LineSegments(edgeGeometry, lineMaterial)
          step.position.set(Math.cos(angle) * 2.15, (index - 17.5) * 0.27, Math.sin(angle) * 2.15)
          step.rotation.y = -angle
          staircase.add(step)
        }
  
        const labelResources: { texture: THREE.CanvasTexture; material: THREE.SpriteMaterial }[] = []
        expertise.forEach((_, index) => {
          const item = expertise[expertise.length - 1 - index]
          const labelCanvas = document.createElement('canvas')
          const context = labelCanvas.getContext('2d')
          if (!context) return
          context.font = '600 72px "Shantell Sans", sans-serif'
          const textWidth = context.measureText(item.title).width
          labelCanvas.width = Math.ceil(textWidth + 96)
          labelCanvas.height = 180
          const labelContext = labelCanvas.getContext('2d')!
          labelContext.font = '600 72px "Shantell Sans", sans-serif'
          labelContext.textAlign = 'center'
          labelContext.textBaseline = 'middle'
          labelContext.fillStyle = '#eaf0fa'
          labelContext.fillText(item.title, labelCanvas.width / 2, labelCanvas.height / 2)
          const texture = new THREE.CanvasTexture(labelCanvas)
          texture.colorSpace = THREE.SRGBColorSpace
          const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false })
          const label = new THREE.Sprite(material)
          const stepIndex = 2 + index * 6
          const angle = stepIndex * (Math.PI / 6)
          const width = Math.min(4.8, (labelCanvas.width / labelCanvas.height) * 0.68)
          label.scale.set(width, 0.68, 1)
          label.position.set(Math.cos(angle) * 2.15, (stepIndex - 17.5) * 0.27 + 0.5, Math.sin(angle) * 2.15)
          staircase.add(label)
          labelResources.push({ texture, material })
        })
  
        const axisGeometry = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, -5.1, 0),
          new THREE.Vector3(0, 5.1, 0),
        ])
        staircase.add(new THREE.Line(axisGeometry, lineMaterial))
        scene.add(staircase)
        renderer.setClearColor(0x000000, 0)
        let mobileOffset = 0
  
        const resize = () => {
          const { width, height } = canvas.getBoundingClientRect()
          if (!width || !height) return
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
          renderer.setSize(width, height, false)
          camera.aspect = width / height
          camera.updateProjectionMatrix()
          const compact = width < 800
          staircase.position.x = compact ? 0.15 : 4.5
          staircase.scale.setScalar(compact ? 0.44 : 1)
          mobileOffset = compact ? -0.35 : 0
          staircase.position.y = mobileOffset
          camera.position.z = 16
          camera.updateProjectionMatrix()
          renderer.render(scene, camera)
        }
        const resizeObserver = new ResizeObserver(resize)
        resizeObserver.observe(canvas)
  
        const motion = { rotation: 0, elevation: -0.8, rise: 0 }
        const render = () => {
          staircase.rotation.y = motion.rotation
          staircase.position.y = motion.rise + mobileOffset
          camera.position.y = motion.elevation
          camera.lookAt(0, 0, 0)
          renderer.render(scene, camera)
        }
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        const context = gsap.context(() => {
          gsap.to(motion, {
            rotation: reducedMotion ? 0 : Math.PI * 6,
            elevation: reducedMotion ? -0.8 : 1.2,
            rise: reducedMotion ? 0 : 4.2,
            ease: 'none',
            onUpdate: render,
            scrollTrigger: {
              trigger: section,
              start: 'top top',
              end: 'bottom bottom',
              scrub: reducedMotion ? false : 1,
            },
          })
        }, section)
  
        render()
        resize()
        ScrollTrigger.refresh()
        cleanup = () => {
          context.revert()
          resizeObserver.disconnect()
          edgeGeometry.dispose()
          stepGeometry.dispose()
          axisGeometry.dispose()
          lineMaterial.dispose()
          labelResources.forEach(({ texture, material }) => { texture.dispose(); material.dispose() })
          renderer.dispose()
        }
      }).catch(() => {})
    }
    const sceneObserver = 'IntersectionObserver' in window
      ? new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting) { sceneObserver?.disconnect(); loadScene() }
      }, { rootMargin: '200px' })
      : null
    sceneObserver ? sceneObserver.observe(section) : loadScene()
    return () => {
      cancelled = true
      sceneObserver?.disconnect()
      contentTrigger.kill()
      cleanup()
    }
  }, [])

  return (
    <section ref={sectionRef} id="expertise" className="expertise expertise-story" aria-labelledby="expertise-title">
      <div className="expertise-story__sticky">
        <canvas ref={canvasRef} id="focus-spiral-canvas" className="expertise-story__canvas" aria-hidden="true" />
        <header className="section-heading expertise-story__heading">
          <p className="eyebrow">04 / Areas of focus</p>
          <h2 id="expertise-title">Words are the work.<br /><em>Ideas are the engine.</em></h2>
        </header>
        <p className="expertise-story__aside">A connected practice across creativity, communication and strategy.</p>
        <div className="expertise-story__content" aria-live="polite" aria-atomic="true">
          <span className="expertise-story__number">{active.number} <i>/ 06</i></span>
          <h3>{active.title}</h3>
          <p>{active.text}</p>
        </div>
        <span className="expertise__index">04 / 07</span>
      </div>
      <ol className="visually-hidden">
        {expertise.map((item) => <li key={item.number}>{item.number} / {item.title}: {item.text}</li>)}
      </ol>
    </section>
  )
}
