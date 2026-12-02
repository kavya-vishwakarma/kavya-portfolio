import { useEffect, useRef } from 'react'

export function HeroSection() {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const resume = () => {
      if (document.visibilityState === 'visible') void video.play().catch(() => {})
    }
    video.addEventListener('canplay', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      video.removeEventListener('canplay', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [])

  return (
    <section id="hero" className="hero section-dark" aria-labelledby="hero-title">
      <video ref={videoRef} className="hero__background" autoPlay muted loop playsInline preload="metadata" aria-hidden="true" tabIndex={-1}>
        <source src="/assets/videos/hero-background.mp4" type="video/mp4" />
      </video>
      <div className="hero__orbit hero__orbit--one" aria-hidden="true" />
      <div className="hero__orbit hero__orbit--two" aria-hidden="true" />
      <div className="hero__content">
        <p className="eyebrow">Words, with purpose.</p>
        <h1 id="hero-title">Ideas find<br />meaning.<br /><em>Stories make</em><br /><em>impact.</em></h1>
        <div className="hero__signature">
          <p className="hero__name">Kavya Vishwakarma</p>
          <p>Copywriter <span>·</span> Public Relations <span>·</span> Advertising</p>
        </div>
        <p className="hero__summary">I turn ideas into words, stories into communication, and creativity into meaningful experiences.</p>
        <a className="text-link" href="#about">Discover my point of view <span aria-hidden="true">↓</span></a>
      </div>
      <figure className="hero__portrait">
        <img src="/assets/images/Kavya-BG-removed-750x1332.webp" alt="Kavya Vishwakarma, looking thoughtfully to the side" fetchPriority="high" />
        <figcaption><span>Ideas begin with curiosity.</span><span>Portrait · Kavya Vishwakarma</span></figcaption>
      </figure>
      <span className="hero__side-note" aria-hidden="true">COMMUNICATION / CULTURE / CRAFT</span>
      <span className="hero__index">02 / 07</span>
    </section>
  )
}
