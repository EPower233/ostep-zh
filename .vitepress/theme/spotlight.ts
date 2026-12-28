// A VitePress wrapper can contain an entire article. Only measure the
// reading unit under the pointer, in the pane where the hit occurred.
type Band = { top: number; bottom: number }
const rect = (el: Element) => el.getBoundingClientRect()
const containsY = (r: Band, y: number) => y >= r.top && y < r.bottom

// A Range gives the browser's actual line breaks, including mixed fonts
// and wrapped inline math. Never descend into KaTeX's parallel MathML tree.
function proseLine(el: Element, y: number): Band | undefined {
  const area = rect(el)
  const css = getComputedStyle(el)
  const leading = parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.6
  if (area.height <= leading * 1.25) return area
  const range = document.createRange()
  const runs: Band[] = []
  function collect(rects: DOMRectList) {
    for (const r of Array.from(rects)) {
      if (r.width && r.height && r.top <= y + leading && r.bottom >= y - leading) runs.push(r)
    }
  }
  function visit(node: Node) {
    if (node instanceof Element) {
      if (node.matches('[hidden], [aria-hidden="true"], .header-anchor, .katex-mathml, .footnote-ref, button')) return
      if (node.matches('p, ol, ul, pre, table, figure, .katex-display')) return
      if (node.matches('.katex, img, svg')) collect(node.getClientRects())
      else node.childNodes.forEach(visit)
    } else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      range.selectNodeContents(node)
      collect(range.getClientRects())
    }
  }
  el.childNodes.forEach(visit)

  const rows: Band[] = []
  for (const run of runs.sort((a, b) => a.top - b.top)) {
    const prev = rows[rows.length - 1]
    if (prev && prev.bottom - run.top > .42 * Math.min(prev.bottom - prev.top, run.bottom - run.top)) {
      prev.bottom = Math.max(prev.bottom, run.bottom)
    } else rows.push({ top: run.top, bottom: run.bottom })
  }
  for (const [i, row] of rows.entries()) {
    const pad = Math.max(1, (leading - (row.bottom - row.top)) / 2)
    const top = Math.max(row.top - pad, i ? (row.top + rows[i - 1].bottom) / 2 : area.top)
    const bottom = Math.min(row.bottom + pad, i + 1 < rows.length ? (rows[i + 1].top + row.bottom) / 2 : area.bottom)
    if (y >= top - 1 && y < bottom + 1) return { top, bottom }
  }
}

function codeLine(pre: Element, hit: Element, y: number): Band | undefined {
  const line = hit.closest('.line')
  const run = line && Array.from(line.getClientRects()).find(r => containsY(r, y))
  if (run) return run
  // Also cover a plain fence and the blank area after the end of a line.
  const code = pre.querySelector('code') || pre
  const css = getComputedStyle(code)
  const step = parseFloat(css.lineHeight)
  const start = rect(code).top + parseFloat(css.paddingTop) - code.scrollTop
  if (!(step > 0) || y < start || y > rect(code).bottom) return
  const top = start + Math.floor((y - start) / step) * step
  return { top, bottom: top + step }
}

export function spotlightAt(x: number, y: number) {
  const hit = document.elementFromPoint(x, y)
  const pane = hit?.closest('.VPDoc main .vp-doc, .VPDoc .bilingual-peer-pane.vp-doc')
  if (!hit || !pane || hit.closest('button, dialog, [hidden], [inert], .header-anchor, .katex-mathml') ||
      document.querySelector('dialog[open]')) return
  const column = rect(pane)
  const row = hit.closest('tr')
  const pre = hit.closest('pre')
  const display = hit.closest('.katex-display, .katex-block')
  const image = hit.closest('img:not(.inline-glyph, .inline-diagram, .tree-glyph)')
  const prose = hit.closest('p, li, dt, dd, figcaption, h1, h2, h3, h4, h5, h6, th, td, .figure-caption')
  let band: Band | undefined
  let region: DOMRect
  if (pre) {
    region = rect(pre)
    band = codeLine(pre, hit, y)
  } else if (row && rect(row).height <= 96) {
    region = rect(row.closest('.book-table') || row)
    band = rect(row)
  } else if (display) {
    region = rect(display)
    const base = hit.closest('.katex-base, .base')
    band = base ? rect(base) : region
  } else if (image) {
    band = region = rect(image)
  } else if (prose && pane.contains(prose)) {
    region = rect(prose)
    band = proseLine(prose, y)
  } else return
  if (!band) return

  // Respect both the pane and any nested scrollport. Cap very tall objects
  // (a matrix or full-page illustration) even on a large desktop monitor.
  const clip = rect(hit.closest('.book-table') || pane)
  const left = Math.max(0, column.left, clip.left, region.left)
  const right = Math.min(window.innerWidth, column.right, clip.right, region.right)
  const height = Math.min(120, window.innerHeight / 4, band.bottom - band.top)
  const start = Math.max(band.top, Math.min(band.bottom - height, y - height / 2))
  const top = Math.max(0, column.top, clip.top, region.top, start)
  const bottom = Math.min(window.innerHeight, column.bottom, clip.bottom, region.bottom, start + height)
  if (right <= left || bottom <= top || y < top - 2 || y > bottom + 2) return
  return { pane, left, right, top, bottom }
}
