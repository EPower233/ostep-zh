import { spoken } from './book-ui'
import { withBase } from 'vitepress'
import { mountTables } from './tables'
import { parallelMeasure } from './parallel-measure'
import { positions } from './reading-position'
import type { ReadingMark } from './reading-marks'

type Piece = { element: HTMLElement; file: string; ids: string[]; task?: Promise<boolean> }
type Progress = (remaining: number, busy: boolean, error: boolean) => void
const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()))

function fragment() {
  try {
    return decodeURIComponent(location.hash.slice(1))
  } catch {
    return ''
  }
}

// The reader gets HTML only from its own static build. The content hash in the
// route module rejects stale files (including a host's catch-all error page).
async function read(piece: Piece, signal: AbortSignal) {
  if (!/^[a-f0-9]{24}\.txt$/.test(piece.file)) throw Error('Invalid reading block')
  const response = await fetch(withBase('/reading/' + piece.file), {
    mode: 'same-origin',
    redirect: 'error',
    signal,
  })
  if (!response.ok) throw Error('Reading block unavailable')
  const bytes = await response.arrayBuffer()
  if (crypto.subtle) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    const key = Array.from(digest.slice(0, 12), (value) => value.toString(16).padStart(2, '0')).join('')
    if (piece.file !== key + '.txt') throw Error('Reading block changed')
  }
  const template = document.createElement('template')
  const html = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  if (!html.trim() || /<(?:!doctype|html|script|iframe)\b/i.test(html))
    throw Error('Unexpected reading block')
  template.innerHTML = html
  const actual = template.content.querySelectorAll('[id]')
  if (actual.length !== piece.ids.length || piece.ids.some((id, n) => id !== actual[n].id)) {
    throw Error('Reading anchors changed')
  }
  return template.content
}

// Keep only scalar measurements when leaving a chapter. On Back, the browser's
// saved scroll position still corresponds to the same area of the book.
const measurements = new Map<string, Map<string, number>>()
function remember(root: HTMLElement) {
  const key = root.dataset.reading + '/' + root.clientWidth + '/' + getComputedStyle(root).fontSize
  if (measurements.size >= 12 && !measurements.has(key))
    measurements.delete(measurements.keys().next().value!)
  const sizes = measurements.get(key) || new Map<string, number>()
  measurements.set(key, sizes)
  return sizes
}

