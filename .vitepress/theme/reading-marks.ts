import { spoken } from './book-ui'
import { nextTick, onBeforeUnmount, onMounted, shallowRef, type InjectionKey, type ShallowRef } from 'vue'
import { useRouter, withBase } from 'vitepress'
import type { mountReader } from './stream'
import settings from '../book-settings.json'
import { legacy, quotedRow, validPage, validQuote, type OldQuote } from './mark-legacy'

export type ReadingMark = {
  page: string
  title: string
  heading: string
  label: string
  piece: number
  file?: string
  child: number
  top: number
  section: boolean
  sectionRow?: string
  row?: string
  legacyRow?: boolean
  note?: string
  quote?: OldQuote
}
type Reader = ReturnType<typeof mountReader>
type Outline = [number, string, string][]
type ShelfTools = {
  last: ShallowRef<ReadingMark | undefined>
  marks: ShallowRef<ReadingMark[]>
  open: () => void
  visit: (mark: ReadingMark) => void
  clear: () => void
}
export const shelfTools: InjectionKey<ShelfTools> = Symbol('shelfTools')

const progressKey = settings.slug + ':progress:v1'
const marksKey = settings.slug + ':marks:v1'
export const valid = (m: ReadingMark) => m && validPage(m.page) &&
  [m.title, m.heading, m.label].every(s => typeof s === 'string' && s.length <= 1024) &&
  (m.note === undefined || typeof m.note === 'string' && m.note.length <= 4000) &&
  (m.row === undefined || typeof m.row === 'string' && /^b\d{1,7}$/.test(m.row)) &&
  (m.sectionRow === undefined || typeof m.sectionRow === 'string' && /^b\d{1,7}$/.test(m.sectionRow)) &&
  (m.quote === undefined || validQuote(m.quote)) &&
  [m.piece, m.child].every(i => Number.isSafeInteger(i) && i >= 0) &&
  (m.file === undefined || typeof m.file === 'string' && /^[0-9a-f]{24}\.txt$/.test(m.file)) &&
  Number.isFinite(m.top) && typeof m.section === 'boolean'

export function markId(m: ReadingMark) {
  if (m.quote) return JSON.stringify([m.page, m.quote.kind, m.quote.index, m.label])
  return m.page + (m.section ? '#' + (m.sectionRow || m.heading) : m.row ? '/' + m.row : '/' + m.piece + '/' + m.child)
}

function excerpt(el: Element, heading?: string) {
  // KaTeX emits visual spans as well as a second, spoken copy. A flattened
  // concatenation of both is a poor label for a bookmark.
  const kind = el.matches('.katex-block, .katex-display, .book-equation, [data-kind="formula"]') ? spoken('公式','Formula')
    : el.matches('pre, .book-code, [data-kind="pre"], [data-kind="code"]') ? spoken('代码','Code')
    : el.matches('table, .book-table, [data-kind="table"]') ? spoken('表格','Table') : ''
  if (kind) return heading ? heading + ' · ' + kind : kind
  const language = document.documentElement.dataset.bookLanguage === 'en' ? 'en' : 'zh-CN'
  const source = el.querySelector(':scope > [lang="' + language + '"]') ||
    el.querySelector(':scope > .book-both, :scope > [lang]') || el
  const copy = source.cloneNode(true) as Element
  copy.querySelectorAll('.katex-mathml, .header-anchor, .taocp-ans-link, svg,button').forEach(n => n.remove())
  const text = copy.textContent?.replace(/[\u200b\s]+/g, ' ').trim() || el.querySelector('img')?.alt || ''
  return text.length > 44 ? text.slice(0, 44) + '…' : text
}

