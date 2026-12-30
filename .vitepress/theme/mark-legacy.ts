import settings from '../book-settings.json'
import type { ReadingMark } from './reading-marks'

const slug = settings.slug
const family = new Map([
  ['clrs-4e', 'clrs'], ['computer-networking-9e', 'net'], ['discrete-math-8e', 'dm']
]).get(slug)

// Source names are relative Markdown paths, never URL input. No catalogue
// or article is downloaded to show the reader's own bookmarks on the shelf.
export function validPage(page: unknown): page is string {
  if (typeof page !== 'string' || page.length > 1024 || !page.endsWith('.md') ||
      /[\\:%?#\u0000-\u001f\u007f]/.test(page) ||
      page.split('/').some(s => !s || s.startsWith('.') || s !== s.trim())) return false
  try { encodeURIComponent(page) } catch { return false }
  if (family) return page.startsWith('read/' + family + '-') && /^read\/[\w-]+\.md$/.test(page)
  return true
}

const index = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000
const text = (t: unknown, max: number): t is string => typeof t === 'string' && t.length <= max
const kinds = ['figure', 'table', 'formula', 'code', 'text', 'place']
export type OldQuote = { index: number; kind: string; offset: number }
export const validQuote = (q: OldQuote) => !!q && index(q.index) && kinds.includes(q.kind) &&
  Number.isFinite(q.offset) && q.offset >= 0 && q.offset <= 1

// Accept old links only within this very deployment. Decode once, then check
// the source path again. Never navigate to a URL obtained from storage.
function localLink(raw: unknown, base: string) {
  if (!text(raw, 4096) || /[\\\u0000-\u001f\u007f]/.test(raw) || raw.startsWith('//')) return
  try {
    const url = new URL(raw, location.origin + base)
    if (url.origin !== location.origin || url.username || url.password || !url.pathname.startsWith(base)) return
    const path = decodeURIComponent(url.pathname.slice(base.length))
    const hash = decodeURIComponent(url.hash.slice(1))
    if (family) {
      if (!['', 'index.html', '双语书架.html'].includes(path)) return
      const match = /^read\/([\w-]+)(?:\/(\d+))?$/.exec(hash)
      if (match) return { page: 'read/' + match[1] + '.md', heading: 'b' + Number(match[2] || 0) }
    } else {
      const page = path.endsWith('/') ? path + 'index.md' : path.replace(/\.(?:html|md)$/, '') + '.md'
      if (validPage(page) && hash.length <= 1024) return { page, heading: hash }
    }
  } catch { /* A malformed old link must not hide the other records. */ }
}

export function hashMark(item: any, base: string): ReadingMark | undefined {
  if (!item) return
  const link = localLink(typeof item === 'string' ? item : item.url || item.href, base)
  const page = text(item.sid, 256) ? 'read/' + item.sid + '.md' : link?.page
  const i = item.i ?? Number(link?.heading.slice(1))
  if (!validPage(page) || !index(i) || !text(item.note ?? '', 4000)) return
  const row = 'b' + i
  const title = text(item.title, 512) && item.title || page.slice(5, -3)
  const label = text(item.label, 120) && item.label || '第 ' + (i + 1) + ' 段'
  return { page, title, label, note: item.note || '', row, heading: row, legacyRow: true,
    section: item.section === true, piece: 0, child: 0,
    top: Number.isFinite(item.offset) ? item.offset : 148 }
}

export function sourceMark(item: any, base: string, place: boolean): ReadingMark | undefined {
  if (!item) return
  const source = place ? item.file : item.page
  const link = validPage(source) ? { page: source, heading: '' } : localLink(item.url || item.href || source, base)
  if (!link || !validPage(link.page) || !text(item.title, 512) || !text(item.memo ?? '', 4000)) return
  const heading = place && text(item.id, 1024) ? item.id : link.heading
  const label = place ? item.text : item.quote
  const quote = { index: item.index, kind: place ? 'place' : item.kind || 'text', offset: item.offset ?? 0 }
  if (!validQuote(quote) || !text(label, 180) || (!place && !label.trim())) return
  return { page: link.page, title: item.title || link.page, label: label || item.title, heading,
    section: false, piece: 0, child: 0, top: 148, note: item.memo || '', quote }
}

// Both previous formats remain read-only. Once a user changes a collection,
// the new key (including [] or null) wins, so deletions cannot resurrect data.
export function legacy(base: string, place: boolean): ReadingMark[] {
  const read = (key: string) => {
    const raw = localStorage.getItem(key)
    if (raw) try { return JSON.parse(raw) } catch { /* Ignore this record only. */ }
  }
  const result: ReadingMark[] = []
  if (!family) {
    const title = (settings as { legacyTitle?: string }).legacyTitle || settings.title
    const book = JSON.stringify([base, title])
    const data = read((place ? 'reading-place:v1:' : 'reading-notes:v1:') + book)
    if (!place && (data?.version !== 1 || data.book !== book || !Array.isArray(data.marks))) return []
    for (const item of place ? [data] : data.marks) {
      const mark = sourceMark(item, base, place)
      if (mark) result.push(mark)
    }
    return result
  }

  const key = 'epower:cs-library:1:' + base
  const data = read(key)
  if (place) {
    const current = hashMark(data?.recent?.[family], base) || hashMark(data?.last, base) ||
      hashMark(data?.spots?.[family], base)
    return current ? [current] : []
  }
  const prefix = key + ':notes:' + family + ':'
  const records = new Map<string, { mark: ReadingMark; updated: number }>()
  function add(item: any, expected?: string) {
    const mark = hashMark(item, base)
    if (!mark) return
    const id = mark.page.slice(5, -3) + ':' + (mark.section ? 's' : '') + mark.row!.slice(1)
    if (expected !== undefined && expected !== id) return
    const updated = Number.isFinite(item.updated) ? item.updated : 0
    if (updated >= (records.get(id)?.updated ?? 0)) records.set(id, { mark, updated })
  }
  // The old site stopped reading its bundle after completing its own migration.
  if (localStorage.getItem(prefix + 'migrated') !== '1') {
    for (const item of Object.values(data?.marks || {})) add(item)
  }
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i)
    if (name?.startsWith(prefix) && name !== prefix + 'migrated') add(read(name), name.slice(prefix.length))
  }
  return [...records.values()].sort((a, b) => b.updated - a.updated).map(r => r.mark)
}