export function mountReader(root: HTMLElement, refresh: () => void, progress: Progress) {
  const events = new AbortController()
  const { signal } = events
  const pairs = parallelMeasure(root,signal)
  const disposeTables = [mountTables(root)]
  const pieces = new Map<HTMLElement, Piece>()
  const targets = new Map<string, Piece>()
  let sequence = 0
  let loadingAll = false
  let seeking = false
  const restore = positions(root, signal, () => seeking)
  let changed = 0
  let sizes = remember(root)
  let prevWidth = root.clientWidth
  let prevFont = getComputedStyle(root).fontSize
  const active = () => !signal.aborted && root.isConnected

  function update() {
    if (!active()) return
    progress(pieces.size, loadingAll, !!root.querySelector('.book-failed'))
    if (changed) return
    changed = requestAnimationFrame(() => {
      changed = 0
      if (active()) refresh()
    })
  }

  function setEstimates() {
    for (const [el, piece] of pieces) {
      const saved = sizes.get(piece.file)
      if (saved) el.style.setProperty('--book-saved', saved + 'px')
      else el.style.removeProperty('--book-saved')
    }
  }

  const resize = new ResizeObserver((entries) => {
    if (!active()) return
    const w = root.clientWidth
    const font = getComputedStyle(root).fontSize
    if (w !== prevWidth || font !== prevFont) {
      prevWidth = w
      prevFont = font
      pairs.recheck()
      sizes = remember(root)
      setEstimates()
    }
    for (const item of entries) {
      const file = (item.target as HTMLElement).dataset.bookFile
      if (file && item.contentRect.height > 0) sizes.set(file, item.contentRect.height)
    }
  })

  const nearby = new IntersectionObserver(
    (entries) => {
      for (const item of entries) {
        const piece = pieces.get(item.target as HTMLElement)
        if (active() && item.isIntersecting && piece && !piece.element.classList.contains('book-failed')) {
          void load(piece)
        }
      }
    },
    { rootMargin: '1200px 0px' }
  )
  function observe(retry = false) {
    for (const element of pieces.keys()) {
      if (retry) element.classList.remove('book-failed')
      if (!element.classList.contains('book-failed')) nearby.observe(element)
    }
  }

  async function insert(piece: Piece) {
    const el = piece.element
    const link = el.querySelector<HTMLAnchorElement>('.book-load')!
    nearby.unobserve(el)
    el.classList.remove('book-failed')
    el.setAttribute('aria-busy', 'true')
    link.textContent = spoken('正在载入…','Loading…')
    try {
      const content = await read(piece, signal)
      if (!active() || !el.isConnected) return false
      // Inserting content above a deep link must not displace the current
      // line. Account for browser scroll anchoring before applying any delta.
      const next =
        el.getBoundingClientRect().bottom <= Math.max(165, innerHeight * 0.5) ? el.nextElementSibling : null
      const top = next?.getBoundingClientRect().top
      const focus = document.activeElement === link
      el.replaceChildren(content)
      el.classList.remove('book-pending')
      el.removeAttribute('aria-busy')
      el.removeAttribute('style')
      el.removeAttribute('data-book-part')
      el.dataset.bookFile = piece.file
      pieces.delete(el)
      for (const id of piece.ids) targets.delete(id)
      pairs.add(el)
      disposeTables.push(mountTables(el))
      resize.observe(el)
      if (next && top !== undefined) {
        const drift = next.getBoundingClientRect().top - top
        if (Math.abs(drift) > 1) window.scrollBy({ top: drift, behavior: 'instant' })
      }
      if (focus) {
        el.tabIndex = -1
        el.focus({ preventScroll: true })
      }
      return true
    } catch {
      if (!active()) return false
      el.classList.add('book-failed')
      el.removeAttribute('aria-busy')
      link.textContent = spoken('载入失败，点此重试','Unable to load. Try again')
      if (!link.nextElementSibling) {
        const full = document.createElement('a')
        const id = piece.ids.includes(fragment()) ? fragment() : piece.ids[0]
        full.href = link.href + (id ? '#' + encodeURIComponent(id) : '')
        full.target = '_self'
        full.textContent = spoken('打开完整章节','Open full section')
        link.after(full)
      }
      return false
    } finally {
      piece.task = undefined
      update()
    }
  }

  function load(piece: Piece) {
    return (piece.task ??= insert(piece))
  }
  async function all() {
    if (!active() || loadingAll || !pieces.size) return
    loadingAll = true
    update()
    const queue = [...pieces.values()]
    const worker = async () => {
      while (queue.length && active()) {
        const part = queue.shift()!
        if (pieces.has(part.element)) await load(part)
      }
    }
    await Promise.all(Array.from({ length: Math.min(queue.length, 4) }, worker))
    loadingAll = false
    update()
  }

  async function jump(resume = false, mark?: ReadingMark) {
    const hash = fragment()
    const id = mark?.heading || hash
    const ticket = ++sequence
    let saved: { element: HTMLElement; spot: { child: number; top: number } } | undefined =
      resume ? restore() : undefined
    if (mark && !mark.section) {
      const element = root.querySelector<HTMLElement>(`[data-piece="${mark.piece}"]`)
      // A revised edition can move a paragraph to another part. In that
      // case use its section heading, never an unrelated paragraph.
      if (element && mark.file === (element.dataset.bookFile || pieces.get(element)?.file))
        saved = { element, spot: mark }
    }
    const piece = saved ? pieces.get(saved.element) : targets.get(id)
    // A network-error reload can retain only an obsolete absolute scrollY.
    // Without an actual text block the link's fragment is the reliable target.
    const targeted=id && document.getElementById(id)
    const needsRow=targeted instanceof Element && root.contains(targeted) &&
      (!targeted.getClientRects().length || !!targeted.closest('details:not([open])'))
    if (!saved && !piece && !mark && !needsRow) {
      seeking = false
      if (active()) observe()
      return
    }
    const valid = () => active() && sequence === ticket && fragment() === hash
    seeking = true
    nearby.disconnect()
    const loaded = !piece || (await load(piece))
    if (!valid()) return
    let element = !loaded
      ? piece!.element.querySelector('.book-load')
      : saved
        ? saved.element.children[saved.spot.child] || saved.element
        : document.getElementById(id) || (mark ? root.querySelector('.book-row') : null)
    if (element && root.contains(element)) {
      for (let el=element.parentElement;el && el!==root;el=el.parentElement)
        if (el instanceof HTMLDetailsElement) el.open=true
    }
    if (element && !element.getClientRects().length) element=element.closest('.book-row') || element
    if (element && root.contains(element)) {
      const align = () => {
        if (saved && loaded) {
          const rect = element.getBoundingClientRect()
          const top = mark ? Math.max(Math.min(140, innerHeight * .4) - rect.height, Math.min(mark.top, innerHeight * .46)) : saved.spot.top
          const drift = rect.top - top
          if (Math.abs(drift) > 0.75) window.scrollBy({ top: drift, behavior: 'instant' })
        } else element.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
      // VitePress performs its own initial scroll on the next frame. Wait for
      // actual text metrics and the table observer before resolving a new ID.
      await frame()
      await document.fonts.ready
      if (!valid()) return
      align()
      await frame()
      await frame()
      if (!valid()) return
      const y = element.getBoundingClientRect().top
      if (saved || y < 60 || y > 165) align()
    }
    if (valid()) {
      seeking = false
      observe()
      update()
    }
  }

  for (const element of root.querySelectorAll<HTMLElement>('[data-book-part]')) {
    const [, file, ids] = JSON.parse(element.dataset.bookPart!)
    const piece = { element, file, ids }
    pieces.set(element, piece)
    for (const id of ids) targets.set(id, piece)
    element.querySelector('.book-load')!.textContent = spoken('载入下文','Load more')
  }
  if (pieces.size) window.addEventListener('book-ui-change', ()=>{
    for (const el of pieces.keys()) {
      const link = el.querySelector('.book-load')
      if (!link) continue
      link.textContent = el.hasAttribute('aria-busy') ? spoken('正在载入…','Loading…')
        : el.classList.contains('book-failed') ? spoken('载入失败，点此重试','Unable to load. Try again') : spoken('载入下文','Load more')
      if (link.nextElementSibling) link.nextElementSibling.textContent = spoken('打开完整章节','Open full section')
    }
  },{signal})
  if (!pieces.size) window.addEventListener('hashchange',()=>void jump(),{signal})
  if (pieces.size) {
    setEstimates()
    resize.observe(root)
    root.dataset.stream = 'ready'
    window.addEventListener(
      'hashchange',
      () => {
        void jump(!!history.state?.bookSpot)
      },
      { signal }
    )
    window.addEventListener(
      'popstate',
      () => {
        void jump(true)
      },
      { signal }
    )
    window.addEventListener(
      'online',
      () => {
        const target = targets.get(fragment())?.element
        const rect = target?.getBoundingClientRect()
        const retryJump =
          target?.classList.contains('book-failed') && rect && rect.top < innerHeight && rect.bottom > 0
        observe(true)
        if (retryJump) void jump()
      },
      { signal }
    )
    window.addEventListener('book:all', all, { signal })
    window.addEventListener(
      'keydown',
      (e) => {
        if ((!e.ctrlKey && !e.metaKey) || e.altKey || e.defaultPrevented || !pieces.size) return
        if (e.key.toLowerCase() === 'f') void all()
        if (e.key.toLowerCase() === 'p') {
          e.preventDefault()
          void all().then(async () => {
            if (!active()) return
            if (pieces.size) {
              root.querySelector<HTMLElement>('.book-failed .book-load')?.focus()
              return
            }
            await document.fonts.ready
            if (active()) window.print()
          })
        }
      },
      { signal }
    )
    root.addEventListener(
      'click',
      (event) => {
        const link = event.target instanceof Element && event.target.closest('.book-load')
        if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return
        const part = pieces.get(link.closest('section')!)
        if (!part) return
        event.preventDefault()
        if (targets.get(fragment()) === part) void jump()
        else void load(part)
      },
      { signal }
    )
    // A second click on the current fragment does not emit hashchange.
    window.addEventListener(
      'click',
      (event) => {
        const link = event.target instanceof Element && event.target.closest('a[href]')
        if (
          link instanceof HTMLAnchorElement &&
          link.href === location.href &&
          targets.has(fragment()) &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          !event.button
        ) {
          void jump()
        }
      },
      { signal }
    )
  }
  void jump(true)
  update()
  function dispose() {
    events.abort()
    resize.disconnect()
    nearby.disconnect()
    cancelAnimationFrame(changed)
    for (const fn of disposeTables) fn()
    pieces.clear()
    targets.clear()
  }
  return { dispose, seeking: () => seeking, seek: (mark: ReadingMark) => jump(false, mark) }
}
