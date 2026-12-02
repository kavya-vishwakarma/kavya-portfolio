import { sections } from '../../data/portfolio'

export function SiteNavigation({ activeSection, visible }: { activeSection: string; visible: boolean }) {
  return (
    <header className={`topbar${visible ? '' : ' topbar--hidden'}`} inert={!visible} aria-hidden={!visible}>
      <a className="wordmark" href="#hero" aria-label="Kavya Vishwakarma, beginning">KV<span>®</span></a>
      <nav className="topbar__links" aria-label="Main navigation">
        {sections.slice(0, 5).map(({ id, label }) => (
          <a key={id} href={`#${id}`} aria-current={activeSection === id ? 'location' : undefined}>{label}</a>
        ))}
      </nav>
      <a className="topbar__contact" href="#contact">Let’s talk <span aria-hidden="true">↗</span></a>
    </header>
  )
}