// Old indices counted single-language paragraphs, formulas and tables
// separately. They are not indices into the new aligned rows.
export function quotedRow(root: HTMLElement, mark: ReadingMark) {
  const q = mark.quote!
  const language = root.dataset.lang==='und' ? 'und' :
    (root.dataset.lang ? root.dataset.lang==='en' : mark.page.startsWith('en/')) ? 'en' : 'zh-CN'
  const selector: Record<string, string> = {
    text: 'p', formula: '.katex-display', code: 'pre', table: 'table', figure: 'figure,p',
    place: 'h1,h2,h3,h4,h5,h6,p,pre,figure,table,.katex-display'
  }
  const found = new Set<HTMLElement>()
  const short = (s?: string | null) => s?.replace(/\s+/g, ' ').trim().slice(0, q.kind === 'place' ? 96 : 180)
  for (const el of root.querySelectorAll<HTMLElement>(selector[q.kind])) {
    const row = el.closest<HTMLElement>('.book-row')
    if (!row || el.closest('.footnotes,.book-margin-note,.custom-block-title')) continue
    const pane = el.closest<HTMLElement>('.book-row > [lang]')
    if (pane && row.contains(pane) && pane.lang !== language) continue
    const image = el.querySelector('img')
    const labels = [short(el.textContent)]
    if (q.kind === 'figure' || q.kind === 'place') {
      if (q.kind === 'figure' && !image && !el.matches('figure')) continue
      labels.push(short(el.querySelector('figcaption')?.textContent), short(image?.alt),
        short(image?.getAttribute('src')), short(image?.getAttribute('src')?.split('/').pop()))
    }
    if (q.kind === 'formula' || q.kind === 'place') labels.push(short(el.querySelector('annotation')?.textContent))
    if (q.kind === 'table') labels.push(short(el.querySelector('caption')?.textContent))
    if (labels.includes(mark.label)) found.add(row)
    if (found.size > 1) return
  }
  return found.values().next().value as HTMLElement | undefined
}
