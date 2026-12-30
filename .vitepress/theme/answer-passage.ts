import { withBase } from 'vitepress'

type Kind = 'answer' | 'question' | 'solution' | 'manual'
export interface Target {
  kind: Kind
  href: string
  page: string
  id: string
  back: string
  section: boolean
  study?: boolean
}

function local(url: URL) {
  const base = new URL(withBase('/'), location.origin)
  return /^https?:$/.test(url.protocol) && url.origin === location.origin &&
    !url.username && !url.password && !url.search && url.pathname.startsWith(base.pathname) &&
    !/%(?:2f|5c|25|00)/i.test(url.pathname) && !url.pathname.includes('//')
}

function docPath(url: URL) {
  return decodeURIComponent(url.pathname.slice(new URL(withBase('/'), location.origin).pathname.length))
    .replace(/\/$/, '/index.html').replace(/\.html$/, '.md')
}

// Manuscript links carry a primary-language question ID. Verify the inverse
// ID, including the number, before enabling a preview in either direction.
function pair(id: string) {
  for (const [q, a] of [['ex-', 'ans-'], ['练习题-', '答案-'], ['practice-problem-', 'solution-'], ['check-', 'check-answer-']]) {
    if (id.startsWith(a)) return { kind: 'question' as const, id: q + id.slice(a.length) }
    if (id.startsWith(q)) return { kind: 'answer' as const, id: a + id.slice(q.length) }
  }
}

