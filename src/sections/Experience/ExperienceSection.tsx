import { useLayoutEffect, useRef } from 'react'
import { experience } from '../../data/portfolio'
import { gsap } from '../../animations/gsap'

export function ExperienceSection() {
  const sectionRef = useRef<HTMLElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const section = sectionRef.current
    const track = trackRef.current
    if (!section || !track || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const media = gsap.matchMedia()
    media.add('(min-width: 800px)', () => {
      const distance = () => Math.max(0, track.scrollWidth - window.innerWidth + 96)
      const tween = gsap.to(track, {
        x: () => -distance(),
        ease: 'none',
        scrollTrigger: { trigger: section, start: 'top top', end: () => `+=${distance()}`, pin: true, scrub: 1, invalidateOnRefresh: true },
      })
      return () => tween.scrollTrigger?.kill()
    })
    return () => media.revert()
  }, [])

  return (
    <section ref={sectionRef} id="experience" className="experience" aria-labelledby="experience-title">
      <div className="experience__header">
        <p className="eyebrow">06 / Experience</p>
        <h2 id="experience-title">A practice in<br /><em>progress.</em></h2>
        <span className="experience__hint">A few chapters so far <span aria-hidden="true">→</span></span>
        <img className="experience__portrait" src="/assets/images/Kavya-3.webp" alt="Kavya Vishwakarma seated beside a window" loading="lazy" />
      </div>
      <div className="experience__rail" aria-label="Career timeline">
        <div className="experience__track" ref={trackRef}>
          {experience.map((item, index) => (
            <article className="experience-card" key={item.organization}>
              <span className="experience-card__number">0{index + 1}</span>
              <span className="experience-card__period">{item.period}</span>
              <span className="experience-card__node" aria-hidden="true" />
              <h3>{item.organization}</h3>
              <p className="experience-card__role">{item.role}</p>
              <p className="experience-card__detail">{item.detail}</p>
            </article>
          ))}
        </div>
      </div>
      <span className="experience__index">06 / 07</span>
    </section>
  )
}
