'use client'

import { useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import styles from './profil.module.css'
import type { SwimmerMeta } from '../lib/types'
import { useLang } from '@/lib/lang-context'
import { t } from '@/i18n'
import type { Lang } from '@/i18n'

const SB_URL  = 'https://girspxdolhsuvmkkgngb.supabase.co'
const SB_ANON = 'sb_publishable_0g2OLZxdskIL3tSUllA5vQ_2WNKpFLv'
const sb = createClient(SB_URL, SB_ANON)

interface Props {
  meta:           SwimmerMeta
  email:          string
  theme:          string
  colors:         { c1: string; c2: string }
  clubColors:     { c1: string; c2: string }
  onMetaChange:   (patch: Partial<SwimmerMeta>) => void
  onThemeChange:  (t: string) => void
  onColorsChange: (c: { c1: string; c2: string }) => void
  showToast:      (msg: string) => void
  onLogout:       () => void
}

export default function Profil({
  meta, email, theme, colors, clubColors,
  onMetaChange, onThemeChange, onColorsChange, showToast, onLogout,
}: Props) {

  // ── Profil ────────────────────────────────────────────────────────────────
  const [firstName,      setFirstName]      = useState(meta.firstName ?? '')
  const [lastName,       setLastName]       = useState(meta.lastName  ?? '')
  const [profileMsg,     setProfileMsg]     = useState<{ text: string; ok: boolean } | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)

  async function saveProfile() {
    if (!firstName.trim()) { setProfileMsg({ text: t('profil.firstname.req', lang), ok: false }); return }
    setProfileLoading(true); setProfileMsg(null)
    const { error } = await sb.auth.updateUser({
      data: { firstName: firstName.trim(), lastName: lastName.trim() },
    })
    setProfileLoading(false)
    if (error) { setProfileMsg({ text: error.message, ok: false }); return }
    onMetaChange({ firstName: firstName.trim(), lastName: lastName.trim() })
    setProfileMsg({ text: t('profil.saved', lang), ok: true })
  }

  // ── Langue ────────────────────────────────────────────────────────────────
  const { lang, setLang: setGlobalLang } = useLang()

  function saveLang(v: Lang) {
    setGlobalLang(v)
    onMetaChange({ lang: v })
    showToast(t('lang.saved', v) + ' ✓')
  }

  // ── Thème ─────────────────────────────────────────────────────────────────
  function handleTheme(t: string) {
    if (typeof localStorage !== 'undefined') localStorage.setItem('swimmerTheme', t)
    onThemeChange(t)
    sb.auth.updateUser({ data: { swimmerTheme: t } }).catch(() => {})
  }

  // ── Couleurs ──────────────────────────────────────────────────────────────
  const [localC1, setLocalC1] = useState(colors.c1)
  const [localC2, setLocalC2] = useState(colors.c2)

  function handleColorChange(c1: string, c2: string) {
    setLocalC1(c1); setLocalC2(c2)
    onColorsChange({ c1, c2 })
    sb.auth.updateUser({ data: { swimmerColor1: c1, swimmerColor2: c2 } }).catch(() => {})
  }

  function resetColors() {
    setLocalC1(clubColors.c1); setLocalC2(clubColors.c2)
    onColorsChange(clubColors)
    sb.auth.updateUser({ data: { swimmerColor1: null, swimmerColor2: null } }).catch(() => {})
    showToast(t('profil.colors.reset.ok', lang))
  }

  // ── Mot de passe ──────────────────────────────────────────────────────────
  const [pw1,       setPw1]       = useState('')
  const [pw2,       setPw2]       = useState('')
  const [pwMsg,     setPwMsg]     = useState<{ text: string; ok: boolean } | null>(null)
  const [pwLoading, setPwLoading] = useState(false)

  async function changePassword() {
    setPwMsg(null)
    if (pw1.length < 6) { setPwMsg({ text: t('err.pw.min', lang), ok: false }); return }
    if (pw1 !== pw2) { setPwMsg({ text: t('err.pw.mismatch', lang), ok: false }); return }
    setPwLoading(true)
    const { error } = await sb.auth.updateUser({ password: pw1 })
    setPwLoading(false)
    if (error) { setPwMsg({ text: error.message, ok: false }); return }
    setPw1(''); setPw2('')
    setPwMsg({ text: t('profil.pw.ok', lang), ok: true })
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      {/* ── Profil ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('profil.title', lang)}</div>
        <label className={styles.fLabel}>{t('login.field.email', lang)}</label>
        <div className={styles.emailDisplay}>{email}</div>
        <div className={styles.setRow}>
          <div>
            <label className={styles.fLabel}>{t('login.field.firstname', lang)}</label>
            <input
              type="text" className={styles.fInput} placeholder={t('login.field.firstname', lang)}
              value={firstName} onChange={e => setFirstName(e.target.value)}
            />
          </div>
          <div>
            <label className={styles.fLabel}>{t('login.field.lastname', lang)}</label>
            <input
              type="text" className={styles.fInput} placeholder={t('login.field.lastname', lang)}
              value={lastName} onChange={e => setLastName(e.target.value)}
            />
          </div>
        </div>
        <button
          className={`${styles.btn} ${styles.btnPrimary} ${styles.btnBlock}`}
          onClick={saveProfile} disabled={profileLoading}
        >
          {profileLoading ? t('profil.saving', lang) : t('save', lang)}
        </button>
        {profileMsg && (
          <div className={`${styles.msg} ${profileMsg.ok ? styles.ok : styles.err}`}>
            {profileMsg.text}
          </div>
        )}
      </div>

      {/* ── Langue ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('settings.lang', lang)}</div>
        <select
          className={styles.fSelect}
          value={lang}
          onChange={e => saveLang(e.target.value as Lang)}
        >
          <option value="fr">{t('settings.lang.fr', lang)}</option>
          <option value="en">{t('settings.lang.en', lang)}</option>
          <option value="es">{t('settings.lang.es', lang)}</option>
        </select>
      </div>

      {/* ── Thème ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('profil.theme', lang)}</div>
        <div className={styles.themeBtns}>
          <button
            className={`${styles.themeBtn} ${theme === 'light' ? styles.themeBtnActive : ''}`}
            onClick={() => handleTheme('light')}
          >
            {t('profil.theme.light', lang)}
          </button>
          <button
            className={`${styles.themeBtn} ${theme === 'dark' ? styles.themeBtnActive : ''}`}
            onClick={() => handleTheme('dark')}
          >
            {t('profil.theme.dark', lang)}
          </button>
        </div>
      </div>

      {/* ── Couleurs ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('profil.colors', lang)}</div>
        <div className={styles.cardSub}>{t('profil.colors.sub', lang)}</div>
        <div className={styles.setRow} style={{ marginTop: 12 }}>
          <div>
            <label className={styles.fLabel}>{t('profil.colors.c1', lang)}</label>
            <input
              type="color" className={styles.colorInput}
              value={localC1}
              onChange={e => handleColorChange(e.target.value, localC2)}
            />
          </div>
          <div>
            <label className={styles.fLabel}>{t('profil.colors.c2', lang)}</label>
            <input
              type="color" className={styles.colorInput}
              value={localC2}
              onChange={e => handleColorChange(localC1, e.target.value)}
            />
          </div>
        </div>
        <button
          className={`${styles.btn} ${styles.btnOutline} ${styles.btnBlock}`}
          onClick={resetColors}
        >
          {t('profil.colors.reset', lang)}
        </button>
      </div>

      {/* ── Mot de passe ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('profil.pw', lang)}</div>
        <input
          type="password" className={styles.fInput}
          placeholder={t('profil.pw.new', lang)} autoComplete="new-password"
          value={pw1} onChange={e => setPw1(e.target.value)}
        />
        <input
          type="password" className={styles.fInput}
          placeholder={t('profil.pw.confirm', lang)} autoComplete="new-password"
          value={pw2} onChange={e => setPw2(e.target.value)}
          style={{ marginTop: 8 }}
        />
        {pwMsg && (
          <div className={`${styles.msg} ${pwMsg.ok ? styles.ok : styles.err}`}>
            {pwMsg.text}
          </div>
        )}
        <button
          className={`${styles.btn} ${styles.btnPrimary} ${styles.btnBlock}`}
          style={{ marginTop: 4 }}
          onClick={changePassword} disabled={pwLoading}
        >
          {pwLoading ? t('profil.pw.changing', lang) : t('profil.pw.change', lang)}
        </button>
      </div>

      {/* ── Wearables ── */}
      <div className={styles.card}>
        <div className={styles.cardLabel}>{t('profil.wearables', lang)}</div>
        <div className={styles.phBtns}>
          <button
            className={`${styles.btn} ${styles.btnOutline}`}
            onClick={() => showToast(t('profil.whoop.soon', lang))}
          >{t('profil.whoop.btn', lang)}</button>
          <button
            className={`${styles.btn} ${styles.btnOutline}`}
            onClick={() => showToast(t('profil.oura.soon', lang))}
          >{t('profil.oura.btn', lang)}</button>
        </div>
      </div>

      {/* ── Déconnexion ── */}
      <button
        className={`${styles.btn} ${styles.btnDanger} ${styles.btnBlock}`}
        onClick={onLogout}
      >
        {t('profil.logout', lang)}
      </button>
    </>
  )
}
