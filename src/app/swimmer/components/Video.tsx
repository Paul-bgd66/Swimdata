'use client'

import { useMemo, useRef, useState } from 'react'
import styles from './video.module.css'
import { apiFetch } from '@/lib/api'
import { fmtDate, todayStr } from '../lib/helpers'
import type { VideoAnnotation, VideoEntry, SwimmerMeta } from '../lib/types'
import { useLang } from '@/lib/lang-context'
import { t } from '@/i18n'

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtSecs(s: number): string {
  const m = Math.floor(s / 60)
  return m + ':' + String(Math.floor(s % 60)).padStart(2, '0')
}

// ── Play icon (▶) ─────────────────────────────────────────────────────────────

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none"
      stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <polygon points="5 3 19 12 5 21 5 3" />
    </svg>
  )
}

// ── Types ────────────────────────────────────────────────────────────────────

interface ConfirmState {
  title:     string
  message:   string
  onConfirm: () => void
}

interface Props {
  videos:         VideoEntry[]
  userId:         string
  meta:           SwimmerMeta
  onVideosChange: (v: VideoEntry[]) => void
  showToast:      (msg: string) => void
}

// ── Component ────────────────────────────────────────────────────────────────

export default function Video({ videos, userId, meta, onVideosChange, showToast }: Props) {
  const { lang } = useLang()
  const coachVideos = videos.filter(v => v.type !== 'swimmer-upload')
  const myVideos    = videos.filter(v => v.type === 'swimmer-upload')

  // ── Play modal ─────────────────────────────────────────────────────────────

  const [playVid,    setPlayVid]    = useState<VideoEntry | null>(null)
  const [signedUrl,  setSignedUrl]  = useState<string | null>(null)
  const [loadingUrl, setLoadingUrl] = useState(false)
  const [playError,  setPlayError]  = useState<string | null>(null)
  const videoRef  = useRef<HTMLVideoElement>(null)
  const seekAfter = useRef<number | null>(null)
  const [curTime,  setCurTime]  = useState(0)

  const { subtitlesCoach, subtitlesNageur } = useMemo(() => {
    const anns   = playVid?.annotations ?? []
    const active = anns.filter(a => curTime >= a.t && curTime < a.t + (a.d ?? 3))
    return {
      subtitlesCoach:  active.filter(a => !a.author || a.author.role === 'coach').slice(-2),
      subtitlesNageur: active.filter(a => a.author?.role === 'nageur').slice(-2),
    }
  }, [playVid, curTime])

  async function openPlay(v: VideoEntry, seekTo?: number) {
    if (!v.storage_path) { showToast(t('video.not.found', lang)); return }
    if (seekTo !== undefined) seekAfter.current = seekTo
    setPlayVid(v); setSignedUrl(null); setPlayError(null); setLoadingUrl(true); setCurTime(0)
    try {
      const q = new URLSearchParams({ storagePath: v.storage_path })
      const r = await apiFetch('/api/videos?' + q.toString())
      const data = await r.json()
      if (!r.ok || !data.signedUrl) throw new Error(data.error || 'URL indisponible')
      setSignedUrl(data.signedUrl)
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

  // ── Upload modal ───────────────────────────────────────────────────────────

  const [uploadOpen,  setUploadOpen]  = useState(false)
  const [uploadFile,  setUploadFile]  = useState<File | null>(null)
  const [uploadName,  setUploadName]  = useState('')
  const [uploadNotes, setUploadNotes] = useState('')
  const [uploadMsg,   setUploadMsg]   = useState('')
  const [uploading,   setUploading]   = useState(false)

  function openUpload() {
    setUploadFile(null); setUploadName(''); setUploadNotes('')
    setUploadMsg(''); setUploading(false); setUploadOpen(true)
  }

  function closeUpload() { setUploadOpen(false) }

  async function submitUpload() {
    if (!uploadFile) { setUploadMsg(t('video.upload.no.file', lang)); return }
    setUploading(true); setUploadMsg('')
    try {
      const videoId = crypto.randomUUID
        ? crypto.randomUUID()
        : String(Date.now()) + Math.random().toString(36).slice(2)
      const ext = (uploadFile.name.split('.').pop() ?? 'mp4').toLowerCase()

      // Step 1 — get signed upload URL
      const q = new URLSearchParams({ videoId, ext, contentType: uploadFile.type || 'video/mp4' })
      const r1   = await apiFetch('/api/videos-upload?' + q.toString())
      const d1   = await r1.json()
      if (!r1.ok || !d1.signedUrl) throw new Error(d1.error || 'Signed URL indisponible')

      // Step 2 — upload file directly to storage
      const r2 = await fetch(d1.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': uploadFile.type || 'video/mp4' },
        body: uploadFile,
      })
      if (!r2.ok) throw new Error(`Échec de l'upload (${r2.status})`)

      // Step 3 — save metadata
      const vidMeta = {
        swimmerId:     userId,
        swimmerPrenom: meta.firstName ?? '',
        swimmerNom:    meta.lastName  ?? '',
        videoId,
        name:          uploadName || uploadFile.name,
        date:          todayStr(),
        type:          'swimmer-upload',
        notes:         uploadNotes,
        storagePath:   d1.storagePath,
        annotations:   [],
      }
      const r3 = await apiFetch('/api/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(vidMeta),
      })
      const d3 = await r3.json()
      if (!r3.ok) throw new Error(d3.error || 'Erreur métadonnées')

      const newVid: VideoEntry = {
        id:           videoId,
        swimmer_id:   userId,
        name:         vidMeta.name,
        date:         vidMeta.date,
        type:         'swimmer-upload',
        notes:        uploadNotes,
        storage_path: d1.storagePath,
      }
      onVideosChange([...videos, newVid])
      closeUpload()
      showToast(t('video.sent', lang))
    } catch (e) {
      setUploadMsg((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  // ── Annotations ───────────────────────────────────────────────────────────

  const [annFormTime,      setAnnFormTime]      = useState<number | null>(null)
  const [annFormText,      setAnnFormText]      = useState('')
  const [annFormDur,       setAnnFormDur]       = useState('3')
  const [annFormCustomDur, setAnnFormCustomDur] = useState('')
  const [editAnn,          setEditAnn]          = useState<{ annId: string; text: string; dur: string; customDur: string } | null>(null)
  const [confirmAnn,       setConfirmAnn]       = useState<{ vidId: string; annId: string } | null>(null)

  function annDurFromValue(d?: number): string {
    return [5, 10, 15, 20, 30, 45, 60].includes(d ?? -1) ? String(d) : d !== undefined && d !== 3 ? 'custom' : '3'
  }

  function isMineAnn(a: VideoAnnotation): boolean {
    return !!a.author && a.author.role === 'nageur' && a.author.id === userId
  }

  function updateVideoAnnotations(vidId: string, anns: VideoAnnotation[]) {
    const updated = videos.map(v => v.id === vidId ? { ...v, annotations: anns } : v)
    onVideosChange(updated)
    setPlayVid(prev => prev?.id === vidId ? { ...prev, annotations: anns } : prev)
  }

  async function patchAnnotations(vidId: string, anns: VideoAnnotation[]) {
    try {
      await apiFetch('/api/videos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: vidId, annotations: anns }),
      })
    } catch (e) { console.warn('[patchAnnotations]', e) }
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
    if (annFormTime === null || !annFormText.trim() || !playVid) return
    const rawDur = annFormDur === 'custom' ? parseFloat(annFormCustomDur) : parseFloat(annFormDur)
    const d = !isNaN(rawDur) && rawDur !== 3 ? rawDur : undefined
    const ann: VideoAnnotation = {
      id: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36),
      t: annFormTime, text: annFormText.trim(),
      ...(d !== undefined ? { d } : {}),
      author: { role: 'nageur', id: userId, prenom: meta.firstName ?? '' },
    }
    const updated = [...(playVid.annotations ?? []), ann].sort((a, b) => a.t - b.t)
    updateVideoAnnotations(playVid.id, updated)
    patchAnnotations(playVid.id, updated)
    setAnnFormTime(null); setAnnFormText('')
    videoRef.current?.play()
  }

  function submitEditAnn() {
    if (!editAnn || !playVid) return
    const rawDur = editAnn.dur === 'custom' ? parseFloat(editAnn.customDur) : parseFloat(editAnn.dur)
    const d = !isNaN(rawDur) && rawDur !== 3 ? rawDur : undefined
    const updated = (playVid.annotations ?? []).map(a =>
      a.id === editAnn.annId ? { ...a, text: editAnn.text, d } : a
    )
    updateVideoAnnotations(playVid.id, updated)
    patchAnnotations(playVid.id, updated)
    setEditAnn(null)
  }

  function doDelAnnotation() {
    if (!confirmAnn) return
    const { vidId, annId } = confirmAnn; setConfirmAnn(null)
    const vid = videos.find(v => v.id === vidId)
    const updated = (vid?.annotations ?? []).filter(a => a.id !== annId)
    updateVideoAnnotations(vidId, updated)
    patchAnnotations(vidId, updated)
  }

  // ── Delete — swimmer-upload uniquement, avec confirm ──────────────────────

  const [confirm, setConfirm] = useState<ConfirmState | null>(null)

  function handleDelete(v: VideoEntry) {
    setConfirm({
      title:   t('video.confirm.del', lang),
      message: v.name || t('video.untitled', lang),
      onConfirm: () => {
        onVideosChange(videos.filter(x => x.id !== v.id))
        setConfirm(null)
        const q = new URLSearchParams({
          videoId:     v.id,
          storagePath: v.storage_path ?? '',
        })
        apiFetch('/api/videos?' + q.toString(), { method: 'DELETE' })
          .catch(e => console.warn('[delVideo]', (e as Error).message))
      },
    })
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      {/* ── Coach videos ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('video.coach.title', lang)}</div>
        {coachVideos.length === 0 ? (
          <div className={styles.empty}>{t('video.coach.empty', lang)}</div>
        ) : (
          coachVideos.map(v => (
            <div key={v.id} className={styles.vidRow} onClick={() => openPlay(v)}>
              <div className={styles.vidThumb}><PlayIcon /></div>
              <div className={styles.vidInfo}>
                <div className={styles.vidName}>{v.name || t('video.untitled', lang)}</div>
                <div className={styles.vidMeta}>
                  {fmtDate(v.date ?? '', lang)}{v.notes ? ' · ' + v.notes : ''}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ── My videos ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('video.my.title', lang)}</div>
        {myVideos.length === 0 ? (
          <div className={styles.empty}>{t('video.my.empty', lang)}</div>
        ) : (
          myVideos.map(v => (
            <div key={v.id} className={styles.vidRow} onClick={() => openPlay(v)}>
              <div className={styles.vidThumb}><PlayIcon /></div>
              <div className={styles.vidInfo}>
                <div className={styles.vidName}>{v.name || t('video.untitled', lang)}</div>
                <div className={styles.vidMeta}>
                  {fmtDate(v.date ?? '', lang)}{v.notes ? ' · ' + v.notes : ''}
                </div>
              </div>
              {/* × uniquement sur les vidéos uploadées par le nageur */}
              <button
                className={styles.delBtn}
                title="Supprimer"
                onClick={e => { e.stopPropagation(); handleDelete(v) }}
              >×</button>
            </div>
          ))
        )}
        <button
          className={`${styles.btn} ${styles.btnOutline} ${styles.btnBlock}`}
          style={{ marginTop: 12 }}
          onClick={openUpload}
        >
          {t('video.upload.cta', lang)}
        </button>
      </div>

      {/* ── Play modal ── */}
      {playVid && (
        <div className={styles.modalBk} onClick={closePlay}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalTitle}>
              {playVid.name || t('video.untitled', lang)}
              <button className={styles.modalX} onClick={closePlay}>×</button>
            </div>
            {loadingUrl && <div className={styles.empty}>{t('video.loading', lang)}</div>}
            {playError && <div className={`${styles.msg} ${styles.err}`}>{playError}</div>}
            {signedUrl && (
              <>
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
                {playVid.notes && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 10 }}>
                    {playVid.notes}
                  </div>
                )}
                {annFormTime === null && (
                  <button className={styles.annBtnAnnotate} onClick={startAnnotate}>{t('video.annotate.btn', lang)}</button>
                )}
                {annFormTime !== null && (
                  <div className={styles.annFormCapture}>
                    <div className={styles.annCapTime}>@ {fmtSecs(annFormTime)}</div>
                    <div className={styles.annFormRow}>
                      <input
                        type="text" className={styles.annFormText}
                        placeholder={t('video.ann.placeholder', lang)} value={annFormText} autoFocus
                        onChange={e => setAnnFormText(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') submitAnnotate(); if (e.key === 'Escape') cancelAnnotate() }}
                      />
                      <select className={styles.annDurSelect} value={annFormDur} onChange={e => setAnnFormDur(e.target.value)}>
                        <option value="3">{t('video.ann.punctual', lang)}</option>
                        <option value="5">5 s</option>
                        <option value="10">10 s</option>
                        <option value="15">15 s</option>
                        <option value="20">20 s</option>
                        <option value="30">30 s</option>
                        <option value="45">45 s</option>
                        <option value="60">1 min</option>
                        <option value="custom">{t('video.ann.custom', lang)}</option>
                      </select>
                      {annFormDur === 'custom' && (
                        <input type="number" className={styles.annCustomDur} placeholder="sec"
                          value={annFormCustomDur} min={1} onChange={e => setAnnFormCustomDur(e.target.value)} />
                      )}
                      <button className={`${styles.btn} ${styles.btnPrimary}`}
                        style={{ padding: '8px 14px', fontSize: '0.85rem' }}
                        onClick={submitAnnotate} disabled={!annFormText.trim()}>OK</button>
                      <button className={`${styles.btn} ${styles.btnOutline}`}
                        style={{ padding: '8px 10px', fontSize: '0.85rem' }}
                        onClick={cancelAnnotate}>{t('cancel', lang)}</button>
                    </div>
                  </div>
                )}
                {(playVid.annotations ?? []).length > 0 && (
                  <div className={styles.modalAnns}>
                    {(playVid.annotations ?? []).map(a => (
                      <div key={a.id} className={styles.annRow}>
                        <button className={styles.annTs}
                          onClick={() => { if (videoRef.current) { videoRef.current.currentTime = a.t; videoRef.current.play() } }}>
                          {fmtSecs(a.t)}
                        </button>
                        {a.author && (
                          <span className={`${styles.annAuthorBadge} ${a.author.role === 'nageur' ? styles.annBadgeNageur : styles.annBadgeCoach}`}>
                            {a.author.prenom.split(' ')[0] || a.author.prenom}
                          </span>
                        )}
                        {editAnn?.annId === a.id ? (
                          <div className={styles.annEditRow}>
                            <input type="text" className={styles.annFormText} value={editAnn.text} autoFocus
                              onChange={e => setEditAnn(prev => prev ? { ...prev, text: e.target.value } : prev)}
                              onKeyDown={e => { if (e.key === 'Enter') submitEditAnn(); if (e.key === 'Escape') setEditAnn(null) }} />
                            <select className={styles.annDurSelect} value={editAnn.dur}
                              onChange={e => setEditAnn(prev => prev ? { ...prev, dur: e.target.value } : prev)}>
                              <option value="3">{t('video.ann.punctual', lang)}</option>
                              <option value="5">5 s</option>
                              <option value="10">10 s</option>
                              <option value="15">15 s</option>
                              <option value="20">20 s</option>
                              <option value="30">30 s</option>
                              <option value="45">45 s</option>
                              <option value="60">1 min</option>
                              <option value="custom">{t('video.ann.custom', lang)}</option>
                            </select>
                            {editAnn.dur === 'custom' && (
                              <input type="number" className={styles.annCustomDur} placeholder="sec"
                                value={editAnn.customDur} min={1}
                                onChange={e => setEditAnn(prev => prev ? { ...prev, customDur: e.target.value } : prev)} />
                            )}
                            <button className={styles.annEditBtn} onClick={submitEditAnn}>✓</button>
                            <button className={styles.annEditBtn} onClick={() => setEditAnn(null)}>✕</button>
                          </div>
                        ) : (
                          <>
                            <span className={styles.annText}>{a.text}</span>
                            {isMineAnn(a) && (
                              <>
                                <button className={styles.annEditBtn}
                                  onClick={() => setEditAnn({
                                    annId: a.id, text: a.text,
                                    dur: annDurFromValue(a.d),
                                    customDur: a.d !== undefined && ![3, 5, 10, 15, 20, 30, 45, 60].includes(a.d) ? String(a.d) : '',
                                  })}>✎</button>
                                <button className={styles.delBtn}
                                  onClick={() => setConfirmAnn({ vidId: playVid!.id, annId: a.id })}>×</button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Upload modal ── */}
      {uploadOpen && (
        <div className={styles.modalBk} onClick={closeUpload}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <div className={styles.modalTitle}>
              {t('video.upload.modal', lang)}
              <button className={styles.modalX} onClick={closeUpload}>×</button>
            </div>
            <label className={styles.fLabel}>{t('video.upload.file', lang)}</label>
            <input
              type="file" accept="video/*" className={styles.fInput}
              onChange={e => setUploadFile(e.target.files?.[0] ?? null)}
            />
            <label className={styles.fLabel}>{t('video.upload.name', lang)}</label>
            <input
              type="text" className={styles.fInput}
              placeholder={t('video.upload.name.ph', lang)}
              value={uploadName} onChange={e => setUploadName(e.target.value)}
            />
            <label className={styles.fLabel}>{t('video.upload.comment', lang)}</label>
            <textarea
              className={`${styles.fInput} ${styles.fTextarea}`}
              rows={3} placeholder={t('video.upload.optional', lang)}
              value={uploadNotes} onChange={e => setUploadNotes(e.target.value)}
            />
            {uploadMsg && <div className={`${styles.msg} ${styles.err}`}>{uploadMsg}</div>}
            <button
              className={`${styles.btn} ${styles.btnPrimary} ${styles.btnBlock}`}
              style={{ marginTop: 4 }}
              onClick={submitUpload} disabled={uploading}
            >
              {uploading ? t('video.uploading', lang) : t('video.upload.send', lang)}
            </button>
          </div>
        </div>
      )}

      {/* ── Confirm delete annotation ── */}
      {confirmAnn && (() => {
        const vid = videos.find(v => v.id === confirmAnn.vidId)
        const ann = vid?.annotations?.find(a => a.id === confirmAnn.annId)
        return (
          <div className={styles.confirmOverlay} onClick={() => setConfirmAnn(null)}>
            <div className={styles.confirmBox} onClick={e => e.stopPropagation()}>
              <div className={styles.confirmTitle}>{t('video.confirm.ann', lang)}</div>
              <div className={styles.confirmMsg}>{ann ? `${fmtSecs(ann.t)} — ${ann.text}` : ''}</div>
              <div className={styles.confirmBtns}>
                <button className={styles.confirmCancel} onClick={() => setConfirmAnn(null)}>{t('cancel', lang)}</button>
                <button className={styles.confirmDelete} onClick={doDelAnnotation}>{t('delete', lang)}</button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── Confirm delete ── */}
      {confirm && (
        <div className={styles.confirmOverlay} onClick={() => setConfirm(null)}>
          <div className={styles.confirmBox} onClick={e => e.stopPropagation()}>
            <div className={styles.confirmTitle}>{confirm.title}</div>
            <div className={styles.confirmMsg}>{confirm.message}</div>
            <div className={styles.confirmBtns}>
              <button className={styles.confirmCancel} onClick={() => setConfirm(null)}>
                {t('cancel', lang)}
              </button>
              <button className={styles.confirmDelete} onClick={confirm.onConfirm}>
                {t('delete', lang)}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
