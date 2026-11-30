'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCoach } from '@/lib/coach-context'
import { sb } from '@/lib/supabase'
import { fmtDate, todayStr } from '@/lib/helpers'
import { fetchSignedVideoUrl, getSignedUploadUrl, uploadToStorage } from '@/lib/videoUtils'
import type { VideoAnnotation } from '@/lib/types'
import styles from './video.module.css'

// ── Types ────────────────────────────────────────────────────────────────────

interface VidItem {
  id:           string
  title:        string
  date:         string
  mime:         string
  notes:        string
  storage_path: string
  annotations:  VideoAnnotation[]
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtSecs(s: number): string {
  const m = Math.floor(s / 60)
  return m + ':' + String(Math.floor(s % 60)).padStart(2, '0')
}

// ── Sub-component: annotation add form ───────────────────────────────────────

function AnnotationForm({ onAdd }: { onAdd: (t: number, text: string) => void }) {
  const [t,    setT]    = useState('')
  const [text, setText] = useState('')

  function submit() {
    const secs = parseFloat(t)
    if (!text.trim() || isNaN(secs) || secs < 0) return
    onAdd(secs, text.trim())
    setT(''); setText('')
  }

  return (
    <div className={styles.annAdd}>
      <input
        type="number" className={styles.annTimeInput}
        placeholder="sec" value={t} min={0} step={1}
        onChange={e => setT(e.target.value)}
      />
      <input
        type="text" className={styles.annTextInput}
        placeholder="Texte de l'annotation…" value={text}
        onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') submit() }}
      />
      <button className={styles.btnOutline} onClick={submit}>+</button>
    </div>
  )
}

// ── SVG icons ────────────────────────────────────────────────────────────────

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none"
      stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function CoachVideo() {
  const { club, coach, nageursFiltres, showToast } = useCoach()
  const isVisitor = coach?.role === 'visitor'

  // ── Video data (map nageur_id → sorted videos) ────────────────────────────

  const [loading,  setLoading]  = useState(true)
  const [vidMap,   setVidMap]   = useState<Record<string, VidItem[]>>({})
  const [activeId, setActiveId] = useState<string | null>(null)

  const loadVideos = useCallback(async () => {
    if (!club?.id || !coach?.id) return
    setLoading(true)
    try {
      const q = new URLSearchParams({ clubId: club.id, coachId: coach.id })
      const r = await fetch('/api/videos?' + q)
      if (!r.ok) throw new Error('Erreur chargement')
      const data = await r.json() as Array<{ id: string; prenom: string; nom: string; videos: any[] }>
      const m: Record<string, VidItem[]> = {}
      for (const sw of data) {
        m[sw.id] = sw.videos.map(v => ({
          id:           v.id,
          title:        v.title || v.name || '',
          date:         v.date  || '',
          mime:         v.mime  || '',
          notes:        v.notes || '',
          storage_path: v.storage_path || '',
          annotations:  (v.annotations || []) as VideoAnnotation[],
        }))
      }
      setVidMap(m)
    } catch {
      showToast('Erreur chargement vidéos')
    } finally {
      setLoading(false)
    }
  }, [club?.id, coach?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadVideos() }, [loadVideos])

  useEffect(() => {
    if (!activeId && nageursFiltres.length > 0) setActiveId(nageursFiltres[0].id)
  }, [nageursFiltres, activeId])

  const activeNageur = nageursFiltres.find(n => n.id === activeId) ?? null
  const activeVids   = useMemo(
    () => (activeId ? (vidMap[activeId] ?? []).slice().sort((a, b) => b.date.localeCompare(a.date)) : []),
    [vidMap, activeId]
  )

  // ── Optimistic helpers ────────────────────────────────────────────────────

  function updateVid(swId: string, videoId: string, patch: Partial<VidItem>) {
    setVidMap(prev => ({
      ...prev,
      [swId]: (prev[swId] ?? []).map(v => v.id === videoId ? { ...v, ...patch } : v),
    }))
  }

  async function patchVideo(videoId: string, patch: Partial<{ title: string; notes: string; annotations: VideoAnnotation[] }>) {
    if (!club?.id || !coach?.id) return
    try {
      const { data: { session } } = await sb.auth.getSession()
      if (!session) return
      await fetch('/api/videos', {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body:    JSON.stringify({ clubId: club.id, coachId: coach.id, videoId, ...patch }),
      })
    } catch (e) { console.warn('[patchVideo]', e) }
  }

  // ── Upload ────────────────────────────────────────────────────────────────

  const [uploadOpen,   setUploadOpen]   = useState(false)
  const [uploadFile,   setUploadFile]   = useState<File | null>(null)
  const [uploadTitle,  setUploadTitle]  = useState('')
  const [uploadNotes,  setUploadNotes]  = useState('')
  const [uploadMsg,    setUploadMsg]    = useState('')
  const [uploading,    setUploading]    = useState(false)

  function openUpload() {
    setUploadFile(null); setUploadTitle(''); setUploadNotes(''); setUploadMsg(''); setUploading(false)
    setUploadOpen(true)
  }

  async function submitUpload() {
    if (!uploadFile || !activeId || !activeNageur || !club?.id || !coach?.id) return
    if (uploadFile.size > 150 * 1024 * 1024) { setUploadMsg('Fichier trop lourd (max 150 Mo)'); return }
    setUploading(true); setUploadMsg('')
    try {
      const videoId = crypto.randomUUID
        ? crypto.randomUUID()
        : Date.now().toString(36) + Math.random().toString(36).slice(2)
      const ext = (uploadFile.name.split('.').pop() ?? 'mp4').toLowerCase()

      const { signedUrl: uploadUrl, storagePath } = await getSignedUploadUrl({
        clubId: club.id, coachId: coach.id, videoId, ext, contentType: uploadFile.type || 'video/mp4',
      })
      await uploadToStorage(uploadUrl, uploadFile)

      const title = uploadTitle || uploadFile.name.replace(/\.[^.]+$/, '')
      const r3 = await fetch('/api/videos', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clubId: club.id, coachId: coach.id,
          swimmerId:     activeId,
          swimmerPrenom: activeNageur.prenom,
          swimmerNom:    activeNageur.nom,
          videoId, name: title, title,
          date:          todayStr(),
          type:          'coach',
          mime:          uploadFile.type || 'video/mp4',
          notes:         uploadNotes,
          storagePath,
          annotations:   [],
        }),
      })
      const d3 = await r3.json()
      if (!r3.ok) throw new Error(d3.error || 'Erreur métadonnées')

