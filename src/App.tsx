import { useEffect, useState } from 'react'
import { SiteNavigation } from './components/navigation/SiteNavigation'
import { SectionIndex } from './components/navigation/SectionIndex'
import { sections } from './data/portfolio'
import { OpeningSection } from './sections/Opening/OpeningSection'
import { HeroSection } from './sections/Hero/HeroSection'
import { AboutSection } from './sections/About/AboutSection'
import { ExpertiseSection } from './sections/Expertise/ExpertiseSection'
import { WorkSection } from './sections/Work/WorkSection'
import { ExperienceSection } from './sections/Experience/ExperienceSection'
import { ContactSection } from './sections/Contact/ContactSection'

export default function App() {
  const [entered, setEntered] = useState(false)
  const [activeSection, setActiveSection] = useState('hero')
  const [navVisible, setNavVisible] = useState(true)

  useEffect(() => {
    const nodes = sections.map(({ id }) => document.getElementById(id)).filter((node): node is HTMLElement => !!node)
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
      if (visible) setActiveSection(visible.target.id)
    }, { rootMargin: '-35% 0px -45% 0px', threshold: [0, 0.2, 0.5, 0.8] })
    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [entered])

  useEffect(() => {
    let previousY = window.scrollY
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const currentY = window.scrollY
        setNavVisible(currentY < 80 || currentY < previousY || Math.abs(currentY - previousY) < 4)
        previousY = currentY
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = entered ? previousOverflow : 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [entered])

  return (
    <>
      {!entered && <OpeningSection onEnter={() => setEntered(true)} />}
      <div inert={!entered} aria-hidden={!entered}>
        <a className="skip-link" href="#hero">Skip to content</a>
        <SiteNavigation activeSection={activeSection} visible={navVisible} />
        <SectionIndex activeSection={activeSection} />
        <main>
          <HeroSection />
          <AboutSection />
          <ExpertiseSection />
          <WorkSection />
          <ExperienceSection />
          <ContactSection />
        </main>
        <footer className="site-footer">
          <span>© {new Date().getFullYear()} Kavya Vishwakarma</span>
          <a href="#hero">Back to the beginning ↑</a>
        </footer>
      </div>
    </>
  )
}
