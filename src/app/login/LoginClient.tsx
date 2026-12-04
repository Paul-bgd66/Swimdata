'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient, User } from '@supabase/supabase-js'
import styles from './login.module.css'
import { t } from '@/i18n'
import { useLang } from '@/lib/lang-context'
import type { Lang } from '@/i18n'

const SB_URL  = 'https://girspxdolhsuvmkkgngb.supabase.co'
const SB_ANON = 'sb_publishable_0g2OLZxdskIL3tSUllA5vQ_2WNKpFLv'
const sb = createClient(SB_URL, SB_ANON)

type State    = 'home' | 'login' | 'signup' | 'set-password' | 'success'
type FlowType = 'invite' | 'recovery'

const LANGS: { code: Lang; label: string }[] = [
  { code: 'fr', label: 'FR' },
  { code: 'en', label: 'EN' },
  { code: 'es', label: 'ES' },
]

export default function LoginClient() {
  const router       = useRouter()
  const searchParams = useSearchParams()
  const { lang, setLang } = useLang()

  const [state, setState]         = useState<State>('home')
  const [pkceUser, setPkceUser]   = useState<User | null>(null)
  const [flowType, setFlowType]   = useState<FlowType>('invite')
  const [forgotOpen, setForgotOpen] = useState(false)

  const [loginEmail, setLoginEmail]       = useState('')
  const [loginPassword, setLoginPassword] = useState('')
  const [loginMsg, setLoginMsg]           = useState('')
  const [loginLoading, setLoginLoading]   = useState(false)

  const [signupFirstName, setSignupFirstName] = useState('')
  const [signupLastName, setSignupLastName]   = useState('')
  const [signupClub, setSignupClub]           = useState('')
  const [signupEmail, setSignupEmail]         = useState('')
  const [signupPassword, setSignupPassword]   = useState('')
  const [signupMsg, setSignupMsg]             = useState<{ text: string; ok: boolean } | null>(null)
  const [signupLoading, setSignupLoading]     = useState(false)

  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotMsg, setForgotMsg]     = useState<{ text: string; ok: boolean } | null>(null)

  const [inviteFirstName, setInviteFirstName] = useState('')
  const [inviteLastName, setInviteLastName]   = useState('')
  const [invitePassword, setInvitePassword]   = useState('')
  const [invitePassword2, setInvitePassword2] = useState('')
  const [inviteMsg, setInviteMsg]             = useState<{ text: string; ok: boolean } | null>(null)
  const [inviteLoading, setInviteLoading]     = useState(false)

  const [successMsg, setSuccessMsg] = useState('')

  const loginPasswordRef = useRef<HTMLInputElement>(null)

  // ── PKCE / implicit flow detection ──────────────────────────────
  useEffect(() => {
    const code = searchParams.get('code')
    if (code) {
      const ft: FlowType = searchParams.get('type') === 'recovery' ? 'recovery' : 'invite'
      history.replaceState(null, '', window.location.pathname)
      sb.auth.exchangeCodeForSession(code).then(async ({ data, error }) => {
        if (error) {
          setState('login')
          setLoginMsg(t('err.link.expired', lang))
          return
        }
        if (data?.user?.user_metadata?.role === 'swimmer' && data?.session?.access_token) {
          try {
            const r = await fetch('/api/nageurs?self=1', {
              headers: { Authorization: 'Bearer ' + data.session.access_token },
            })
            if (r.ok) {
              const nd = await r.json() as { active?: boolean }
              if (nd.active === false) {
                await sb.auth.signOut()
                setState('login')
                setLoginMsg(t('err.account.disabled', lang))
                return
              }
            }
          } catch { /* non-fatal */ }
        }
        setPkceUser(data?.user ?? null)
        setFlowType(ft)
        setState('set-password')
      })
      return
    }

    if (typeof window === 'undefined') return
    const hash = window.location.hash.slice(1)
    if (!hash) return
    const params = Object.fromEntries(hash.split('&').map(p => {
      const [k, v] = p.split('=')
      return [decodeURIComponent(k), decodeURIComponent(v ?? '')]
    }))
    const tp = params.type
    if ((tp !== 'invite' && tp !== 'recovery') || !params.access_token) return
    history.replaceState(null, '', window.location.pathname)
    sb.auth.setSession({
      access_token:  params.access_token,
      refresh_token: params.refresh_token ?? '',
    }).then(async ({ data, error }) => {
      if (error) {
        setState('login')
        setLoginMsg(t('err.link.expired', lang))
        return
      }
      if (data?.user?.user_metadata?.role === 'swimmer' && data?.session?.access_token) {
        try {
          const r = await fetch('/api/nageurs?self=1', {
            headers: { Authorization: 'Bearer ' + data.session.access_token },
          })
          if (r.ok) {
            const nd = await r.json() as { active?: boolean }
            if (nd.active === false) {
              await sb.auth.signOut()
              setState('login')
              setLoginMsg(t('err.account.disabled', lang))
              return
            }
          }
        } catch { /* non-fatal */ }
      }
      setPkceUser(data?.user ?? null)
      setFlowType(tp === 'recovery' ? 'recovery' : 'invite')
      setState('set-password')
    })
  }, [searchParams]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── helpers ─────────────────────────────────────────────────────
  function showState(s: State) {
    setState(s)
    setLoginMsg('')
    setSignupMsg(null)
    setForgotMsg(null)
    setForgotOpen(false)
  }

  function showWelcomeAndRedirect(role?: string, firstName?: string) {
    const name = firstName || pkceUser?.user_metadata?.firstName || ''
    setSuccessMsg(t('login.welcome', lang).replace('{name}', name ? ' ' + name : ''))
    setState('success')
    setTimeout(() => router.push(role === 'coach' ? '/coach' : '/swimmer'), 2000)
  }

  // ── actions ─────────────────────────────────────────────────────
  async function submitLogin() {
    if (!loginEmail || !loginPassword) { setLoginMsg(t('err.email.pw.required', lang)); return }
    setLoginLoading(true); setLoginMsg('')
    const { data, error } = await sb.auth.signInWithPassword({ email: loginEmail, password: loginPassword })
    setLoginLoading(false)
    if (error) { setLoginMsg(error.message); return }
    const role = data?.user?.user_metadata?.role
    if (role === 'swimmer' && data.session?.access_token) {
      try {
        const r = await fetch('/api/nageurs?self=1', {
          headers: { Authorization: 'Bearer ' + data.session.access_token },
        })
        if (r.ok) {
          const nd = await r.json() as { active?: boolean }
          if (nd.active === false) {
            await sb.auth.signOut()
            setLoginMsg(t('err.account.disabled', lang))
            setLoginLoading(false)
            return
          }
        }
      } catch { /* non-fatal */ }
    }
    router.push(role === 'swimmer' ? '/swimmer' : '/coach')
  }

  async function submitSignup() {
    if (!signupEmail || !signupPassword) { setSignupMsg({ text: t('err.email.pw.required', lang), ok: false }); return }
    if (signupPassword.length < 6) { setSignupMsg({ text: t('err.pw.min6', lang), ok: false }); return }
    setSignupLoading(true); setSignupMsg(null)
    const { error } = await sb.auth.signUp({
      email: signupEmail, password: signupPassword,
      options: { data: { role: 'coach', firstName: signupFirstName, lastName: signupLastName, clubName: signupClub } },
    })
    setSignupLoading(false)
    if (error) { setSignupMsg({ text: error.message, ok: false }); return }
    setSignupMsg({ text: t('login.confirm.sent', lang).replace('{email}', signupEmail), ok: true })
  }

  async function submitForgot() {
    if (!forgotEmail) { setForgotMsg({ text: t('err.email.pw.required', lang), ok: false }); return }
    setForgotMsg({ text: t('login.link.sending', lang), ok: false })
    const { error } = await sb.auth.resetPasswordForEmail(forgotEmail, {
      redirectTo: typeof window !== 'undefined' ? window.location.origin + '/login' : '/login',
    })
    if (error) { setForgotMsg({ text: error.message, ok: false }); return }
    setForgotMsg({ text: t('login.link.sent', lang), ok: true })
  }

  async function submitSetPassword() {
    if (!invitePassword) { setInviteMsg({ text: t('err.pw.required', lang), ok: false }); return }
    if (invitePassword.length < 6) { setInviteMsg({ text: t('err.pw.min', lang), ok: false }); return }
    if (invitePassword !== invitePassword2) { setInviteMsg({ text: t('err.pw.mismatch', lang), ok: false }); return }
    setInviteLoading(true); setInviteMsg(null)

    const isCoachInvite = flowType === 'invite' && pkceUser?.user_metadata?.role === 'coach'
    const updateData: Record<string, unknown> = { passwordSet: true }
    if (isCoachInvite && inviteFirstName) updateData.firstName = inviteFirstName
    if (isCoachInvite && inviteLastName)  updateData.lastName  = inviteLastName

    const { error } = await sb.auth.updateUser({ password: invitePassword, data: updateData })
    setInviteLoading(false)
    if (error) { setInviteMsg({ text: error.message, ok: false }); return }

    if (isCoachInvite) {
      if (inviteFirstName || inviteLastName) {
        const { data: { session } } = await sb.auth.getSession()
        if (session?.access_token) {
          const coachName = (inviteFirstName + ' ' + inviteLastName).trim()
            || pkceUser?.user_metadata?.name
            || pkceUser?.email?.split('@')[0]
            || ''
          await fetch('/api/coaches', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
            body: JSON.stringify({ firstname: inviteFirstName || null, lastname: inviteLastName || null, name: coachName }),
          }).catch(() => {})
        }
      }
      showWelcomeAndRedirect('coach', inviteFirstName)
    } else if (flowType === 'recovery') {
      const role = pkceUser?.user_metadata?.role
      router.push(role === 'swimmer' ? '/swimmer' : '/coach')
    } else {
      showWelcomeAndRedirect()
    }
  }

  // ── render ───────────────────────────────────────────────────────
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.logo}>SWIMDATA</div>
        <p className={styles.tagline}>{t('login.tagline', lang)}</p>

        <div className={styles.langSwitcher}>
          {LANGS.map(l => (
            <button
              key={l.code}
              className={`${styles.langBtn}${lang === l.code ? ' ' + styles.langBtnActive : ''}`}
              onClick={() => setLang(l.code)}
            >
              {l.label}
            </button>
          ))}
        </div>

        {/* HOME */}
        {state === 'home' && (
          <div>
            <button className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => showState('login')}>
              {t('login.btn.signin', lang)}
            </button>
            <button className={`${styles.btn} ${styles.btnOutline}`} onClick={() => showState('signup')}>
              {t('login.btn.signup', lang)}
            </button>
          </div>
        )}

        {/* LOGIN */}
        {state === 'login' && (
          <div>
            <label className={styles.fieldLabel}>{t('login.field.email', lang)}</label>
            <input
              type="email" className={styles.input}
              placeholder={t('login.placeholder.email', lang)} autoComplete="email"
              value={loginEmail} onChange={e => setLoginEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && loginPasswordRef.current?.focus()}
            />
            <label className={styles.fieldLabel}>{t('login.field.password', lang)}</label>
            <input
              type="password" ref={loginPasswordRef} className={styles.input}
              placeholder="••••••••" autoComplete="current-password"
              value={loginPassword} onChange={e => setLoginPassword(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitLogin()}
            />
            {loginMsg && <p className={`${styles.msg} ${styles.err}`}>{loginMsg}</p>}
            <button
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={submitLogin} disabled={loginLoading}
            >
              {loginLoading ? t('login.signing', lang) : t('login.btn.signin', lang)}
            </button>
            <button className={styles.linkBtn} onClick={() => setForgotOpen(v => !v)}>
              {t('login.forgot', lang)}
            </button>
            {forgotOpen && (
              <div>
                <input
                  type="email" className={styles.input}
                  placeholder={t('login.placeholder.email', lang)}
                  value={forgotEmail} onChange={e => setForgotEmail(e.target.value)}
                />
                <button
                  className={`${styles.btn} ${styles.btnOutline}`}
                  style={{ marginTop: 0 }} onClick={submitForgot}
                >
                  {t('login.btn.sendlink', lang)}
                </button>
                {forgotMsg && (
                  <p className={`${styles.msg} ${forgotMsg.ok ? styles.ok : styles.mute}`}>
                    {forgotMsg.text}
                  </p>
                )}
              </div>
            )}
            <button className={`${styles.linkBtn} ${styles.backLink}`} onClick={() => showState('home')}>
              ← {t('back', lang)}
            </button>
          </div>
        )}

        {/* SIGNUP */}
        {state === 'signup' && (
          <div>
            <label className={styles.fieldLabel}>{t('login.field.firstname', lang)}</label>
            <input type="text" className={styles.input} placeholder={t('login.field.firstname', lang)} autoComplete="given-name"
              value={signupFirstName} onChange={e => setSignupFirstName(e.target.value)} />
            <label className={styles.fieldLabel}>{t('login.field.lastname', lang)}</label>
            <input type="text" className={styles.input} placeholder={t('login.field.lastname', lang)} autoComplete="family-name"
              value={signupLastName} onChange={e => setSignupLastName(e.target.value)} />
            <label className={styles.fieldLabel}>{t('login.field.club', lang)}</label>
            <input type="text" className={styles.input} placeholder={t('login.placeholder.club', lang)}
              value={signupClub} onChange={e => setSignupClub(e.target.value)} />
            <label className={styles.fieldLabel}>{t('login.field.email', lang)}</label>
            <input type="email" className={styles.input} placeholder={t('login.placeholder.email', lang)} autoComplete="email"
              value={signupEmail} onChange={e => setSignupEmail(e.target.value)} />
            <label className={styles.fieldLabel}>{t('login.field.password', lang)}</label>
            <input type="password" className={styles.input} placeholder={t('login.placeholder.min6', lang)} autoComplete="new-password"
              value={signupPassword} onChange={e => setSignupPassword(e.target.value)} />
            {signupMsg && (
              <p className={`${styles.msg} ${signupMsg.ok ? styles.ok : styles.err}`}>{signupMsg.text}</p>
            )}
            <button
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={submitSignup} disabled={signupLoading}
            >
              {signupLoading ? t('login.creating', lang) : t('login.btn.create', lang)}
            </button>
            <button className={`${styles.linkBtn} ${styles.backLink}`} onClick={() => showState('home')}>
              ← {t('back', lang)}
            </button>
          </div>
        )}

        {/* SET PASSWORD — invite nageur ou recovery */}
        {state === 'set-password' && (
          <div>
            <p className={styles.inviteWelcome}>
              {flowType === 'recovery'
                ? t('login.recovery.prompt', lang)
                : t('login.invite.prompt', lang)}
            </p>
            {pkceUser?.email && (
              <p className={styles.inviteEmail}>{pkceUser.email}</p>
            )}
            {flowType === 'invite' && pkceUser?.user_metadata?.role === 'coach' && (
              <>
                <label className={styles.fieldLabel}>{t('login.field.firstname', lang)}</label>
                <input type="text" className={styles.input} placeholder={t('login.field.firstname', lang)} autoComplete="given-name"
                  value={inviteFirstName} onChange={e => setInviteFirstName(e.target.value)} />
                <label className={styles.fieldLabel}>{t('login.field.lastname', lang)}</label>
                <input type="text" className={styles.input} placeholder={t('login.field.lastname', lang)} autoComplete="family-name"
                  value={inviteLastName} onChange={e => setInviteLastName(e.target.value)} />
              </>
            )}
            <label className={styles.fieldLabel}>{t('login.field.password', lang)}</label>
            <input type="password" className={styles.input} placeholder={t('login.placeholder.min6', lang)} autoComplete="new-password"
              value={invitePassword} onChange={e => setInvitePassword(e.target.value)} />
            <label className={styles.fieldLabel}>{t('login.field.confirm', lang)}</label>
            <input type="password" className={styles.input} placeholder={t('login.placeholder.repeat', lang)} autoComplete="new-password"
              value={invitePassword2} onChange={e => setInvitePassword2(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && submitSetPassword()} />
            {inviteMsg && (
              <p className={`${styles.msg} ${inviteMsg.ok ? styles.ok : styles.err}`}>{inviteMsg.text}</p>
            )}
            <button
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={submitSetPassword} disabled={inviteLoading}
            >
              {inviteLoading ? t('login.activating', lang) : t('login.btn.activate', lang)}
            </button>
          </div>
        )}

        {/* SUCCESS */}
        {state === 'success' && (
          <div style={{ textAlign: 'center' }}>
            <p style={{ fontSize: '1.5rem', marginBottom: 12 }}>✅</p>
            <p style={{ color: 'rgba(255,255,255,.9)', fontSize: '1rem', fontWeight: 600, marginBottom: 8 }}>
              {successMsg}
            </p>
            <p style={{ color: 'rgba(255,255,255,.5)', fontSize: '.82rem' }}>{t('login.redirect', lang)}</p>
          </div>
        )}
      </div>
    </main>
  )
}