// Only old quotation-based bookmarks need to examine the entire chapter.
// Give up instead of scrolling the reader back after they have moved on.
async function findQuote(root: HTMLElement, mark: ReadingMark, signal: AbortSignal) {
  if (root.querySelector('.book-pending')) {
    await new Promise<void>(resolve => {
      const observer = new MutationObserver(() => {
        if (!root.querySelector('.book-pending:not(.book-failed)')) finish()
      })
      const timer = window.setTimeout(finish, 12000)
      function finish() {
        observer.disconnect()
        clearTimeout(timer)
        signal.removeEventListener('abort', finish)
        resolve()
      }
      signal.addEventListener('abort', finish, { once: true })
      observer.observe(root, { subtree: true, attributes: true, attributeFilter: ['class'] })
      window.dispatchEvent(new Event('book:all'))
    })
  }
  if (!signal.aborted && !root.querySelector('.book-pending')) return quotedRow(root, mark)
}

// A reading block is a complete paragraph, figure, list or typeset display.
// Find it by geometry even when the settings dialog obscures the text.
function atLine(parent: Element, y: number) {
  const nodes = parent.children
  let lo = 0, hi = nodes.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (nodes[mid].getBoundingClientRect().bottom <= y) lo = mid + 1
    else hi = mid
  }
  return nodes[Math.min(lo, nodes.length - 1)] as HTMLElement | undefined
}

