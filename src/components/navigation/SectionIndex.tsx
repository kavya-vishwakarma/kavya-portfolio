import { useState } from 'react'
import { sections } from '../../data/portfolio'

export function SectionIndex({ activeSection }: { activeSection: string }) {
  const [expanded, setExpanded] = useState(false)

  return (
    <nav className={`section-index${expanded ? ' is-expanded' : ''}`} aria-label="Section navigation">
      <button className="section-index__toggle" type="button" aria-label={expanded ? 'Close section timeline' : 'Open section timeline'} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
        {sections.map(({ id }) => <span key={id} className={activeSection === id ? 'is-active' : ''} />)}
      </button>
      <div className="section-index__timeline">
        {sections.map(({ id, label }, index) => (
          <a key={id} href={`#${id}`} className={activeSection === id ? 'is-active' : ''} aria-current={activeSection === id ? 'location' : undefined} onClick={() => setExpanded(false)}>
            <span className="section-index__number">{String(index + 1).padStart(2, '0')}</span>
            <span className="section-index__label">{label}</span>
          </a>
        ))}
      </div>
    </nav>
  )
}
