import { useEffect, useState } from 'react'
import { ContactWater } from '../../three/contact-effect/ContactWater'
import { contact } from '../../data/portfolio'
import { fetchPortfolio } from '../../services/portfolio'
import type { PortfolioProfile } from '../../types/portfolio'

export function ContactSection() {
  const [profile, setProfile] = useState<PortfolioProfile>(contact)

  useEffect(() => {
    let cancelled = false
    fetchPortfolio().then((data) => {
      if (!cancelled && data?.profile) setProfile((current) => ({ ...current, ...Object.fromEntries(Object.entries(data.profile).filter(([, value]) => value)) }))
    })
    return () => { cancelled = true }
  }, [])

  return (
    <section id="contact" className="contact" aria-labelledby="contact-title">
      <ContactWater />
      <img className="contact__portrait" src="/assets/images/Kavya-5.webp" alt="Kavya Vishwakarma looking to the side" loading="lazy" />
      <div className="contact__content">
        <p className="eyebrow">07 / Contact</p>
        <h2 id="contact-title">Have an idea?<br /><em>Let’s make it happen.</em></h2>
        <p className="contact__intro">Good ideas begin with conversations. Let’s discuss what we can create together.</p>
        <div className="contact__details" aria-label="Contact information">
          <span>Email <b>{profile.email ? <a href={`mailto:${profile.email}`}>{profile.email}</a> : 'Details to be added'}</b></span>
          <span>LinkedIn <b>{profile.linkedin ? <a href={profile.linkedin} target="_blank" rel="noreferrer">Open profile ↗</a> : 'Profile link to be added'}</b></span>
          <span>Instagram <b>{profile.instagram ? <a href={profile.instagram} target="_blank" rel="noreferrer">Explore my creative side ↗</a> : 'Profile link to be added'}</b></span>
          <span>Resume <b>{profile.resume ? <a href={profile.resume} target="_blank" rel="noreferrer">View resume ↗</a> : 'File to be added'}</b></span>
        </div>
        {!profile.linkedin && <p className="contact__note">LinkedIn profile link to be added.</p>}
      </div>
      <span className="contact__index">07 / 07</span>
    </section>
  )
}