      const newVid: VidItem = { id: videoId, title, date: todayStr(), mime: uploadFile.type || '', notes: uploadNotes, storage_path: storagePath, annotations: [] }
      setVidMap(prev => ({ ...prev, [activeId]: [newVid, ...(prev[activeId] ?? [])] }))
      setUploadOpen(false)
      showToast('Vidéo ajoutée ✓')
    } catch (e) {
      setUploadMsg((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  const [confirmVid, setConfirmVid] = useState<VidItem | null>(null)

  async function doDelete() {
    if (!confirmVid || !activeId || !club?.id || !coach?.id) return
    const v = confirmVid; setConfirmVid(null)
    setVidMap(prev => ({ ...prev, [activeId]: (prev[activeId] ?? []).filter(x => x.id !== v.id) }))
    const q = new URLSearchParams({ clubId: club.id, coachId: coach.id, videoId: v.id, storagePath: v.storage_path })
    fetch('/api/videos?' + q, { method: 'DELETE' }).catch(e => console.warn('[delVideo]', e))
  }

  // ── Play modal ────────────────────────────────────────────────────────────

  const [playVid,    setPlayVid]    = useState<VidItem | null>(null)
  const [signedUrl,  setSignedUrl]  = useState<string | null>(null)
  const [loadingUrl, setLoadingUrl] = useState(false)
  const [playError,  setPlayError]  = useState<string | null>(null)
  const [curTime,    setCurTime]    = useState(0)
  const videoRef  = useRef<HTMLVideoElement>(null)
  const seekAfter = useRef<number | null>(null)

  async function openPlay(v: VidItem, seekTo?: number) {
    if (!v.storage_path || !club?.id || !coach?.id) { showToast('Vidéo introuvable'); return }
    if (seekTo !== undefined) seekAfter.current = seekTo
    setPlayVid(v); setSignedUrl(null); setPlayError(null); setLoadingUrl(true); setCurTime(0)
    try {
      const url = await fetchSignedVideoUrl({ clubId: club.id, coachId: coach.id, storagePath: v.storage_path })
      setSignedUrl(url)
    } catch (e) {
      setPlayError((e as Error).message)
    } finally {
      setLoadingUrl(false)
    }
  }

  function closePlay() { setPlayVid(null); setSignedUrl(null); setPlayError(null); setCurTime(0) }

  const subtitle = useMemo(() => {
    if (!playVid) return null
    const active = playVid.annotations.filter(a => curTime >= a.t && curTime < a.t + 3)
    return active[active.length - 1] ?? null
  }, [playVid, curTime])

  // ── Annotations ───────────────────────────────────────────────────────────

  function handleAddAnnotation(v: VidItem, t: number, text: string) {
    if (!activeId) return
    const ann: VideoAnnotation = {
      id:   crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36),
      t, text,
    }
    const updated = [...v.annotations, ann].sort((a, b) => a.t - b.t)
    updateVid(activeId, v.id, { annotations: updated })
    patchVideo(v.id, { annotations: updated })
    if (playVid?.id === v.id) setPlayVid(prev => prev ? { ...prev, annotations: updated } : prev)
  }

  function handleDelAnnotation(v: VidItem, annId: string) {
    if (!activeId) return
    const updated = v.annotations.filter(a => a.id !== annId)
    updateVid(activeId, v.id, { annotations: updated })
    patchVideo(v.id, { annotations: updated })
    if (playVid?.id === v.id) setPlayVid(prev => prev ? { ...prev, annotations: updated } : prev)
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (loading) return <div className={styles.empty}>Chargement…</div>

  return (
    <div className={styles.root}>

      {/* ── Nageur selector + upload button ── */}
      <div className={styles.nageurBar}>
        <select
          className={styles.nageurSelect}
          value={activeId ?? ''}
          onChange={e => setActiveId(e.target.value)}
        >
          {nageursFiltres.length === 0 && <option value="">Aucun nageur</option>}
          {nageursFiltres.map(n => (
            <option key={n.id} value={n.id}>{n.prenom} {n.nom}</option>
          ))}
        </select>
        {!isVisitor && activeId && (
          <button className={styles.btnPrimary} onClick={openUpload}>+ Vidéo</button>
        )}
      </div>

      {/* ── Video list ── */}
      {activeVids.length === 0 ? (
        <div className={styles.empty}>Aucune vidéo pour ce nageur.</div>
      ) : activeVids.map(v => (
        <div key={v.id} className={styles.vidCard}>

          {/* Header: thumb + title + date + delete */}
          <div className={styles.vidCardHeader}>
            <div className={styles.vidThumb} onClick={() => openPlay(v)}>
              <PlayIcon />
            </div>
            <div className={styles.vidInfo}>
              <input
                className={styles.vidTitle}
                defaultValue={v.title}
                disabled={isVisitor}
                onBlur={e => {
                  const val = e.currentTarget.value.trim()
                  if (val && val !== v.title) {
                    updateVid(activeId!, v.id, { title: val })
                    patchVideo(v.id, { title: val })
                  }
                }}
              />
              <div className={styles.vidDate}>{fmtDate(v.date)}</div>
            </div>
            {!isVisitor && (
              <button className={styles.delBtn} title="Supprimer" onClick={() => setConfirmVid(v)}>×</button>
            )}
          </div>

          {/* Notes */}
          <textarea
            className={styles.vidNotes}
            defaultValue={v.notes}
            disabled={isVisitor}
            rows={2}
            placeholder="Notes…"
            onBlur={e => {
              const val = e.currentTarget.value
              if (val !== v.notes) {
                updateVid(activeId!, v.id, { notes: val })
                patchVideo(v.id, { notes: val })
              }
            }}
          />

          {/* Annotations */}
          <div className={styles.annSection}>
            <div className={styles.annLabel}>Annotations</div>
            {v.annotations.length === 0 && !isVisitor && (
              <div className={styles.empty}>Aucune — entre le timestamp (sec) et le texte ci-dessous.</div>
            )}
            {v.annotations.map(a => (
              <div key={a.id} className={styles.annRow}>
                <button
                  className={styles.annTs}
                  onClick={() => openPlay(v, a.t)}
                  title={`Lire à ${fmtSecs(a.t)}`}
                >
                  {fmtSecs(a.t)}
                </button>
                <span className={styles.annText}>{a.text}</span>
                {!isVisitor && (
                  <button className={styles.delBtn} onClick={() => handleDelAnnotation(v, a.id)}>×</button>
                )}
              </div>
            ))}
            {!isVisitor && (
              <AnnotationForm onAdd={(t, text) => handleAddAnnotation(v, t, text)} />
            )}
          </div>
        </div>
      ))}

      {/* ── Play modal ── */}
      {playVid && (
        <div className={styles.modalBk} onClick={closePlay}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalTitle}>
              {playVid.title || 'Vidéo'}
              <button className={styles.modalX} onClick={closePlay}>×</button>
            </div>
            {loadingUrl && <div className={styles.empty}>Chargement de la vidéo…</div>}
            {playError  && <div className={styles.err}>{playError}</div>}
            {signedUrl && (
              <div className={styles.playerWrap}>
                <video
                  ref={videoRef}
                  controls playsInline
                  className={styles.player}
                  src={signedUrl}
                  onCanPlay={() => {
                    if (seekAfter.current !== null && videoRef.current) {
                      videoRef.current.currentTime = seekAfter.current
                      seekAfter.current = null
                    }
                  }}
                  onTimeUpdate={() => setCurTime(videoRef.current?.currentTime ?? 0)}
                />
                {subtitle && <div className={styles.subtitle}>{subtitle.text}</div>}
              </div>
            )}
            {playVid.annotations.length > 0 && (
              <div className={styles.modalAnns}>
                {playVid.annotations.map(a => (
                  <button
                    key={a.id}
                    className={styles.annRow}
                    onClick={() => { if (videoRef.current) { videoRef.current.currentTime = a.t; videoRef.current.play() } }}
                  >
                    <span className={styles.annTs}>{fmtSecs(a.t)}</span>
                    <span className={styles.annText}>{a.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Upload modal ── */}
      {uploadOpen && (
        <div className={styles.modalBk} onClick={() => setUploadOpen(false)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalTitle}>
              Ajouter une vidéo — {activeNageur?.prenom} {activeNageur?.nom}
              <button className={styles.modalX} onClick={() => setUploadOpen(false)}>×</button>
            </div>
            <label className={styles.fLabel}>Fichier vidéo (MP4 / MOV — 150 Mo max)</label>
            <input
              type="file" accept="video/mp4,video/quicktime,video/*" className={styles.fInput}
              onChange={e => {
                const f = e.target.files?.[0] ?? null
                setUploadFile(f)
                if (f && !uploadTitle) setUploadTitle(f.name.replace(/\.[^.]+$/, ''))
              }}
            />
            <label className={styles.fLabel}>Titre</label>
            <input
              type="text" className={styles.fInput}
              value={uploadTitle} onChange={e => setUploadTitle(e.target.value)}
            />
            <label className={styles.fLabel}>Notes</label>
            <textarea
              className={`${styles.fInput} ${styles.fTextarea}`}
              rows={2} value={uploadNotes} onChange={e => setUploadNotes(e.target.value)}
            />
            {uploadMsg && <div className={styles.err}>{uploadMsg}</div>}
            <button
              className={`${styles.btnPrimary} ${styles.btnBlock}`}
              style={{ marginTop: 14 }}
              onClick={submitUpload} disabled={uploading || !uploadFile}
            >
              {uploading ? 'ENVOI EN COURS…' : 'ENVOYER'}
            </button>
          </div>
        </div>
      )}

      {/* ── Confirm delete ── */}
      {confirmVid && (
        <div className={styles.confirmOverlay} onClick={() => setConfirmVid(null)}>
          <div className={styles.confirmBox} onClick={e => e.stopPropagation()}>
            <div className={styles.confirmTitle}>Supprimer cette vidéo ?</div>
            <div className={styles.confirmMsg}>{confirmVid.title}</div>
            <div className={styles.confirmBtns}>
              <button className={styles.confirmCancel} onClick={() => setConfirmVid(null)}>Annuler</button>
              <button className={styles.confirmDelete} onClick={doDelete}>Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
