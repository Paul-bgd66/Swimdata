// Shared utilities for 3-step video upload and signed URL fetch.
import { apiFetch } from './api'

export async function getSignedUploadUrl(params: {
  videoId: string; ext: string; contentType: string
}): Promise<{ signedUrl: string; storagePath: string }> {
  const q = new URLSearchParams(params)
  const r = await apiFetch('/api/videos-upload?' + q)
  const d = await r.json()
  if (!r.ok || !d.signedUrl) throw new Error(d.error || 'Signed URL indisponible')
  return { signedUrl: d.signedUrl, storagePath: d.storagePath }
}

export async function uploadToStorage(signedUrl: string, file: File): Promise<void> {
  const r = await fetch(signedUrl, {
    method:  'PUT',
    headers: { 'Content-Type': file.type || 'video/mp4' },
    body:    file,
  })
  if (!r.ok) throw new Error(`Échec upload (${r.status})`)
}

export async function fetchSignedVideoUrl(params: {
  storagePath: string
}): Promise<string> {
  const q = new URLSearchParams(params)
  const r = await apiFetch('/api/videos?' + q)
  const d = await r.json()
  if (!r.ok || !d.signedUrl) throw new Error(d.error || 'URL indisponible')
  return d.signedUrl as string
}