export function target(link: HTMLAnchorElement, article: HTMLElement): Target | undefined {
  try {
    const url = new URL(link.href)
    if (!local(url) || !url.hash || !/(?:\.html|\/)$/.test(url.pathname)) return
    const id = decodeURIComponent(url.hash.slice(1))
    const page = docPath(url)
    if (!page.endsWith('.md') || /^(?:print|assets|reading)\//.test(page)) return
    const row = link.closest('.book-row')
    if (!row) return
    const from = link.dataset.question || link.closest<HTMLElement>('.book-links')?.dataset.question
    if (from) {
      // Some self-study answers use an existing heading instead of a generated ID.
      // Verify their reciprocal links in the very same chapter before rendering.
      if (page === article.dataset.reading && (from.startsWith('study-') || id.startsWith('study-'))) {
        const kind = /^(?:查看答案|View answer)/i.test(link.textContent?.trim() || '') ? 'answer' :
          /^(?:返回原题|Back to question)/i.test(link.textContent?.trim() || '') ? 'question' : undefined
        if (!kind || !/^[\p{L}\d-]+$/u.test(id)) return
        return { kind, href: url.href, page, id, back: from, section: true, study: true }
      }
      const expected = pair(from)
      if (!expected || expected.id !== id || !/^[a-zA-Z0-9练习题答案-]+$/.test(id)) return
      return { kind: expected.kind, href: url.href, page, id, back: from, section: true }
    }
    const label = (link.querySelector('.book-local-zh') || link).textContent?.trim() || ''
    const kind: Kind | undefined =
      /^(原题|Question)$/i.test(label) ? 'question' :
      /^(答案|Answer)$/i.test(label) ? 'answer' :
      /^(题解|Solution)$/i.test(label) ? 'solution' :
      /^(手册|Manual)$/i.test(label) ? 'manual' : undefined
    if (!kind || !/^b\d+$/.test(id) || !/^read\/[\w-]+\.md$/.test(page)) return
    if (kind !== 'question' && row.matches('[data-kind="title"]')) return
    const back = article.dataset.reading || docPath(new URL(location.href))
    return { kind, href: url.href, page, id, back: back + '#' + row.id, section: false }
  } catch { return }
}

function pointsBack(row: Element, back: string, key?: string) {
  return Array.from(row.querySelectorAll('.book-links a[href]')).some(a => {
    try {
      if (key && a.closest('.book-links')?.getAttribute('data-question') !== key) return false
      const url = new URL(a.getAttribute('href')!, location.href)
      return local(url) && docPath(url) + url.hash === back
    } catch { return false }
  })
}

const permitted = new Set(('div span p h1 h2 h3 h4 h5 h6 strong em b i u s small sub sup br wbr mark kbd samp var ' +
  'ul ol li dl dt dd pre code blockquote aside section figure figcaption picture img ' +
  'table caption thead tbody tfoot tr th td colgroup col details summary a svg path line').split(' '))
const units = /^(?:-?[\d.]+(?:em|ex|px|%|rem|pt)?|auto|currentColor|#[a-f\d]{3,8})$/i
const properties = /^(?:(?:min-|max-)?(?:width|height)|margin-(?:left|right|top|bottom)|top|left|vertical-align|font-size|color)$/

// Start in an inert template. Nothing fetched (including remote images) is
// mounted, upgraded or allowed to issue requests before this allowlist pass.
function clean(row: Element, page: string) {
  row.querySelectorAll('.book-links,.book-ref-target,.book-editorial,.book-variant,.header-anchor,.copy,.book-merged,nav,footer,script,style,.listing-tools').forEach(el => el.remove())
  for (const el of row.querySelectorAll('a')) {
    const p = el.parentElement
    if (p?.matches('p') && p.textContent?.trim() === el.textContent?.trim() &&
        /^(?:查看|返回|回到|view |back to |return to |see (?:the )?(?:answer|solution))/i.test(el.textContent?.trim() || '')) p.remove()
  }
  for (const el of [row, ...row.querySelectorAll('*')]) {
    const tag = el.localName
    if (!permitted.has(tag)) { el.remove(); continue }
    for (const attr of [...el.attributes]) {
      if (/^(class|lang|dir|alt|colspan|rowspan|start|data-kind|data-tex|aria-hidden|role)$/.test(attr.name)) continue
      if ((tag === 'svg' || tag === 'path' || tag === 'line') &&
          /^(viewBox|preserveAspectRatio|d|height|width|x1|x2|y1|y2|stroke-width)$/.test(attr.name)) continue
      if (attr.name === 'style') {
        const style = (el as HTMLElement).style
        const safe = [...style].filter(name => properties.test(name) && units.test(style.getPropertyValue(name)))
          .map(name => name + ':' + style.getPropertyValue(name))
        if (safe.length) { el.setAttribute('style', safe.join(';')); continue }
      }
      if (tag === 'img' && attr.name === 'src') {
        try {
          const src = new URL(attr.value, page)
          if (local(src) && /\.(svg|png|jpe?g|webp|avif|gif)$/i.test(src.pathname)) {
            el.setAttribute('src', src.href)
            el.setAttribute('loading', 'lazy')
            continue
          }
        } catch {}
      }
      el.removeAttributeNode(attr)
    }
    if (tag === 'a') el.replaceWith(...el.childNodes)
  }
}

const boundary = '[data-kind="exercise"],[data-kind="title"],[data-kind="hr"]'
function nextQuestion(row: Element) {
  return row.matches(boundary) || !!row.querySelector('h1,h2,h3,h4,h5,h6,.book-exercise,[data-exercise="true"],[data-question]:not(a,.book-links),[id^="check-"],[id^="study-"],.book-links[data-question^="study-"]')
}

export async function passage(t: Target, signal: AbortSignal) {
  const path = withBase('/print/' + t.page.replace(/\.md$/, '.html').split('/').map(encodeURIComponent).join('/'))
  const response = await fetch(path, { signal, mode: 'same-origin', redirect: 'error' })
  if (!response.ok || !/^text\/html\b/i.test(response.headers.get('Content-Type') || '') ||
      Number(response.headers.get('Content-Length')) > 6_000_000) throw Error()
  const html = await response.text()
  if (html.length > 6_000_000 || signal.aborted) throw Error()
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  const body = tpl.content.querySelector<HTMLElement>('.vp-doc .reading-text')
  if (!body || body.dataset.reading !== t.page) throw Error()
  const hits = body.querySelectorAll('[id="' + CSS.escape(t.id) + '"]')
  const anchor = hits[0]
  const start = anchor?.closest('.book-row')
  if (hits.length !== 1 || !start || start.parentElement !== body) throw Error()

  const check = t.id.startsWith('check-')
  let dedicated = false
  if (t.study) {
    if (!pointsBack(start, t.page + '#' + encodeURIComponent(t.back), t.id)) throw Error()
  } else if (t.section) {
    if (!anchor.matches(check ? 'p,strong,span,a,li' : 'h2,h3,h4')) throw Error()
  } else {
    // CLRS dedicates an entire page to each solution and puts its reverse
    // link in the title. In the other books both endpoints are exact rows.
    const title = body.querySelector('[data-kind="title"]')
    dedicated = t.id === 'b0' && !!title && pointsBack(title, t.back)
    const fromTitle = t.back.endsWith('#title') && start.matches('[data-kind="exercise"]') &&
      Array.from(start.querySelectorAll('.book-links a[href]')).some(a => {
        const url = new URL(a.getAttribute('href')!, location.href)
        return local(url) && docPath(url) === t.back.split('#')[0] && url.hash === '#b0'
      })
    if (!(dedicated || fromTitle || pointsBack(start, t.back))) throw Error()
  }

  // The question marker is edition-specific. The verified peer can be in
  // a different row, and two adjacent answers sometimes share one paragraph.
  if (check || t.study) {
    const attr = check ? 'data-peer-check' : 'data-peer-study'
    const related = body.querySelectorAll('[' + attr + '="' + CSS.escape(t.id) + '"]')
    const markers = related.length === 1 ? [anchor, related[0]] : [anchor]
    const result = document.createDocumentFragment()
    const wrapper = body.ownerDocument.createElement('div')
    wrapper.className = 'book-row'
    const columns = new Map<string, HTMLElement>()
    let clipped = check
    for (const mark of markers) {
      const parent = mark.closest('.book-row > [lang]')
      const isPeer = mark.hasAttribute(attr)
      const key = parent?.getAttribute('lang') ||
        (mark.closest('.book-both') ? ((t.page.startsWith('en/') !== isPeer) ? 'en' : 'zh-CN') : '')
      if (columns.has(key)) continue
      const column = body.ownerDocument.createElement('div')
      if (key) column.lang = key
      if (check) {
        const scope = mark.closest('.custom-block') || mark.closest('li') || mark.closest('p') || mark
        const range = mark.ownerDocument.createRange()
        range.selectNodeContents(scope)
        if (scope !== mark) range.setStartBefore(mark)
        const next = Array.from(scope.querySelectorAll('[id^="check-"],[data-peer-check]')).find(el =>
          !!(mark.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))
        if (next) range.setEndBefore(next)
        const para = mark.ownerDocument.createElement('div')
        para.className = 'check-excerpt'
        para.append(range.cloneContents())
        column.append(para)
        if (t.kind==='question' && !next && !mark.closest('.custom-block')) {
          // A bare title can be followed by the actual prompt and its list
          // in the next aligned rows. Do not borrow an adjacent question.
          let prompt = /^(?:自我?检测|自测题|Check Yourself)\s*[:：]?$/i.test(para.textContent?.trim() || '')
          let nextRow = mark.closest('.book-row')?.nextElementSibling
          for (let i=0; i<5 && nextRow?.matches('.book-row');i++,nextRow=nextRow.nextElementSibling) {
            const block = Array.from(nextRow.children).find(el =>
              el.getAttribute('lang') === key || el.classList.contains('book-both'))
            if (!block) continue
            if (block.querySelector('[id^="check-"],[data-peer-check],h1,h2,h3,h4,h5,h6')) break
            if (!block.querySelector('ol,ul,pre,.book-table,table,figure,.katex-display') &&
                !(prompt && block.querySelector('p'))) break
            if (block.querySelector('p')) prompt=false
            const part=block.cloneNode(true) as Element
            column.append(...part.childNodes)
            if ((column.textContent?.length || 0)>2600) break
          }
        }
      } else {
        const startRow = mark.closest('.book-row')!
        const end = mark.hasAttribute(attr) ? '[data-peer-study]' :
          '[id^="study-"],.book-links[data-question]'
        let r: Element | null = startRow
        let n = 0
        while (r?.matches('.book-row')) {
          if (r !== startRow && (r.matches(boundary) || r.querySelector(end))) break
          if (++n > 16 || (column.textContent?.length || 0) > 2600) { clipped = true; break }
          const block = key ? Array.from(r.children).find(el => el.getAttribute('lang') === key || el.classList.contains('book-both')) : r
          if (block && r !== startRow && block.querySelector('h1,h2,h3,h4,h5,h6')) break
          if (block) {
            const part = block.cloneNode(true) as Element
            if (r === startRow) {
              const first = part.querySelector(mark.hasAttribute(attr) ? '['+attr+']' : '[id="'+CSS.escape(t.id)+'"]')
              if (first && first !== part) {
                const range = part.ownerDocument.createRange()
                range.selectNodeContents(part)
                range.setEndBefore(first)
                range.deleteContents()
              }
            }
            column.append(...part.childNodes)
          }
          r = r.nextElementSibling
        }
      }
      clean(column, t.href)
      if (column.textContent?.trim() || column.querySelector('img')) columns.set(key,column)
    }
    if (columns.size === 0) throw Error()
    if (columns.has('zh-CN') && columns.has('en')) wrapper.classList.add('book-twin')
    for (const key of ['zh-CN','en','']) {
      const column = columns.get(key)
      if (column) wrapper.append(column)
    }
    if (!wrapper.childElementCount) throw Error()
    result.append(wrapper)
    return {content:result, truncated:clipped}
  }

  const content = document.createDocumentFragment()
  let size = 0, truncated = false
  let row: Element | null = start
  for (let count = 0; row && row.matches('.book-row'); count++, row = row.nextElementSibling) {
    if (row !== start && (dedicated
        ? row.matches(boundary) || row.querySelector('[data-exercise="true"]')
        : nextQuestion(row))) break
    if (count === 16 || size > 2600) { truncated = true; break }
    const copy = row.cloneNode(true) as Element
    clean(copy, t.href)
    size += copy.textContent?.length || 0
    if (copy.textContent?.trim() || copy.querySelector('img')) content.append(copy)
  }
  if (!content.childElementCount || (anchor.matches('h2,h3,h4') && content.childElementCount === 1)) throw Error()
  return { content, truncated }
}