export function useReadingMarks(close: () => void) {
  const router = useRouter()
  const last = shallowRef<ReadingMark>()
  const marks = shallowRef<ReadingMark[]>([])
  const temporary = shallowRef(false)
  let reader: Reader | undefined
  let article: HTMLElement | undefined
  let pending: AbortController | undefined
  let previous: string | null = null
  let unsaved = false
  let damaged = false
  let capture: ((section?: boolean, selection?: boolean) => ReadingMark | undefined) | undefined
  let timer = 0
  let dirty = false

  function sync(event?: StorageEvent) {
    const key = event?.key
    if (!key || key === progressKey) {
      try {
        const raw = localStorage.getItem(progressKey)
        const spot = raw === null ? legacy(withBase('/'), true)[0] : JSON.parse(raw)
        last.value = valid(spot) ? spot : undefined
      } catch { temporary.value = true }
    }
    if ((!key || key === marksKey) && !unsaved) {
      try {
        previous = localStorage.getItem(marksKey)
        const list = previous === null ? legacy(withBase('/'), false) : JSON.parse(previous)
        damaged = !Array.isArray(list) || !list.every(valid)
        if (damaged) temporary.value = true
        marks.value = Array.isArray(list) ? list.filter(valid) : []
      } catch { damaged = temporary.value = true }
    }
  }
  function writeProgress(spot: ReadingMark | null) {
    try { localStorage.setItem(progressKey, JSON.stringify(spot)) } catch { temporary.value = true }
  }
  function commit(list: ReadingMark[], strict=false) {
    try {
      if (damaged) throw Error('Unreadable local records')
      // A storage event from another tab may still be in the queue.
      if (localStorage.getItem(marksKey) !== previous ||
          (strict && previous === null && JSON.stringify(legacy(withBase('/'), false).filter(valid)) !== JSON.stringify(marks.value))) {
        sync()
        return false
      }
      const packed = JSON.stringify(list)
      localStorage.setItem(marksKey, packed)
      previous = packed
      unsaved = false
    } catch {
      if (strict) return false
      unsaved = temporary.value = true
    }
    marks.value = list
    return true
  }
  function importMarks(old: ReadingMark[], next: ReadingMark[]) {
    return old===marks.value && !damaged && !unsaved && next.every(valid) && commit(next,true)
  }
  function clear() {
    dirty = false
    clearTimeout(timer)
    last.value = undefined
    writeProgress(null)
  }
  function toggle(mark: ReadingMark) {
    if (!valid(mark)) return false
    const id = markId(mark)
    const current = marks.value.find(m => markId(m) === id)
    if (current?.note && !window.confirm(spoken('移除这条书签及其笔记？','Remove this bookmark and its note?'))) return false
    return commit(current ? marks.value.filter(m => markId(m) !== id) : [mark, ...marks.value])
  }
  function saveNote(mark: ReadingMark, note: string) {
    if (!valid(mark) || typeof note !== 'string' || note.length > 4000) return false
    const id = markId(mark)
    const current = marks.value.find(m => markId(m) === id)
    if ((current?.note || '') !== (mark.note || '')) return false
    return commit(current ? marks.value.map(m => m === current ? { ...m, note } : m)
      : [{ ...mark, note }, ...marks.value])
  }
  function save() {
    if (!dirty || pending || reader?.seeking() || document.querySelector('.reading-panel[open]')) return
    const spot = capture?.()
    if (!spot || !valid(spot)) return
    // On narrow screens readers often scroll to the top just to reach
    // the site title. Keep the paragraph they left, not the navigation.
    if (!scrollY && last.value?.page === spot.page) return
    dirty = false
    last.value = spot
    writeProgress(spot)
  }
  function later(delay = 350) {
    dirty = true
    clearTimeout(timer)
    timer = window.setTimeout(save, delay)
  }
  function attach(root: HTMLElement, stream: Reader, title: string, outline: Outline) {
    reader = stream
    article = root
    const page = root.dataset.reading!
    const pathname = location.pathname
    const headings = new Map(outline.map(([, id, name]) => [id, name]))
    const sections = new Map<HTMLElement, string>()
    const sectionRows = new Map<string, string>()
    const rowHeadings = new Map<string, string>()
    let previous = ''
    // Include headings in unloaded parts without fetching their content.
    for (const part of root.children as HTMLCollectionOf<HTMLElement>) {
      sections.set(part, previous)
      const ids: string[] = part.dataset.bookPart ? JSON.parse(part.dataset.bookPart)[2]
        : Array.from(part.querySelectorAll('[id]'), el => el.id)
      let row = ''
      for (const id of ids) {
        if (/^b\d+$/.test(id)) row = id
        if (!headings.has(id)) continue
        if (row) {
          sectionRows.set(id, row)
          // Both languages can have their own heading ID in a single row.
          if (!rowHeadings.has(row)) rowHeadings.set(row, id)
          previous = rowHeadings.get(row)!
        } else previous = id
      }
    }
    capture = (section = false, selection = false) => {
      if (!root.isConnected || pathname !== location.pathname || stream.seeking()) return
      const line = Math.min(innerHeight * .46, 168)
      const range = selection && window.getSelection()
      const anchor = range && range.anchorNode
      const selected = anchor && !range.isCollapsed &&
        (anchor instanceof Element ? anchor : anchor.parentElement)?.closest<HTMLElement>('.book-part > *')
      const block = selected && root.contains(selected) ? selected : undefined
      const part = block?.parentElement || atLine(root, line)
      if (!part || part.classList.contains('book-pending')) return
      let node = block || atLine(part, line)
      while (node?.matches('.book-anchor')) node = node.nextElementSibling as HTMLElement | undefined
      if (!node) return
      const child = Array.prototype.indexOf.call(part.children, node)
      let heading = sections.get(part) || ''
      for (let i = child; i >= 0; i--) {
        const id = part.children[i].id
        if (rowHeadings.has(id)) { heading = rowHeadings.get(id)!; break }
        if (headings.has(id)) { heading = id; break }
      }
      const group=sectionRows.get(heading)
      const actual=group && document.getElementById(group)
      if (actual && root.contains(actual)) {
        const visible=Array.from(actual.querySelectorAll<HTMLElement>('h2[id],h3[id]')).find(h=>h.getClientRects().length>0 && headings.has(h.id))
        if(visible) heading=visible.id
      }
      const label = section ? headings.get(heading) || spoken('本节开头','Start of section') : excerpt(node, headings.get(heading)) || headings.get(heading) || spoken('正文','Text')
      return {
        page, title, heading, label, piece: Number(part.dataset.piece || 0), child, file: part.dataset.bookFile,
        row: /^b\d+$/.test(node.id) ? node.id : undefined,
        sectionRow: section ? sectionRows.get(heading) || 'b0' : undefined,
        top: selection ? 148 : node.getBoundingClientRect().top, section
      }
    }
    const events = new AbortController()
    const { signal } = events
    // OSTEP uses a nested index.md for every chapter.
    if (page !== 'zh/index.md' && page !== 'en/index.md') {
      later(2000)
      window.addEventListener('scroll', () => later(), { passive: true, signal })
      window.addEventListener('pagehide', save, { signal })
      window.addEventListener('pointerdown', save, { capture: true, signal })
      window.addEventListener('keydown', e => { if (e.key === 'Enter') save() }, { capture: true, signal })
      document.addEventListener('visibilitychange', () => { if (document.hidden) save() }, { signal })
    }
    return () => {
      events.abort()
      clearTimeout(timer)
      dirty = false
      pending?.abort()
      article = reader = capture = undefined
      stream.dispose()
    }
  }
  async function visit(mark: ReadingMark) {
    if (!valid(mark)) return
    const route = mark.page.replace(/\/index\.md$/, '/').replace(/\.md$/, '.html')
    const path = withBase('/' + route.split('/').map(encodeURIComponent).join('/'))
    const url = new URL(path, location.href)
    if (url.origin !== location.origin || !url.pathname.startsWith(withBase('/'))) return
    pending?.abort()
    close()
    const here = () => {
      try { return decodeURIComponent(location.pathname) === decodeURIComponent(url.pathname) && !location.hash }
      catch { return false }
    }
    if (!here()) await router.go(path)
    await nextTick()
    if (!here() || !reader || article?.dataset.reading !== mark.page) return
    const stream = reader, root = article
    const task = pending = new AbortController()
    const { signal } = task
    for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate', 'hashchange']) {
      window.addEventListener(event, () => task.abort(), { signal, passive: true })
    }
    try {
      // Hash-site marks refer to stable row IDs. Old Markdown quotations
      // need a text match first. Otherwise use the nearest known heading.
      if (mark.quote) {
        const row = await findQuote(root, mark, signal)
        if (signal.aborted) return
        if (row?.id) {
          const top = 148 - row.getBoundingClientRect().height * mark.quote.offset
          return await stream.seek(atRow(mark, row, top))
        }
        return await stream.seek({ ...mark, section: true })
      }
      if (mark.legacyRow && !mark.section && mark.row) {
        let row = document.getElementById(mark.row)
        if (!row || !root.contains(row)) {
          await stream.seek({ ...mark, heading: mark.row, section: true })
          if (signal.aborted) return
          row = document.getElementById(mark.row)
        }
        if (row && root.contains(row)) return await stream.seek(atRow(mark, row, mark.top))
      }
      if (mark.section && mark.sectionRow) {
        // The heading itself can be hidden by a language switch. The aligned
        // row still occupies the same place in both reading modes.
        return await stream.seek({ ...mark, heading: mark.sectionRow })
      }
      await stream.seek(mark.legacyRow ? { ...mark, section: true } : mark)
    } finally {
      task.abort()
      if (pending === task) pending = undefined
    }
  }
  function atRow(mark: ReadingMark, row: HTMLElement, top: number): ReadingMark {
    const part = row.parentElement!
    return { ...mark, heading: row.id, piece: Number(part.dataset.piece || 0),
      child: Array.prototype.indexOf.call(part.children, row), file: part.dataset.bookFile, top }
  }
  onMounted(() => {
    sync()
    window.addEventListener('storage', sync)
  })
  onBeforeUnmount(() => window.removeEventListener('storage', sync))
  return { last, marks, temporary, importMarks, clear, toggle, saveNote, attach, visit, snapshot: (section: boolean) => capture?.(section, true) }
}
