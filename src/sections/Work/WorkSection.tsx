import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import GlyphPortal from '../../components/ui/glyph-portal'
import { fetchPortfolio } from '../../services/portfolio'
import type { Project } from '../../types/portfolio'
import { VideoWorkWheel } from './VideoWorkWheel'
import { WritingManuscript } from './WritingManuscript'
import { ATCShaderBackground } from '../../components/ui/atc-shader'

export function WorkSection() {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const selectedViewRef = useRef<HTMLDivElement>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [selected, setSelected] = useState<Project | null>(null)
  const [playbackError, setPlaybackError] = useState('')
  const [category, setCategory] = useState<'categories' | 'video' | 'writing'>('categories')

  useEffect(() => {
    let cancelled = false
    fetchPortfolio().then((data) => { if (!cancelled) setProjects(data?.projects || []) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const section = document.getElementById('work')
    if (!section) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setCategory('categories')
    })
    observer.observe(section)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (category === 'categories') return
    const frame = requestAnimationFrame(() => selectedViewRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'center',
    }))
    return () => cancelAnimationFrame(frame)
  }, [category])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!selected && dialog?.open) dialog.close()
  }, [selected])

  const openProject = (project: Project) => {
    flushSync(() => {
      setPlaybackError('')
      setSelected(project)
    })
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    const video = dialog.querySelector('video')
    if (video) void video.play().catch(() => setPlaybackError('Playback did not start. Press Play in the video controls.'))
  }

  const selectedVideos = selected?.assets.filter((asset) => asset.type.startsWith('video/')) || []

  return (
    <GlyphPortal
      id="work"
      word="WORK"
      focusChar="O"
      scrollLength={3.2}
      zoom={1.4}
      revealAt={0.96}
      interactive
      enterLabel="Enter the work"
      className="work-portal"
      style={{ '--gp-paper': '#070b14', '--gp-ink': '#eaf0fa', '--gp-field': '#15366f', '--gp-foreground': '#eaf0fa' }}
      background={<div className="work-portal__scene" />}
      front={
        <>
          <div className="work-portal__masthead"><span>KV® / SELECTED WORK</span><span>Kavya Vishwakarma</span></div>
          <p className="work-portal__statement">Ideas deserve<br />to be seen.</p>
          <span className="work-portal__footnote">A closer look at the work ↓</span>
        </>
      }
    >
      <div className="work-portal__content">
        <p className="eyebrow">05 / Selected work</p>
        {category === 'categories' ? (
          <>
          <div className="work-portal__category-screen">
            <div><p className="work-portal__category-lede">Explore selected work</p><h2>Ideas deserve<br /><em>to be seen.</em></h2><p className="work-portal__intro">A collection of concepts, campaigns and creative work developed across different industries and communication platforms.</p></div>
            <nav className="work-portal__categories" aria-label="Work categories">
              <button type="button" onClick={() => setCategory('video')}><span>01</span><strong>Video work</strong><i aria-hidden="true">↘</i></button>
              <button type="button" onClick={() => setCategory('writing')}><span>02</span><strong>Writing</strong><i aria-hidden="true">↘</i></button>
            </nav>
          </div>
          <div className="work-portal__overview">
            <p className="work-portal__category-lede">Selected brand projects</p>
            <p className="work-portal__brands">Equations · Genefire · Moseta · DSS · Sociyo Communication · Inedco Networks · Dipali Sweets · Rudraksh Dham</p>
            <p>Each project reflects a different industry, audience and communication challenge.</p>
            <ul>
              <li><strong>Brand Campaigns &amp; Concepts</strong> — Developing campaign ideas, creative directions, messaging and communication concepts tailored to brand identity and audience interests.</li>
              <li><strong>Social Media &amp; Content</strong> — Creating platform-specific content, social media calendars, captions, carousels, reels and digital communication strategies.</li>
              <li><strong>Scripts &amp; Storytelling</strong> — Writing scripts for promotional videos, brand films, product showcases, social media reels and visual campaigns.</li>
              <li><strong>Public Relations &amp; Communication</strong> — Working on communication strategies, media research, public-facing content, audience engagement and brand communication.</li>
              <li><strong>Creative &amp; Digital Campaigns</strong> — Combining creative thinking with digital marketing, SEO, audience research and performance insights to develop purposeful campaigns.</li>
            </ul>
          </div>
          </>
        ) : category === 'video' ? (
          <div className="work-portal__video-screen" ref={selectedViewRef}>
            <header><button type="button" className="work-portal__back" onClick={() => setCategory('categories')}>← All work</button><p>01 / Video work</p></header>
            <VideoWorkWheel projects={projects} onOpen={openProject} />
          </div>
        ) : (
          <div className="work-portal__writing-screen" ref={selectedViewRef}>
            <ATCShaderBackground />
            <header><button type="button" className="work-portal__back" onClick={() => setCategory('categories')}>← All work</button><p>02 / Writing</p></header>
            <WritingManuscript projects={projects} onOpen={openProject} />
          </div>
        )}
      </div>
      <dialog ref={dialogRef} className="project-dialog" onCancel={() => setSelected(null)} onClick={(event) => { if (event.target === dialogRef.current) setSelected(null) }}>
        {selected && <article className="project-case">
          <button className="project-case__close" onClick={() => setSelected(null)} aria-label="Close case study">×</button>
          <p className="eyebrow">{selected.category}</p>
          <h2>{selected.title}</h2>
          {selected.coverImage && <img className="project-case__cover" src={selected.coverImage} alt="" />}
          <p>{selected.description}</p>
          {selectedVideos.map((asset) => <video className="project-case__video" key={asset.url} src={asset.url} controls playsInline preload="metadata" onError={() => setPlaybackError('This video could not be loaded.')} />)}
          {playbackError && <p className="project-case__playback-error" role="alert">{playbackError}{playbackError.includes('could not be loaded') && selectedVideos[0] && <> <a href={selectedVideos[0].url} target="_blank" rel="noreferrer">Open video ↗</a></>}</p>}
          {selected.objective && <section><h3>Objective</h3><p>{selected.objective}</p></section>}
          {selected.role && <section><h3>Role</h3><p>{selected.role}</p></section>}
          {selected.contribution && <section><h3>Contribution</h3><p>{selected.contribution}</p></section>}
          {selected.process && <section><h3>Process</h3><p>{selected.process}</p></section>}
          {!!selected.deliverables.length && <section><h3>Deliverables</h3><ul>{selected.deliverables.map((item) => <li key={item}>{item}</li>)}</ul></section>}
          {!!selected.assets.filter((asset) => !asset.type.startsWith('video/')).length && <section><h3>Project files</h3><ul>{selected.assets.filter((asset) => !asset.type.startsWith('video/')).map((asset) => <li key={asset.url}><a href={asset.url} target="_blank" rel="noreferrer">{asset.name}</a></li>)}</ul></section>}
        </article>}
      </dialog>
    </GlyphPortal>
  )
}
