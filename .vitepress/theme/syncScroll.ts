export interface NamedLandmark { id: string; zh: string; en: string }
export interface Alignment {
  landmarks: NamedLandmark[]
  fragments: Record<string, string>
}
type Language = 'zh' | 'en'
type AnchorPair = { yL: number; yR: number }
const HEADINGS = 'h1,h2,h3,h4,h5,h6'
const READING_INSET = 12

export function hashFor(id: string) {
  return '#' + encodeURIComponent(id).replace(/\*/g, '%2A')
}

function labelKey(text: string) {
  return text.normalize('NFC').replace(/\u200b/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
}

function anchorLabel(el: HTMLElement) {
  let label: Element | null = el
  if (el.tagName === 'LI') {
    label = el.querySelector(':scope > a:first-child, :scope > strong:first-child, :scope > p:first-child > a:first-child, :scope > p:first-child > strong:first-child')
  } else if (el.classList.contains('github-alert')) {
    label = el.querySelector(':scope > .custom-block-title')
  }
  return labelKey(label?.textContent ?? '')
}

// Keep the original ID for matching and for links copied from the peer page.
// Its live DOM IDs must never steal the primary article's hash or SVG references.
export function isolatePeerIds(root: HTMLElement) {
  const ids = new Map<string, string>()
  const taken = new Set<string>()
  for (const el of root.querySelectorAll<HTMLElement>('[id]')) {
    if (!el.id) continue
    let id = 'bilingual-peer-' + el.id
    while (document.getElementById(id) || taken.has(id)) id = '_' + id
    taken.add(id)
    if (!ids.has(el.id)) ids.set(el.id, id)
    el.dataset.bilingualId = el.id
    el.id = id
  }
  for (const el of root.querySelectorAll('*')) {
    for (const attr of Array.from(el.attributes)) {
      if (/^(for|headers|aria-labelledby|aria-describedby|aria-controls|aria-owns)$/.test(attr.name)) {
        attr.value = attr.value.split(/\s+/).map(id => ids.get(id) ?? id).join(' ')
      } else if (el.localName !== 'a' && /^(href|xlink:href)$/.test(attr.name) && attr.value.startsWith('#')) {
        const id = ids.get(attr.value.slice(1))
        if (id) attr.value = '#' + id
      } else if (attr.value.includes('url(#')) {
        attr.value = attr.value.replace(/url\(#([^)]+)\)/g, (raw, id) => ids.has(id) ? 'url(#' + ids.get(id) + ')' : raw)
      }
    }
  }
}

function unique<T>(map: Map<string, T | null>, key: string, value: T | null) {
  if (key) map.set(key, map.has(key) ? null : value)
}

// Both directions use the Chinese page's map. Explicit endpoints are reserved
// even when their counterpart is absent or ambiguous. Never guess by section number.
export function articleAnchors(root: HTMLElement, lang: Language, alignment: Alignment) {
  const fragments = new Map<string, string | null>()
  const names = new Map<string, string | null>()
  for (const [zh, en] of Object.entries(alignment.fragments)) {
    unique(fragments, lang === 'zh' ? zh : en, zh && en ? 'fragment:' + zh : null)
  }
  for (const item of alignment.landmarks) {
    unique(names, labelKey(item[lang]), item.id ? 'named:' + item.id : null)
  }
  const anchors = new Map<string, HTMLElement | null>()
  const elements = root.querySelectorAll<HTMLElement>(HEADINGS + ',li,.github-alert,[id]')
  for (const el of elements) {
    const id = el.dataset.bilingualId ?? el.id
    if (fragments.has(id)) {
      const key = fragments.get(id)
      if (key) unique(anchors, key, el)
      continue
    }
    if (names.size && el.matches(HEADINGS + ',li,.github-alert')) {
      const label = anchorLabel(el)
      if (names.has(label)) {
        const key = names.get(label)
        if (key) unique(anchors, key, el)
        continue
      }
    }
    if (id && !el.closest('svg') && !/^_?\d+(?:[-.]\d+)*$/.test(id)) unique(anchors, 'id:' + id, el)
  }
  return anchors
}

function findFragment(root: HTMLElement, hash: string) {
  if (hash.length < 2) return null
  try {
    const id = CSS.escape(decodeURIComponent(hash.slice(1)))
    const selector = root.classList.contains('bilingual-peer-pane') ? '[data-bilingual-id="' + id + '"]' : '#' + id
    const matches = root.querySelectorAll<HTMLElement>(selector)
    return matches.length === 1 ? matches[0] : null
  } catch {
    return null
  }
}

export function readingTarget(root: HTMLElement, split: boolean, offset: number) {
  const top = split ? root.getBoundingClientRect().top + READING_INSET : offset
  const bottom = split ? root.getBoundingClientRect().bottom : window.innerHeight
  const hashTarget = findFragment(root, location.hash)
  const scroll = split ? root.scrollTop : window.scrollY
  if (hashTarget) {
    const rect = hashTarget.getBoundingClientRect()
    if (!scroll || (rect.bottom >= top - 3 && rect.top < bottom)) return hashTarget
  }
  if (!scroll) return null
  let current: HTMLElement | null = null
  for (const heading of root.querySelectorAll<HTMLElement>(HEADINGS)) {
    if (heading.getBoundingClientRect().top > top + 32) break
    current = heading
  }
  return current
}

export function position(pane: HTMLElement, el: HTMLElement) {
  return pane.scrollTop + el.getBoundingClientRect().top - pane.getBoundingClientRect().top - READING_INSET
}

function buildAnchorPairs(left: HTMLElement, right: HTMLElement, matches: Map<HTMLElement, HTMLElement>): AnchorPair[] {
  const maxL = Math.max(0, left.scrollHeight - left.clientHeight)
  const maxR = Math.max(0, right.scrollHeight - right.clientHeight)
  const pairs: AnchorPair[] = [{ yL: 0, yR: 0 }, { yL: maxL, yR: maxR }]
  // Explicit pairs were inserted first. A shared ID can only subdivide an
  // existing interval, never displace a reviewed landmark or reverse scrolling.
  for (const [zh, en] of matches) {
    const yL = position(left, zh)
    const yR = position(right, en)
    const i = pairs.findIndex(pair => pair.yL >= yL)
    if (i > 0 && yL > pairs[i - 1].yL + 1 && yL < pairs[i].yL - 1 &&
        yR > pairs[i - 1].yR + 1 && yR < pairs[i].yR - 1) {
      pairs.splice(i, 0, { yL, yR })
    }
  }
  return pairs
}

function interpolate(y: number, pairs: AnchorPair[], fromLeft: boolean) {
  const s = fromLeft ? 'yL' : 'yR'
  const t = fromLeft ? 'yR' : 'yL'
  if (y <= 0) return 0
  for (let i = 1; i < pairs.length; i++) {
    const a = pairs[i - 1], b = pairs[i]
    if (y <= b[s]) return a[t] + (y - a[s]) / (b[s] - a[s]) * (b[t] - a[t])
  }
  return pairs[pairs.length - 1][t]
}

function pathKey(path: string) {
  try { path = decodeURIComponent(path) } catch { /* keep the literal path */ }
  return path.replace(/\/index(?:\.html)?$/, '/').replace(/\.html$/, '')
}

export function initBilingualSync(
  left: HTMLElement,
  right: HTMLElement,
  leftUrl: string,
  rightUrl: string,
  alignment: Alignment,
  primary: HTMLElement,
  initialTarget: HTMLElement | null,
) {
  const zh = articleAnchors(left, 'zh', alignment)
  const en = articleAnchors(right, 'en', alignment)
  const matches = new Map<HTMLElement, HTMLElement>()
  for (const prefix of ['fragment:', 'named:', 'id:']) {
    for (const [key, source] of zh) {
      const dest = en.get(key)
      if (source && dest && key.startsWith(prefix)) matches.set(source, dest)
    }
  }
  const reverse = new Map([...matches].map(([l, r]) => [r, l]))
  const peerOf = (pane: HTMLElement, source: HTMLElement) => (pane === left ? matches : reverse).get(source)
  let pairs = buildAnchorPairs(left, right, matches)
  let active: HTMLElement | null = null
  let pinned: { pane: HTMLElement; target: HTMLElement } | null = null
  let jumpFrame = 0
  let scrollFrame = 0

  function align(pane: HTMLElement, target?: HTMLElement) {
    const other = pane === left ? right : left
    const peer = target && peerOf(pane, target)
    other.scrollTop = peer ? position(other, peer) : interpolate(pane.scrollTop, pairs, pane === left)
  }

  function moveTo(pane: HTMLElement, target: HTMLElement | null) {
    active = null
    pinned = target ? { pane, target } : null
    window.scrollTo({ top: 0, behavior: 'instant' })
    pane.scrollTop = target ? position(pane, target) : 0
    align(pane, target ?? undefined)
  }

  // VitePress scrolls the outer window in its next animation frame. Wait for
  // that write before positioning the inner pane (also for keyboard search).
  function followHash() {
    cancelAnimationFrame(jumpFrame)
    jumpFrame = requestAnimationFrame(() => {
      jumpFrame = requestAnimationFrame(() => {
        const target = findFragment(primary, location.hash)
        if (target || !location.hash) moveTo(primary, target)
      })
    })
  }

  // Repeating the same search result or outline link emits no hashchange.
  function repeatLink(event: MouseEvent) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const link = event.target instanceof Element && event.target.closest('a[href]')
    if (!link || link.closest('.vp-raw, [download], [target]') || !(link instanceof HTMLAnchorElement)) return
    if (link.hash && link.href === location.href) followHash()
  }

  function bindPane(pane: HTMLElement, article: string) {
    const page = new URL(article, location.origin)
    const handled = new Map<HTMLAnchorElement, HTMLElement>()
    for (const link of pane.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      if (link.closest('.vp-raw') || link.hasAttribute('target') || link.hasAttribute('download')) continue
      const url = new URL(link.getAttribute('href')!, page)
      if (url.origin !== page.origin || pathKey(url.pathname) !== pathKey(page.pathname)) continue
      const target = findFragment(pane, url.hash)
      if (!target) continue
      handled.set(link, target)
      link.classList.add('vp-raw')
    }
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      if (!(event.target instanceof Element)) return
      const link = event.target.closest('a')
      const target = link && handled.get(link)
      if (!target) return
      event.preventDefault()
      const mainTarget = pane === primary ? target : peerOf(pane, target)
      if (mainTarget?.id) {
        const hash = hashFor(mainTarget.id)
        if (location.hash !== hash) history.pushState({}, '', hash)
      }
      moveTo(pane, target)
    }
    const activate = () => {
      pinned = null
      active = pane
    }
    const onScroll = () => {
      if (active !== pane) return
      cancelAnimationFrame(scrollFrame)
      scrollFrame = requestAnimationFrame(() => { if (active === pane) align(pane) })
    }
    const events = ['wheel', 'pointerdown', 'touchstart', 'keydown']
    for (const event of events) pane.addEventListener(event, activate, { passive: true })
    pane.addEventListener('scroll', onScroll, { passive: true })
    pane.addEventListener('click', onClick)
    return () => {
      for (const event of events) pane.removeEventListener(event, activate)
      pane.removeEventListener('scroll', onScroll)
      pane.removeEventListener('click', onClick)
      for (const link of handled.keys()) link.classList.remove('vp-raw')
    }
  }

  const cleanLeft = bindPane(left, leftUrl)
  const cleanRight = bindPane(right, rightUrl)
  if (initialTarget) moveTo(primary, initialTarget)
  else align(primary)
  window.addEventListener('hashchange', followHash)
  document.addEventListener('click', repeatLink, true)
  const observer = new ResizeObserver(() => {
    pairs = buildAnchorPairs(left, right, matches)
    if (pinned) moveTo(pinned.pane, pinned.target)
    else align(active ?? primary)
  })
  for (const pane of [left, right]) {
    observer.observe(pane)
    for (const child of Array.from(pane.children)) observer.observe(child)
  }

  return {
    followHash,
    dispose() {
      cancelAnimationFrame(scrollFrame)
      cancelAnimationFrame(jumpFrame)
      window.removeEventListener('hashchange', followHash)
      document.removeEventListener('click', repeatLink, true)
      observer.disconnect()
      cleanLeft()
      cleanRight()
    },
  }
}
