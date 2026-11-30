import type { SeanceSession } from './sessionUtils'
import { effectiveDist, effectiveInt, sessionVolume, computeVolumes } from './sessionUtils'
import type { IntSettings } from './intensites'
import { formatFr } from './dates'
import { fmtDist } from './helpers'

// ── HTML escaping ──────────────────────────────────────────────────────────────

function escHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// ── Print HTML ─────────────────────────────────────────────────────────────────

export function generatePrintHTML(session: SeanceSession, groupeNom: string, is: IntSettings): string {
  const { keys, labels } = is
  const rowsHtml = session.rows.map((r, i) => {
    const d    = effectiveDist(r)
    const ints = keys.filter(k => effectiveInt(r, k) > 0)
      .map(k => `${labels[k]}: ${effectiveInt(r, k)} m`).join(', ')
    return `<tr>
      <td>${i + 1}</td>
      <td style="white-space:pre-line">${escHtml(r.desc)}</td>
      <td>${d ? fmtDist(d) : '—'}</td>
      <td>${escHtml(ints) || '—'}</td>
      <td>${escHtml(r.tags.join(', ')) || '—'}</td>
    </tr>`
  }).join('\n')
  const total = sessionVolume(session.rows)
  const byInt = keys
    .map(k => { const v = session.rows.reduce((s, r) => s + effectiveInt(r, k), 0); return v > 0 ? `${labels[k]} : ${fmtDist(v)}` : '' })
    .filter(Boolean).join(' · ')
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>${escHtml(session.name || 'Séance')}</title>
<style>
  body{font-family:system-ui,sans-serif;padding:2rem;color:#111;max-width:900px;margin:auto}
  h1{font-size:1.4rem;margin:0 0 .4rem}
  .meta{font-size:.9rem;color:#555;margin-bottom:1.2rem}
  table{width:100%;border-collapse:collapse;margin-top:1rem}
  th,td{padding:.4rem .6rem;border:1px solid #ddd;text-align:left;font-size:.88rem;vertical-align:top}
  th{background:#f0f0f0;font-weight:600}
  .total{margin-top:1rem;font-weight:600}
  .ints{margin-top:.25rem;font-size:.85rem;color:#555}
  .notes{margin-top:1rem;font-size:.9rem;color:#333}
  @media print{body{padding:.5rem}}
</style></head><body>
<h1>${escHtml(session.name || 'Séance')}</h1>
<div class="meta">
  ${escHtml(formatFr(session.date))} · ${escHtml(session.pool)} · Groupe : ${escHtml(groupeNom)}
  ${session.theme ? ` · Thème : ${escHtml(session.theme)}` : ''}
</div>
<table><thead><tr><th>#</th><th>Description</th><th>Distance</th><th>Intensités</th><th>Tags</th></tr></thead>
<tbody>${rowsHtml}</tbody></table>
<p class="total">Volume total : ${fmtDist(total)}</p>
${byInt ? `<p class="ints">${escHtml(byInt)}</p>` : ''}
${session.notes ? `<p class="notes">Notes : ${escHtml(session.notes)}</p>` : ''}
</body></html>`
}

// Opens a print window; returns false if popup was blocked.
export function printSession(session: SeanceSession, groupeNom: string, is: IntSettings): boolean {
  const html = generatePrintHTML(session, groupeNom, is)
  const w    = window.open('', '_blank')
  if (!w) return false
  w.document.write(html)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 300)
  return true
}

export function downloadHtml(session: SeanceSession, groupeNom: string, is: IntSettings): void {
  const html = generatePrintHTML(session, groupeNom, is)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = `${(session.name || 'seance').replace(/\s+/g, '_')}_${session.date}.html`
  a.click()
  URL.revokeObjectURL(url)
}

// ── Email text ─────────────────────────────────────────────────────────────────

export function buildEmailText(
  session:     SeanceSession,
  sousGroupes: { id: string; nom: string }[],
  is:          IntSettings
): string {
  const { keys, labels } = is
  const rows = session.rows.map((r, i) => {
    const d    = effectiveDist(r)
    const ints = keys.filter(k => effectiveInt(r, k) > 0)
      .map(k => `${labels[k]}=${effectiveInt(r, k)} m`).join(' ')
    return `${i + 1}. ${r.desc.replace(/\n/g, ' / ')}${d ? ` (${fmtDist(d)})` : ''}${ints ? `  [${ints}]` : ''}${r.tags.length ? ` #${r.tags.join(' #')}` : ''}`
  })
  const vols     = computeVolumes(session.rows, sousGroupes, is)
  const volLines = sousGroupes.length === 0
    ? (() => {
        const e    = vols._all ?? { total: 0 }
        const ints = keys.filter(k => (e as Record<string, number>)[k])
          .map(k => `${labels[k]} ${fmtDist((e as Record<string, number>)[k])}`).join(' · ')
        return [`Volume total : ${fmtDist(e.total)}${ints ? '  ' + ints : ''}`]
      })()
    : sousGroupes.map(sg => {
        const e    = vols[sg.id] ?? { total: 0 }
        const ints = keys.filter(k => (e as Record<string, number>)[k])
          .map(k => `${labels[k]} ${fmtDist((e as Record<string, number>)[k])}`).join(' · ')
        return `${sg.nom} : ${fmtDist(e.total)}${ints ? '  ' + ints : ''}`
      })
  return [
    `Séance du ${formatFr(session.date)} — ${session.pool}`,
    session.theme ? `Thème : ${session.theme}` : '',
    '',
    ...rows,
    '',
    ...volLines,
    session.notes ? `\nNotes : ${session.notes}` : '',
  ].filter(Boolean).join('\n')
}

// ── Excel (OOXML / .xlsx via jszip) ───────────────────────────────────────────

function escXml(s: string): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

function colLetter(n: number): string {
  let s = '', i = n
  while (i >= 0) { s = String.fromCharCode(65 + (i % 26)) + s; i = Math.floor(i / 26) - 1 }
  return s
}

function worksheetXml(rows: (string | number)[][]): string {
  const rowsXml = rows.map((cells, ri) =>
    `<row r="${ri + 1}">${cells.map((cell, ci) => {
      const ref = colLetter(ci) + (ri + 1)
      return typeof cell === 'number'
        ? `<c r="${ref}"><v>${cell}</v></c>`
        : `<c r="${ref}" t="inlineStr"><is><t>${escXml(String(cell ?? ''))}</t></is></c>`
    }).join('')}</row>`
  ).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`
}

async function buildXlsx(sheets: { name: string; rows: (string | number)[][] }[]): Promise<Blob> {
  const JSZip = (await import('jszip')).default
  const zip   = new JSZip()
  const ns    = 'http://schemas.openxmlformats.org/package/2006/content-types'
  const odoc  = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

  zip.file('[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)

  zip.file('_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${odoc}/officeDocument" Target="xl/workbook.xml"/></Relationships>`)

  zip.file('xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`)

  zip.file('xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${odoc}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`)

  for (let i = 0; i < sheets.length; i++) {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, worksheetXml(sheets[i].rows))
  }

  return zip.generateAsync({
    type:     'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

export async function exportSessionsXlsx(
  sessions:        SeanceSession[],
  sousGroupes:     { id: string; nom: string }[],
  sousGroupeActif: { id: string; nom: string } | null,
  is:              IntSettings,
  filename:        string
): Promise<void> {
  const { keys, labels } = is

  const synthHeaders: (string | number)[] = [
    'Date', 'Nom', 'Thème', 'Bassin', 'Volume (m)',
    ...keys.map(k => labels[k] + ' (m)'),
    'Notes',
  ]
  const synthRows = sessions.map(s => {
    const entry = sousGroupeActif && s.volumes?.[sousGroupeActif.id]
      ? s.volumes[sousGroupeActif.id]
      : (s.volumes?._all ?? { total: s.volume || sessionVolume(s.rows) })
    return [
      s.date, s.name, s.theme, s.pool,
      entry.total,
      ...keys.map(k => (entry as Record<string, number>)[k] ?? 0),
      s.notes,
    ] as (string | number)[]
  })

  const detailHeaders: (string | number)[] = [
    'Date', 'Séance', 'Description', 'Tags', 'Distance (m)',
    ...keys.map(k => labels[k] + ' (m)'),
  ]
  const detailRows: (string | number)[][] = []
  for (const s of sessions) {
    for (const r of s.rows) {
      detailRows.push([
        s.date, s.name,
        r.desc.replace(/\n/g, ' / '),
        r.tags.join(', '),
        effectiveDist(r),
        ...keys.map(k => effectiveInt(r, k)),
      ])
    }
  }

  const blob = await buildXlsx([
    { name: 'Synthèse', rows: [synthHeaders, ...synthRows] },
    { name: 'Détail',   rows: [detailHeaders, ...detailRows] },
  ])
  const url = URL.createObjectURL(blob)
  const a   = document.createElement('a')
  a.href     = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// ── Styled single-session Excel ────────────────────────────────────────────────

type XCell = { v: string | number; s?: number }

// Style indices: 0=normal 1=bold 2=AEC1 3=AEC2 4=AEC3 5=ANC 6=ANP 7=AEP 8=wrapText+top 9=top
const STYLES_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="8"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF2176E8"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FF22C55E"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFE6AA00"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFEF4444"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFA855F7"/></font><font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFF97316"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="6" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'

function styledWorksheetXml(rows: XCell[][], colWidths?: number[]): string {
  const colsXml = colWidths?.length
    ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : ''
  const rowsXml = rows.map((cells, ri) =>
    `<row r="${ri + 1}">${cells.map((cell, ci) => {
      const ref = colLetter(ci) + (ri + 1)
      const s   = cell.s != null ? ` s="${cell.s}"` : ''
      return typeof cell.v === 'number'
        ? `<c r="${ref}"${s}><v>${cell.v}</v></c>`
        : `<c r="${ref}" t="inlineStr"${s}><is><t>${escXml(String(cell.v ?? ''))}</t></is></c>`
    }).join('')}</row>`
  ).join('')
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${colsXml}<sheetData>${rowsXml}</sheetData></worksheet>`
}

async function buildStyledXlsx(sheets: { name: string; rows: XCell[][]; colWidths?: number[] }[]): Promise<Blob> {
  const JSZip = (await import('jszip')).default
  const zip   = new JSZip()
  const ns    = 'http://schemas.openxmlformats.org/package/2006/content-types'
  const odoc  = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

  zip.file('[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)

  zip.file('_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${odoc}/officeDocument" Target="xl/workbook.xml"/></Relationships>`)

  zip.file('xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`)

  zip.file('xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="${odoc}/styles" Target="styles.xml"/>${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${odoc}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`)

  zip.file('xl/styles.xml', STYLES_XML)

  for (let i = 0; i < sheets.length; i++) {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, styledWorksheetXml(sheets[i].rows, sheets[i].colWidths))
  }

  return zip.generateAsync({
    type:     'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

export async function exportSingleSessionXlsx(
  session:     SeanceSession,
  groupeNom:   string,
  sousGroupes: { id: string; nom: string }[],
  is:          IntSettings,
  clubName:    string
): Promise<void> {
  const { keys, labels } = is
  const INT_FONT: Record<string, number> = { AEC1: 2, AEC2: 3, AEC3: 4, ANC: 5, ANP: 6, AEP: 7 }
  const c    = (v: string | number, s?: number): XCell => ({ v, s })
  const bold = (v: string | number): XCell => ({ v, s: 1 })
  const wrap = (v: string | number): XCell => ({ v, s: 8 })
  const top  = (v: string | number): XCell => ({ v, s: 9 })

  const rows: XCell[][] = []

  rows.push([bold('Club'),   c(clubName)])
  rows.push([bold('Groupe'), c(groupeNom)])
  rows.push([bold('Date'),   c(session.date)])
  rows.push([bold('Nom'),    c(session.name || '')])
  rows.push([bold('Thème'),  c(session.theme || '')])
  rows.push([bold('Bassin'), c(session.pool)])
  rows.push([bold('Unité'),  c(session.unit)])
  rows.push([])

  rows.push([
    bold('#'), bold('Description'), bold('Distance (m)'),
    ...keys.map(k => ({ v: labels[k] + ' (m)', s: INT_FONT[k] ?? 1 })),
    bold('Tags'),
  ])

  for (let i = 0; i < session.rows.length; i++) {
    const r = session.rows[i]
    rows.push([
      top(i + 1),
      wrap(r.desc),
      top(effectiveDist(r) || 0),
      ...keys.map(k => top(effectiveInt(r, k))),
      top(r.tags.join(', ')),
    ])
  }
  rows.push([])

  rows.push([bold('Volumes')])
  const vols = computeVolumes(session.rows, sousGroupes, is)
  if (sousGroupes.length === 0) {
    const e = vols._all ?? { total: 0 }
    rows.push([c('Total'), top(e.total), ...keys.map(k => top((e as Record<string, number>)[k] ?? 0))])
  } else {
    rows.push([bold('Groupe'), bold('Total (m)'), ...keys.map(k => ({ v: labels[k] + ' (m)', s: INT_FONT[k] ?? 1 }))])
    for (const sg of sousGroupes) {
      const e = vols[sg.id] ?? { total: 0 }
      rows.push([c(sg.nom), top(e.total), ...keys.map(k => top((e as Record<string, number>)[k] ?? 0))])
    }
  }

  if (session.notes) {
    rows.push([])
    rows.push([bold('Notes'), wrap(session.notes)])
  }

  const colWidths = [5, 50, 12, ...keys.map(() => 12), 20]
  const safeName  = (session.name || 'seance').replace(/[^\w\s-]/g, '').replace(/\s+/g, '_').slice(0, 40)
  const filename  = `Seance_${session.date}_${safeName}.xlsx`

  const blob = await buildStyledXlsx([{ name: 'Séance', rows, colWidths }])
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
