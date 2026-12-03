'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useCoach } from '@/lib/coach-context'
import { fmtDate, todayStr } from '@/lib/helpers'
import { apiFetch } from '@/lib/api'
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
      const r = await apiFetch('/api/videos')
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
      await apiFetch('/api/videos', {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ videoId, ...patch }),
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
        videoId, ext, contentType: uploadFile.type || 'video/mp4',
      })
      await uploadToStorage(uploadUrl, uploadFile)

      const title = uploadTitle || uploadFile.name.replace(/\.[^.]+$/, '')
      const r3 = await apiFetch('/api/videos', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
    const q = new URLSearchParams({ videoId: v.id, storagePath: v.storage_path })
    apiFetch('/api/videos?' + q, { method: 'DELETE' }).catch(e => console.warn('[delVideo]', e))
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
      const url = await fetchSignedVideoUrl({ storagePath: v.storage_path })
      setSignedUrl(url)
    } catch (e) {
      setPlayError((e as Error).message)
    } finally {
      setLoadingUrl(false)
    }
  }

  function closePlay() {
    setPlayVid(null); setSignedUrl(null); setPlayError(null); setCurTime(0)
    setAnnFormTime(null); setEditAnn(null)
  }

  const { subtitlesCoach, subtitlesNageur } = useMemo(() => {
    const anns   = playVid?.annotations ?? []
    const active = anns.filter(a => curTime >= a.t && curTime < a.t + (a.d ?? 3))
    return {
      subtitlesCoach:  active.filter(a => !a.author || a.author.role === 'coach').slice(-2),
      subtitlesNageur: active.filter(a => a.author?.role === 'nageur').slice(-2),
    }
  }, [playVid, curTime])

  // ── Annotation capture ────────────────────────────────────────────────────

  const [annFormTime,      setAnnFormTime]     = useState<number | null>(null)
  const [annFormText,      setAnnFormText]     = useState('')
  const [annFormDur,       setAnnFormDur]      = useState('3')
  const [annFormCustomDur, setAnnFormCustomDur] = useState('')
  const [editAnn,          setEditAnn]         = useState<{ annId: string; text: string; dur: string; customDur: string } | null>(null)
  const [confirmAnn,       setConfirmAnn]      = useState<{ vid: VidItem; annId: string } | null>(null)

  function annDurFromValue(d?: number): string {
    if (d === undefined) return '3'
    return [5, 10, 15, 20, 30, 45, 60].includes(d) ? String(d) : 'custom'
  }

  function canCoachModify(a: VideoAnnotation): boolean {
    if (!a.author) return true
    return a.author.role === 'coach' && a.author.id === coach!.id
  }

  function startAnnotate() {
    if (!videoRef.current) return
    videoRef.current.pause()
    setAnnFormTime(videoRef.current.currentTime)
    setAnnFormText(''); setAnnFormDur('3'); setAnnFormCustomDur('')
  }

  function cancelAnnotate() {
    setAnnFormTime(null)
    videoRef.current?.play()
  }

  function submitAnnotate() {
    if (annFormTime === null || !annFormText.trim() || !playVid || !activeId) return
    const rawDur = annFormDur === 'custom' ? parseFloat(annFormCustomDur) : parseFloat(annFormDur)
    const d = !isNaN(rawDur) && rawDur !== 3 ? rawDur : undefined
    const ann: VideoAnnotation = {
      id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36),
      t: annFormTime, text: annFormText.trim(),
      ...(d !== undefined ? { d } : {}),
      author: { role: 'coach', id: coach!.id, prenom: coach!.name || 'Coach' },
    }
    const updated = [...playVid.annotations, ann].sort((a, b) => a.t - b.t)
    updateVid(activeId, playVid.id, { annotations: updated })
    patchVideo(playVid.id, { annotations: updated })
    setPlayVid(prev => prev ? { ...prev, annotations: updated } : prev)
    setAnnFormTime(null); setAnnFormText('')
    videoRef.current?.play()
  }

  function submitEditAnn() {
    if (!editAnn || !playVid || !activeId) return
    const rawDur = editAnn.dur === 'custom' ? parseFloat(editAnn.customDur) : parseFloat(editAnn.dur)
    const d = !isNaN(rawDur) && rawDur !== 3 ? rawDur : undefined
    const updated = playVid.annotations.map(a =>
      a.id === editAnn.annId ? { ...a, text: editAnn.text, d } : a
    )
    updateVid(activeId, playVid.id, { annotations: updated })
    patchVideo(playVid.id, { annotations: updated })
    setPlayVid(prev => prev ? { ...prev, annotations: updated } : prev)
    setEditAnn(null)
  }

  function doDelAnnotation() {
    if (!confirmAnn || !activeId) return
    const { vid, annId } = confirmAnn; setConfirmAnn(null)
    const updated = vid.annotations.filter(a => a.id !== annId)
    updateVid(activeId, vid.id, { annotations: updated })
    patchVideo(vid.id, { annotations: updated })
    if (playVid?.id === vid.id) setPlayVid(prev => prev ? { ...prev, annotations: updated } : prev)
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
            {v.annotations.length === 0 && (
              <div className={styles.empty}>Aucune — ouvre la vidéo pour annoter.</div>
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
                {a.author && (
                  <span className={`${styles.annAuthorBadge} ${a.author.role === 'nageur' ? styles.annBadgeNageur : styles.annBadgeCoach}`}>
                    {a.author.prenom.split(' ')[0] || a.author.prenom}
                  </span>
                )}
                <span className={styles.annText}>{a.text}</span>
                {!isVisitor && canCoachModify(a) && (
                  <button className={styles.delBtn} onClick={() => setConfirmAnn({ vid: v, annId: a.id })}>×</button>
                )}
              </div>
            ))}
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
                {subtitlesCoach.length > 0 && (
                  <div className={styles.subtitleTop}>
                    {subtitlesCoach.map(a => <div key={a.id} className={styles.subtitleCoach}>{a.text}</div>)}
                  </div>
                )}
                {subtitlesNageur.length > 0 && (
                  <div className={styles.subtitleBottom}>
                    {subtitlesNageur.map(a => <div key={a.id} className={styles.subtitleNageur}>{a.text}</div>)}
                  </div>
                )}
              </div>
            )}
            {/* + Annoter button */}
            {signedUrl && !isVisitor && annFormTime === null && (
              <button className={styles.annBtnAnnotate} onClick={startAnnotate}>+ Annoter</button>
            )}

            {/* Capture form */}
            {annFormTime !== null && (
              <div className={styles.annFormCapture}>
                <div className={styles.annCapTime}>à {fmtSecs(annFormTime)}</div>
                <div className={styles.annFormRow}>
                  <input
                    type="text" className={styles.annFormText}
                    placeholder="Ton commentaire…" value={annFormText} autoFocus
                    onChange={e => setAnnFormText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') submitAnnotate(); if (e.key === 'Escape') cancelAnnotate() }}
                  />
                  <select className={styles.annDurSelect} value={annFormDur} onChange={e => setAnnFormDur(e.target.value)}>
                    <option value="3">Ponctuel</option>
                    <option value="5">5 s</option>
                    <option value="10">10 s</option>
                    <option value="15">15 s</option>
                    <option value="20">20 s</option>
                    <option value="30">30 s</option>
                    <option value="45">45 s</option>
                    <option value="60">1 min</option>
                    <option value="custom">Personnalisé</option>
                  </select>
                  {annFormDur === 'custom' && (
                    <input
                      type="number" className={styles.annCustomDur}
                      placeholder="sec" value={annFormCustomDur} min={1}
                      onChange={e => setAnnFormCustomDur(e.target.value)}
                    />
                  )}
                  <button className={styles.btnPrimary} onClick={submitAnnotate} disabled={!annFormText.trim()}>OK</button>
                  <button className={styles.btnOutline} onClick={cancelAnnotate}>Annuler</button>
                </div>
              </div>
            )}

            {/* Annotation list */}
            {playVid.annotations.length > 0 && (
              <div className={styles.modalAnns}>
                {playVid.annotations.map(a => (
                  <div key={a.id} className={styles.annRow}>
                    <button
                      className={styles.annTs}
                      onClick={() => { if (videoRef.current) { videoRef.current.currentTime = a.t; videoRef.current.play() } }}
                    >
                      {fmtSecs(a.t)}
                    </button>
                    {editAnn?.annId === a.id ? (
                      <div className={styles.annEditRow}>
                        <input
                          type="text" className={styles.annFormText}
                          value={editAnn.text} autoFocus
                          onChange={e => setEditAnn(prev => prev ? { ...prev, text: e.target.value } : prev)}
                          onKeyDown={e => { if (e.key === 'Enter') submitEditAnn(); if (e.key === 'Escape') setEditAnn(null) }}
                        />
                        <select
                          className={styles.annDurSelect} value={editAnn.dur}
                          onChange={e => setEditAnn(prev => prev ? { ...prev, dur: e.target.value } : prev)}
                        >
                          <option value="3">Ponctuel</option>
                          <option value="5">5 s</option>
                          <option value="10">10 s</option>
                          <option value="15">15 s</option>
                          <option value="20">20 s</option>
                          <option value="30">30 s</option>
                          <option value="45">45 s</option>
                          <option value="60">1 min</option>
                          <option value="custom">Personnalisé</option>
                        </select>
                        {editAnn.dur === 'custom' && (
                          <input
                            type="number" className={styles.annCustomDur}
                            placeholder="sec" value={editAnn.customDur} min={1}
                            onChange={e => setEditAnn(prev => prev ? { ...prev, customDur: e.target.value } : prev)}
                          />
                        )}
                        <button className={styles.annEditBtn} onClick={submitEditAnn}>✓</button>
                        <button className={styles.annEditBtn} onClick={() => setEditAnn(null)}>✕</button>
                      </div>
                    ) : (
                      <>
                        {a.author && (
                          <span className={styles.annAuthorBadge} style={
                            a.author.role === 'nageur'
                              ? { background: 'rgba(249,115,22,.14)', color: '#f97316' }
                              : { background: 'color-mix(in srgb, var(--c1) 14%, transparent)', color: 'var(--c1)' }
                          }>{a.author.prenom}</span>
                        )}
                        <span className={styles.annText}>{a.text}</span>
                        {!isVisitor && canCoachModify(a) && (
                          <>
                            <button
                              className={styles.annEditBtn}
                              onClick={() => setEditAnn({
                                annId: a.id, text: a.text,
                                dur: annDurFromValue(a.d),
                                customDur: a.d !== undefined && ![3, 5, 10, 15, 20, 30, 45, 60].includes(a.d) ? String(a.d) : '',
                              })}
                            >✎</button>
                            <button className={styles.delBtn} onClick={() => setConfirmAnn({ vid: playVid!, annId: a.id })}>×</button>
                          </>
                        )}
                      </>
                    )}
                  </div>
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

      {/* ── Confirm delete annotation ── */}
      {confirmAnn && (
        <div className={styles.confirmOverlay} onClick={() => setConfirmAnn(null)}>
          <div className={styles.confirmBox} onClick={e => e.stopPropagation()}>
            <div className={styles.confirmTitle}>Supprimer cette annotation ?</div>
            <div className={styles.confirmMsg}>
              {fmtSecs(confirmAnn.vid.annotations.find(a => a.id === confirmAnn.annId)?.t ?? 0)} — {confirmAnn.vid.annotations.find(a => a.id === confirmAnn.annId)?.text}
            </div>
            <div className={styles.confirmBtns}>
              <button className={styles.confirmCancel} onClick={() => setConfirmAnn(null)}>Annuler</button>
              <button className={styles.confirmDelete} onClick={doDelAnnotation}>Supprimer</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Confirm delete video ── */}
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
