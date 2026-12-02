import { useEffect, useState, type FormEvent } from 'react'
import { adminApi, type AdminFile, type AdminStatus, type ApprovalStatus } from '../services/admin'
import { workCategories } from '../data/work-categories'
import './admin.css'

type FormData = Pick<AdminFile, 'title' | 'category' | 'description' | 'objective' | 'role' | 'contribution' | 'process' | 'coverFileId' | 'displayOrder'> & { deliverablesText: string }
const filters: (ApprovalStatus | 'all')[] = ['pending', 'published', 'rejected', 'unpublished', 'all']
const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const raster = /^image\/(jpeg|png|webp|gif|avif)$/

const formFrom = (file: AdminFile): FormData => ({
  title: file.title, category: file.category, description: file.description, objective: file.objective,
  role: file.role, contribution: file.contribution, process: file.process,
  coverFileId: file.coverFileId, displayOrder: file.displayOrder,
  deliverablesText: file.deliverables.join('\n'),
})

const bytes = (value: number | null) => value == null ? 'Unknown size' : value < 1024 * 1024 ? `${(value / 1024).toFixed(0)} KB` : `${(value / 1024 / 1024).toFixed(1)} MB`

export default function AdminApp() {
  const [checked, setChecked] = useState(false)
  const [csrf, setCsrf] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [statusFilter, setStatusFilter] = useState<ApprovalStatus | 'all'>('pending')
  const [offset, setOffset] = useState(0)
  const [files, setFiles] = useState<AdminFile[]>([])
  const [total, setTotal] = useState(0)
  const [coverOptions, setCoverOptions] = useState<{ id: string; name: string; folderPath: string }[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [selected, setSelected] = useState<AdminFile | null>(null)
  const [form, setForm] = useState<FormData | null>(null)
  const [status, setStatus] = useState<AdminStatus | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    adminApi.session().then((session) => setCsrf(session.csrfToken)).catch(() => {}).finally(() => setChecked(true))
  }, [])

  useEffect(() => {
    if (!csrf) return
    let active = true
    Promise.all([
      adminApi.status(csrf),
      adminApi.files(csrf, statusFilter, offset),
      adminApi.coverOptions(csrf),
    ]).then(([nextStatus, page, covers]) => {
      if (!active) return
      setStatus(nextStatus)
      setFiles(page.files)
      setTotal(page.total)
      setCoverOptions(covers.files)
      if (!page.files.some((file) => file.id === selectedId)) {
        setSelectedId(page.files[0]?.id || '')
        setSelected(page.files[0] || null)
        setForm(page.files[0] ? formFrom(page.files[0]) : null)
      }
    }).catch((cause: Error) => { if (active) setError(cause.message) })
    return () => { active = false }
  }, [csrf, statusFilter, offset])

  useEffect(() => {
    if (!csrf || !selectedId) { setSelected(null); setForm(null); return }
    let active = true
    adminApi.file(csrf, selectedId).then((file) => {
      if (!active) return
      setSelected(file)
      setForm(formFrom(file))
    }).catch((cause: Error) => { if (active) setError(cause.message) })
    return () => { active = false }
  }, [csrf, selectedId])

  const login = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setLoginError('')
    try {
      const session = await adminApi.login(username, password)
      setCsrf(session.csrfToken); setPassword('')
    } catch (cause) { setLoginError((cause as Error).message) }
    finally { setBusy(false) }
  }

  const refresh = async (fileId = selectedId) => {
    if (!csrf) return
    const [nextStatus, page] = await Promise.all([adminApi.status(csrf), adminApi.files(csrf, statusFilter, offset)])
    setStatus(nextStatus); setFiles(page.files); setTotal(page.total)
    if (fileId) {
      const detail = await adminApi.file(csrf, fileId)
      setSelected(detail); setForm(formFrom(detail))
    }
  }

  const save = async () => {
    if (!csrf || !selected || !form) return
    setBusy(true); setError(''); setMessage('')
    try {
      const updated = await adminApi.save(csrf, selected, {
        ...form,
        deliverables: form.deliverablesText.split('\n').map((item) => item.trim()).filter(Boolean),
      })
      setSelected(updated); setForm(formFrom(updated)); setMessage('Changes saved.')
      await refresh(updated.id)
    } catch (cause) { setError((cause as Error).message) }
    finally { setBusy(false) }
  }

  const act = async (action: 'approve' | 'reject' | 'unpublish' | 'resubmit') => {
    if (!csrf || !selected || !form) return
    setBusy(true); setError(''); setMessage('')
    try {
      const saved = await adminApi.save(csrf, selected, {
        ...form,
        deliverables: form.deliverablesText.split('\n').map((item) => item.trim()).filter(Boolean),
      })
      const updated = await adminApi.action(csrf, saved, action)
      const actionLabel = { approve: 'published', reject: 'rejected', unpublish: 'unpublished', resubmit: 'submitted for review' }[action]
      setSelected(updated); setForm(formFrom(updated)); setMessage(`File ${actionLabel}.`)
      await refresh(updated.id)
    } catch (cause) { setError((cause as Error).message) }
    finally { setBusy(false) }
  }

  const sync = async () => {
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await adminApi.sync(csrf)
      setMessage(`Sync complete: ${result.count} files inventoried.`)
      await refresh()
    } catch (cause) { setError((cause as Error).message); await refresh().catch(() => {}) }
    finally { setBusy(false) }
  }

  const logout = async () => {
    try { await adminApi.logout(csrf) } catch { /* The local dashboard is cleared even if the session expired. */ }
    setCsrf(''); setFiles([]); setSelected(null); setForm(null); setStatus(null)
  }

  if (!checked) return <main className="admin-page"><p>Loading admin session…</p></main>
  if (!csrf) return (
    <main className="admin-page admin-login">
      <form className="admin-login__card" onSubmit={login}>
        <p className="admin-kicker">KAVYA VISHWAKARMA · PRIVATE</p>
        <h1>Drive publishing</h1>
        <label>Username<input autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></label>
        <label>Password<input autoComplete="current-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        {loginError && <p className="admin-error" role="alert">{loginError}</p>}
        <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  )

  const previewMime = selected?.shortcutTargetMimeType || selected?.mimeType || ''
  const previewUrl = selected?.previewUrl || ''
  const totalPages = Math.ceil(total / 100)

  return (
    <main className="admin-page">
      <header className="admin-header">
        <div><p className="admin-kicker">KAVYA VISHWAKARMA · PRIVATE</p><h1>Drive publishing</h1></div>
        <div className="admin-header__actions"><button onClick={sync} disabled={busy}>Sync Drive</button><button className="admin-button--quiet" onClick={logout}>Log out</button></div>
      </header>
      <section className="admin-sync" aria-label="Synchronization status">
        <strong>{status?.sync.configured ? 'Drive connected' : 'Drive not configured'}</strong>
        <span>{status?.sync.syncedAt ? `Last sync ${new Date(status.sync.syncedAt).toLocaleString()}` : 'No successful sync yet'}</span>
        {status?.sync.error && <span className="admin-error">{status.sync.error}</span>}
        <span>{Object.entries(status?.counts || {}).map(([key, count]) => `${key}: ${count}`).join(' · ') || 'No files inventoried'}</span>
      </section>
      {(message || error) && <p className={error ? 'admin-error admin-notice' : 'admin-notice'} role="status">{error || message}</p>}
      <nav className="admin-filters" aria-label="Publishing status filter">
        {filters.map((filter) => <button key={filter} className={statusFilter === filter ? 'is-active' : ''} onClick={() => { setStatusFilter(filter); setOffset(0) }}>{filter}</button>)}
      </nav>
      <div className="admin-layout">
        <aside className="admin-file-list" aria-label="Drive files">
          <div className="admin-file-list__items">
            {files.map((file) => <button key={file.id} className={selectedId === file.id ? 'is-active' : ''} onClick={() => setSelectedId(file.id)}>
              <span className="admin-status">{file.status}</span><strong>{file.name}</strong><small>{file.folderPath || 'KAVYA root'} · {bytes(file.size)}</small>
            </button>)}
            {!files.length && <p>No files in this view.</p>}
          </div>
          <div className="admin-pagination"><button disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 100))}>Previous</button><span>{total ? `${Math.floor(offset / 100) + 1} / ${totalPages}` : '0 files'}</span><button disabled={offset + 100 >= total} onClick={() => setOffset(offset + 100)}>Next</button></div>
        </aside>
        {selected && form ? <section className="admin-detail" aria-labelledby="admin-file-title">
          <div className="admin-detail__meta"><div><p className="admin-kicker">{selected.status} · {selected.mimeType}</p><h2 id="admin-file-title">{selected.name}</h2><p>{selected.folderPath || 'KAVYA root'} · {bytes(selected.size)} · Modified {selected.modifiedTime ? new Date(selected.modifiedTime).toLocaleString() : 'unknown'}</p></div></div>
          {selected.reviewReason && <p className="admin-review-reason"><strong>Review needed:</strong> {selected.reviewReason}</p>}
          <div className="admin-preview">
            {raster.test(previewMime) ? <img src={previewUrl} alt={`Private preview of ${selected.name}`} /> : previewMime.startsWith('video/') ? <video src={previewUrl} controls preload="metadata" /> : previewMime === 'application/pdf' || previewMime === 'application/vnd.google-apps.document' || previewMime === 'application/json' || previewMime.startsWith('text/') ? <iframe src={previewUrl} title={`Private preview of ${selected.name}`} /> : previewMime === docx ? <a href={`${previewUrl}?download=1`}>Download DOCX preview</a> : <p>Preview is unavailable for this file type.</p>}
          </div>
          <form className="admin-metadata" onSubmit={(event) => { event.preventDefault(); void save() }}>
            <label>Display title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} maxLength={160} /></label>
            <label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}><option value="">Choose a category</option>{workCategories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
            <label>Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={4000} rows={3} /></label>
            <label>Objective<textarea value={form.objective} onChange={(event) => setForm({ ...form, objective: event.target.value })} maxLength={2000} rows={2} /></label>
            <label>Role<input value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} maxLength={1000} /></label>
            <label>Contribution<textarea value={form.contribution} onChange={(event) => setForm({ ...form, contribution: event.target.value })} maxLength={2000} rows={2} /></label>
            <label>Process<textarea value={form.process} onChange={(event) => setForm({ ...form, process: event.target.value })} maxLength={3000} rows={3} /></label>
            <label>Deliverables <span>(one per line)</span><textarea value={form.deliverablesText} onChange={(event) => setForm({ ...form, deliverablesText: event.target.value })} rows={3} /></label>
            <label>Cover image<select value={form.coverFileId || ''} onChange={(event) => setForm({ ...form, coverFileId: event.target.value || null })}>
              <option value="">Automatic for image files / none</option>
              {raster.test(selected.mimeType) && <option value={selected.id}>Use this image · {selected.name}</option>}
              {coverOptions.map((cover) => <option key={cover.id} value={cover.id}>{cover.folderPath ? `${cover.folderPath}/` : ''}{cover.name}</option>)}
            </select></label>
            <label>Display order<input type="number" min="0" max="10000" step="1" value={form.displayOrder} onChange={(event) => setForm({ ...form, displayOrder: Number(event.target.value) })} /></label>
            <div className="admin-actions">
              <button type="submit" disabled={busy}>Save details</button>
              {selected.status === 'pending' && <><button type="button" onClick={() => void act('approve')} disabled={busy}>Approve & publish</button><button type="button" className="admin-button--danger" onClick={() => void act('reject')} disabled={busy}>Reject</button></>}
              {selected.status === 'published' && <button type="button" className="admin-button--danger" onClick={() => void act('unpublish')} disabled={busy}>Unpublish</button>}
              {['rejected', 'unpublished'].includes(selected.status) && <button type="button" onClick={() => void act('resubmit')} disabled={busy}>Resubmit for review</button>}
            </div>
          </form>
          <details className="admin-events"><summary>Approval and sync history ({selected.events.length})</summary>
            {selected.events.map((event, index) => <div key={`${event.createdAt}-${index}`}><strong>{event.action.replaceAll('_', ' ')}</strong><span>{new Date(event.createdAt).toLocaleString()} · {event.admin || 'system'}</span>{event.reason && <p>{event.reason}</p>}</div>)}
          </details>
        </section> : <section className="admin-empty">Select a Drive file to inspect it.</section>}
      </div>
    </main>
  )
}
