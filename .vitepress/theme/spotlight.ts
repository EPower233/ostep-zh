// Take geometry from the line the reader can see. A .reading-text or
// .book-part can be many screens high, including not-yet-loaded sections.
type Band = { top: number, bottom: number }
type Area = Band & { left: number, right: number }
const rect = (e: Element) => e.getBoundingClientRect()
const valid = (r: DOMRect) => r.height > 0 && r.width > 0

// One Range per text node allows the browser to do the line breaking. Treat
// inline equations as atomic runs so a subscript cannot become its own line.
function proseLine(e: Element, y: number): Band | undefined {
  const area = rect(e)
  const style = getComputedStyle(e)
  const leading = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.6
  if (area.height <= leading * 1.25) return area
  const bands: Band[] = []
  const range = document.createRange()
  function visit(n: Node) {
    if (n instanceof Element) {
      if (n.matches('.header-anchor, .part-label, .step-id, .footnote-ref, .taocp-ans-link, [aria-hidden="true"]')) return
      if (n.matches('.katex, .math-unit, img, svg')) {
        for (const r of Array.from(n.getClientRects())) if (valid(r)) bands.push(r)
        return
      }
      if (n.matches('p, ol, ul, pre, table, figure, .book-figure, .katex-display')) return
      n.childNodes.forEach(visit)
    } else if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
      range.selectNodeContents(n)
      for (const r of Array.from(range.getClientRects())) if (valid(r)) bands.push(r)
    }
  }
  e.childNodes.forEach(visit)
  if (!bands.length) return
  // Merge neighbouring glyph runs sharing a baseline. Reading the gaps
  // between actual rows also covers descenders and the final short line.
  const rows: Band[] = []
  for (const b of bands.sort((a, b) => a.top - b.top)) {
    const prev = rows[rows.length - 1]
    if (prev && prev.bottom - b.top > Math.min(b.bottom - b.top, prev.bottom - prev.top) * .42) {
      prev.bottom = Math.max(prev.bottom, b.bottom)
    } else rows.push({ top: b.top, bottom: b.bottom })
  }
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const pad = Math.max(1, (leading - row.bottom + row.top) / 2)
    const top = i ? (row.top + rows[i-1].bottom) / 2 : Math.max(area.top, row.top - pad)
    const bottom = i+1 < rows.length ? (row.bottom + rows[i+1].top) / 2 : Math.min(area.bottom, row.bottom + pad)
    if (y >= top - 1 && y < bottom + 1) return { top, bottom }
  }
}

function equationLine(display: Element, y: number): Band {
  // .math-row can be display:contents. Use real cells on either side of
  // the alignment mark, including the space between an equation and its tag.
  for (const row of Array.from(display.querySelectorAll('.math-row'))) {
    const cells = Array.from(row.querySelectorAll('.math-cell')).flatMap(e => Array.from(e.getClientRects())).filter(valid)
    if (!cells.length) continue
    const top = Math.min(...cells.map(r => r.top))
    const bottom = Math.max(...cells.map(r => r.bottom))
    if (y >= top - 3 && y < bottom + 3) return { top, bottom }
  }
  return rect(display)
}

type Spotlight = Area & { pane: Element }

// A long jump, a pane change or a band following the cursor inside a tall
// illustration should land immediately. Only tween nearby reading lines.
export function canGlide(from: Spotlight | undefined, to: Spotlight) {
  return !!from && from.pane === to.pane &&
    from.bottom - from.top < 96 && to.bottom - to.top < 96 &&
    Math.abs(to.top - from.top) < 96 && Math.abs(to.bottom - from.bottom) < 96 &&
    Math.abs(to.left - from.left) < 96 && Math.abs(to.right - from.right) < 96
}

export function spotlightAt(x: number, y: number, bridge = true): Spotlight | undefined {
  const hit = document.elementFromPoint(x, y)
  const pane = hit?.closest('.VPDoc main .vp-doc')
  if (!hit || !pane || hit.closest('button, .book-pending, .book-anchor, .book-columns, dialog') ||
      document.querySelector('dialog[open]')) return
  const column = rect(pane)
  if (x < column.left || x > column.right) return
  const row = hit.closest('tr')
  const equation = hit.closest('.katex-display, .katex-block')
  const image = hit.closest('img[data-plate], .book-figure img, figure img')
  const code = hit.closest('pre')
  const prose = hit.closest('p, li, dt, dd, figcaption, h1, h2, h3, h4, h5, h6, .book-notation > div, .v3-sequence > div, .algorithm-step, th, td')
  let band: Band | undefined
  let region: Area = column
  if (row && rect(row).height < 150) {
    band = rect(row)
    region = rect(row.closest('.book-table') || row)
  } else if (image) {
    band = region = rect(image)
  } else if (equation) {
    band = equationLine(equation, y)
    region = rect(equation)
  } else if (code) {
    const line = hit.closest('.line') || Array.from(code.querySelectorAll('.line')).find(e => {
      const r = rect(e)
      return y >= r.top && y <= r.bottom
    })
    region = rect(code)
    if (line) band = rect(line)
    else {
      const css = getComputedStyle(code)
      const step = parseFloat(css.lineHeight)
      const start = region.top + parseFloat(css.paddingTop) - code.scrollTop
      if (!(step > 0) || y < start) return
      const top = start + Math.floor((y - start) / step) * step
      band = { top, bottom: top + step }
    }
  } else if (prose && !prose.matches('.book-figure, .book-anchor')) {
    band = proseLine(prose, y)
    region = rect(prose)
  } else {
    // Bridge a normal paragraph margin only when real lines flank it in
    // this pane. Never keep a stale box over a control or an empty section.
    if (!bridge) return
    const above = spotlightAt(x, y - 22, false)
    const below = spotlightAt(x, y + 22, false)
    if (above?.pane !== pane || below?.pane !== pane || below.top - above.bottom > 24) return
    return y < (above.bottom + below.top) / 2 ? above : below
  }
  if (!band) return
  let { top, bottom } = band
  const left = Math.max(column.left, region.left), right = Math.min(column.right, region.right)
  // A full-page plate or an unusually tall matrix should never tint the
  // whole screen. Keep a reading band centred on the pointer in that case.
  if (bottom - top > window.innerHeight * .65) {
    const height = Math.min(96, window.innerHeight * .25)
    top = Math.max(top, Math.min(bottom - height, y - height / 2))
    bottom = top + height
  }
  top = Math.max(0, region.top, top)
  bottom = Math.min(window.innerHeight, region.bottom, bottom)
  if (right <= left || bottom <= top || y < top - 5 || y > bottom + 5) return
  return { pane, left, right, top, bottom }
}
