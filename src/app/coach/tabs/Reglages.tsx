'use client'

import { useState, useEffect } from 'react'
import { useCoach } from '@/lib/coach-context'
import { sb, getToken } from '@/lib/supabase'
import { INT_KEYS, INT_LABELS, INT_COLORS, NAGE_COLORS, NAGE_DEFAULTS } from '@/lib/intensites'
import type { IntSettings, NageSettings, NageEntry } from '@/lib/intensites'
import { THEMES } from '@/lib/constants'
import { useLang } from '@/lib/lang-context'
import { t } from '@/lib/i18n'
import type { Lang } from '@/lib/i18n'
import styles from './reglages.module.css'

export default function Reglages() {
  const { club, coach, coachAppearance, updateCoachAppearance, intSettings, nageSettings, updateIntSettings, updateNageSettings, updateClub, showToast } = useCoach()
  const { lang, setLang } = useLang()

  const [intDraft,  setIntDraft]  = useState<IntSettings>(intSettings)
  const [nageDraft, setNageDraft] = useState<NageSettings>(nageSettings)

  // Apparence personnelle (tous les coachs)
  const [themeKey,    setThemeKey]    = useState(coachAppearance?.theme ?? club?.theme ?? 'default')
  const [color1,      setColor1]      = useState(coachAppearance?.color1 ?? club?.color1 ?? '')
  const [color2,      setColor2]      = useState(coachAppearance?.color2 ?? club?.color2 ?? '')
  // Paramètres du club (manager uniquement)
  const [shortName,   setShortName]   = useState(club?.short_name ?? '')
  const [logoPreview, setLogoPreview] = useState<string | null>(club?.logo_url ?? null)
  const [logoFile,    setLogoFile]    = useState<File | null>(null)

  const [savingInt,  setSavingInt]  = useState(false)
  const [savingNage, setSavingNage] = useState(false)
  const [savingApp,  setSavingApp]  = useState(false)
  const [savingClub, setSavingClub] = useState(false)
  const [newNageName, setNewNageName] = useState('')

  useEffect(() => { setIntDraft(intSettings) },  [intSettings])
  useEffect(() => { setNageDraft(nageSettings) }, [nageSettings])

  // ── Intensités ───────────────────────────────────────────────────────────

  function intMove(idx: number, dir: -1 | 1) {
    const keys = [...intDraft.keys]
    const j = idx + dir
    if (j < 0 || j >= keys.length) return
    ;[keys[idx], keys[j]] = [keys[j], keys[idx]]
    setIntDraft(prev => ({ ...prev, keys }))
  }

  function intReset() {
    setIntDraft({ labels: { ...INT_LABELS }, keys: [...INT_KEYS], colors: { ...INT_COLORS } })
  }

  async function saveInt() {
    if (!coach) return
    setSavingInt(true)
    try {
      const token = await getToken()
      const r = await fetch('/api/coaches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ int_settings: { list: intDraft.keys, labels: intDraft.labels, colors: intDraft.colors } }),
      })
      if (!r.ok) throw new Error(await r.text())
      updateIntSettings(intDraft)
      showToast('Intensités enregistrées')
    } catch (e) { showToast('Erreur : ' + (e as Error).message) }
    setSavingInt(false)
  }

  // ── Nages ────────────────────────────────────────────────────────────────

  function nageMove(idx: number, dir: -1 | 1) {
    const list = [...nageDraft.list]
    const j = idx + dir
    if (j < 0 || j >= list.length) return
    ;[list[idx], list[j]] = [list[j], list[idx]]
    setNageDraft(prev => ({ ...prev, list }))
  }

  function nageCycleColor(idx: number) {
    const cur = NAGE_COLORS.indexOf(nageDraft.list[idx].color as typeof NAGE_COLORS[number])
    const next = NAGE_COLORS[(cur + 1) % NAGE_COLORS.length]
    setNageDraft(prev => ({ ...prev, list: prev.list.map((n, i) => i === idx ? { ...n, color: next } : n) }))
  }

  function nageAdd() {
    const name = newNageName.trim()
    if (!name) return
    const id    = name.toLowerCase().replace(/[^a-z0-9]/g, '-')
    const color = NAGE_COLORS[nageDraft.list.length % NAGE_COLORS.length]
    setNageDraft(prev => ({ ...prev, list: [...prev.list, { id, name, aliases: [], color }] }))
    setNewNageName('')
  }

  async function saveNage() {
    if (!coach) return
    setSavingNage(true)
    try {
      const token = await getToken()
      const r = await fetch('/api/coaches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ nage_settings: { enabled: nageDraft.enabled, list: nageDraft.list } }),
      })
      if (!r.ok) throw new Error(await r.text())
      updateNageSettings(nageDraft)
      showToast('Nages enregistrées')
    } catch (e) { showToast('Erreur : ' + (e as Error).message) }
    setSavingNage(false)
  }

  // ── Apparence ────────────────────────────────────────────────────────────

  function pickTheme(key: string) {
    const th = THEMES[key]
    if (!th) return
    setThemeKey(key)
    setColor1(th.color1)
    setColor2(th.color2)
  }

  async function saveApparence() {
    if (!coach) return
    setSavingApp(true)
    try {
      const token = await getToken()
      const appearance = { color1: color1 || null, color2: color2 || null, theme: themeKey || null }
      const r = await fetch('/api/coaches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ appearance }),
      })
      if (!r.ok) throw new Error(await r.text())
      updateCoachAppearance(appearance)
      showToast('Couleurs enregistrées ✓')
    } catch (e) { showToast('Erreur : ' + (e as Error).message) }
    setSavingApp(false)
  }

  async function resetApparence() {
    if (!coach) return
    setSavingApp(true)
    try {
      const token = await getToken()
      const r = await fetch('/api/coaches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ appearance: null }),
      })
      if (!r.ok) throw new Error(await r.text())
      updateCoachAppearance(null)
      setThemeKey(club?.theme ?? 'default')
      setColor1(club?.color1 ?? '')
      setColor2(club?.color2 ?? '')
      showToast('Couleurs du club restaurées ✓')
    } catch (e) { showToast('Erreur : ' + (e as Error).message) }
    setSavingApp(false)
  }

  function handleLogoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 512000) { showToast('Logo trop volumineux (max 500 Ko)'); return }
    setLogoFile(file)
    setLogoPreview(URL.createObjectURL(file))
  }

  async function saveClub() {
    if (!club) return
    setSavingClub(true)
    try {
      let logo_url: string | null = logoPreview && !logoFile ? logoPreview : (club.logo_url ?? null)
      if (logoFile && club.id) {
        const ext  = logoFile.name.split('.').pop() || 'png'
        const path = `${club.id}/${Date.now()}.${ext}`
        const { error: upErr } = await sb.storage.from('logos').upload(path, logoFile, { upsert: true })
        if (upErr) throw new Error(upErr.message)
        logo_url = sb.storage.from('logos').getPublicUrl(path).data.publicUrl
        setLogoFile(null)
        setLogoPreview(logo_url)
      } else if (!logoPreview) {
        logo_url = null
      }
      const token = await getToken()
      const r = await fetch('/api/clubs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ id: club.id, short_name: shortName, logo_url }),
      })
      if (!r.ok) throw new Error(await r.text())
      const updated = await r.json()
      updateClub(updated)
      showToast('Club enregistré ✓')
    } catch (e) { showToast('Erreur : ' + (e as Error).message) }
    setSavingClub(false)
  }

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div className={styles.root}>

      {/* ── Langue ── */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionTitle}>{t('settings.lang', lang)}</span>
        </div>
        <select
          className={styles.nameInput}
          value={lang}
          onChange={e => {
            const l = e.target.value as Lang
            setLang(l)
            showToast(t('lang.saved', l) + ' ✓')
          }}
        >
          <option value="fr">{t('settings.lang.fr', lang)}</option>
          <option value="en">{t('settings.lang.en', lang)}</option>
          <option value="es">{t('settings.lang.es', lang)}</option>
        </select>
      </section>

      {/* ── Intensités ── */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionTitle}>Intensités</span>
          <button className={styles.ghostBtn} onClick={intReset}>Réinitialiser</button>
        </div>

        <div className={styles.list}>
          {INT_KEYS.map(k => {
            const activeIdx = intDraft.keys.indexOf(k)
            const isActive  = activeIdx !== -1
            return (
              <div key={k} className={`${styles.row} ${!isActive ? styles.rowDimmed : ''}`}>
                <div className={styles.arrows}>
                  <button className={styles.arrowBtn} onClick={() => intMove(activeIdx, -1)} disabled={!isActive || activeIdx === 0} aria-label="Monter">▲</button>
                  <button className={styles.arrowBtn} onClick={() => intMove(activeIdx, 1)}  disabled={!isActive || activeIdx === intDraft.keys.length - 1} aria-label="Descendre">▼</button>
                </div>
                <div className={styles.colorSwatch} style={{ background: intDraft.colors[k] ?? '#cccccc' }}>
                  <input
                    type="color"
                    value={intDraft.colors[k] ?? '#cccccc'}
                    onChange={e => setIntDraft(prev => ({ ...prev, colors: { ...prev.colors, [k]: e.target.value } }))}
                    className={styles.colorInput}
                    title="Couleur"
                  />
                </div>
                <span className={styles.keyTag}>{k}</span>
                <input
                  type="text"
                  value={intDraft.labels[k] ?? k}
                  onChange={e => setIntDraft(prev => ({ ...prev, labels: { ...prev.labels, [k]: e.target.value } }))}
                  className={styles.nameInput}
                  placeholder={k}
                  maxLength={20}
                />
                <button
                  className={`${styles.toggleBtn} ${isActive ? styles.toggleOn : ''}`}
                  onClick={() => isActive
                    ? setIntDraft(prev => ({ ...prev, keys: prev.keys.filter(x => x !== k) }))
                    : setIntDraft(prev => ({ ...prev, keys: [...prev.keys, k] }))
                  }
                  disabled={isActive && intDraft.keys.length <= 1}
                  aria-label={isActive ? 'Masquer' : 'Afficher'}
                >{isActive ? 'ON' : 'OFF'}</button>
              </div>
            )
          })}
        </div>

        <button className={styles.saveBtn} onClick={saveInt} disabled={savingInt}>
          {savingInt ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </section>

      {/* ── Nages ── */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionTitle}>Répartition de nage</span>
          <button
            className={`${styles.toggleBtn} ${nageDraft.enabled ? styles.toggleOn : ''}`}
            onClick={() => setNageDraft(prev => ({ ...prev, enabled: !prev.enabled }))}
          >
            {nageDraft.enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        {nageDraft.enabled && (
          <>
            <div className={styles.list}>
              {nageDraft.list.map((n: NageEntry, idx: number) => (
                <div key={n.id + idx} className={styles.row}>
                  <div className={styles.arrows}>
                    <button className={styles.arrowBtn} onClick={() => nageMove(idx, -1)} disabled={idx === 0} aria-label="Monter">▲</button>
                    <button className={styles.arrowBtn} onClick={() => nageMove(idx, 1)}  disabled={idx === nageDraft.list.length - 1} aria-label="Descendre">▼</button>
                  </div>
                  <div
                    className={styles.colorDot}
                    style={{ background: n.color }}
                    onClick={() => nageCycleColor(idx)}
                    title="Changer la couleur"
                  />
                  <input
                    type="text"
                    value={n.name}
                    onChange={e => setNageDraft(prev => ({ ...prev, list: prev.list.map((x, i) => i === idx ? { ...x, name: e.target.value } : x) }))}
                    className={styles.nameInput}
                    placeholder="Nom"
                  />
                  <input
                    type="text"
                    value={n.aliases.join(', ')}
                    onChange={e => {
                      const aliases = e.target.value.split(',').map(s => s.trim()).filter(Boolean)
                      setNageDraft(prev => ({ ...prev, list: prev.list.map((x, i) => i === idx ? { ...x, aliases } : x) }))
                    }}
                    className={styles.aliasInput}
                    placeholder="Alias (NL, libre…)"
                  />
                  <button
                    className={styles.delBtn}
                    onClick={() => setNageDraft(prev => ({ ...prev, list: prev.list.filter((_, i) => i !== idx) }))}
                    aria-label="Supprimer"
                  >✕</button>
                </div>
              ))}
            </div>

            <div className={styles.addRow}>
              <input
                type="text"
                value={newNageName}
                onChange={e => setNewNageName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && nageAdd()}
                className={styles.nameInput}
                placeholder="Nouvelle nage…"
              />
              <button className={styles.addBtn} onClick={nageAdd}>+ Ajouter</button>
            </div>
          </>
        )}

        <button className={styles.saveBtn} onClick={saveNage} disabled={savingNage}>
          {savingNage ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </section>

      {/* ── Mes couleurs ── */}
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <span className={styles.sectionTitle}>Mes couleurs</span>
        </div>

        <div className={styles.themeGrid}>
          {Object.entries(THEMES).map(([key, th]) => (
            <button
              key={key}
              className={`${styles.themeSwatch} ${themeKey === key ? styles.themeActive : ''}`}
              onClick={() => pickTheme(key)}
              title={th.name}
              style={{ background: `linear-gradient(135deg, ${th.color1} 50%, ${th.color2} 50%)` }}
              aria-label={th.name}
            />
          ))}
        </div>

        <div className={styles.colorRow}>
          <label className={styles.colorLabel}>
            <span>Couleur 1</span>
            <div className={styles.colorSwatchLg} style={{ background: color1 || '#1560bd' }}>
              <input type="color" value={color1 || '#1560bd'} onChange={e => { setColor1(e.target.value); setThemeKey('') }} className={styles.colorInput} />
            </div>
          </label>
          <label className={styles.colorLabel}>
            <span>Couleur 2</span>
            <div className={styles.colorSwatchLg} style={{ background: color2 || '#f5c400' }}>
              <input type="color" value={color2 || '#f5c400'} onChange={e => { setColor2(e.target.value); setThemeKey('') }} className={styles.colorInput} />
            </div>
          </label>
        </div>

        <button className={styles.saveBtn} onClick={saveApparence} disabled={savingApp}>
          {savingApp ? 'Enregistrement…' : 'Enregistrer'}
        </button>

        <button className={styles.ghostBtn} onClick={resetApparence} disabled={savingApp} style={{ marginTop: 8 }}>
          Revenir aux couleurs du club
        </button>
      </section>

      {/* ── Paramètres du club (manager uniquement) ── */}
      {coach?.role === 'manager' && (
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <span className={styles.sectionTitle}>Paramètres du club</span>
          </div>

          <label className={styles.fieldLabel}>
            <span>Nom court du club</span>
            <input
              type="text"
              value={shortName}
              onChange={e => setShortName(e.target.value)}
              className={styles.textInput}
              placeholder={club?.name ?? ''}
              maxLength={20}
            />
          </label>

          <label className={styles.fieldLabel}>
            <span>Logo (PNG / JPEG / WebP, max 500 Ko)</span>
            <label className={styles.logoZone}>
              {logoPreview
                ? <img src={logoPreview} alt="Logo" className={styles.logoImg} />
                : <span className={styles.logoHint}>Choisir une image</span>
              }
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoSelect} className={styles.hiddenFile} />
            </label>
          </label>
          {(logoPreview || club?.logo_url) && (
            <button className={styles.ghostBtn} onClick={() => { setLogoPreview(null); setLogoFile(null) }} style={{ marginBottom: 12 }}>
              Supprimer le logo
            </button>
          )}

          <button className={styles.saveBtn} onClick={saveClub} disabled={savingClub}>
            {savingClub ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </section>
      )}
    </div>
  )
}
