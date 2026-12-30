import { spoken } from './book-ui'
import { columnGroups } from './wide-tables'
import { readableTable } from './table-fit'

// A fragment may be mounted separately and later included in a whole-page pass.
const mounted = new WeakSet<HTMLElement>()

function action(label: string, className: string) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.textContent = label
  return button
}

// Minimize ragged space without separating a pair or triple. Measurements
// come from the original header, so wide values get the room they need.
function groupsFor(widths: number[], room: number, stride: number, ellipsis: number) {
  const cost = new Array<number>(widths.length + 1)
  const next: number[] = []
  cost[widths.length] = 0
  for (let i = widths.length - 1; i >= 0; i--) {
    cost[i] = Infinity
    let left = room
    for (let j = i; j < widths.length; j++) {
      left -= widths[j]
      if (left < 0 && i !== j) break
      const score = left * left + cost[j + 1]
      if (score < cost[i]) {
        cost[i] = score
        next[i] = j + 1
      }
      if (j === ellipsis) break
    }
  }
  const sizes = []
  for (let i = 0; i < widths.length; i = next[i]) sizes.push(stride * (next[i] - i))
  return sizes
}

// In traces split only after a complete cycle, an I5 step or a J3/J5 pair.
// Lookup tables repeat the row label. Independent panels have no shared axis.
function columnLayout(frame: HTMLElement, table: HTMLTableElement) {
  const rows = [...table.rows]
  if (!rows.length || table.tHead?.rows.length !== 1 || table.querySelector('[id], [colspan], [rowspan]')) return
  const labels = [...rows[0].cells].map(cell => cell.textContent?.trim())
  if (rows.some(row => row.cells.length !== labels.length)) return
  const steps = labels.slice(1).join(' ')
  const mirrored = frame.classList.contains('has-end-labels')
  const links = frame.classList.contains('has-link-fields')
  const adaptive = !mirrored && !links && frame.matches('.book-table--panels, .book-table--series')
  const axis = frame.classList.contains('book-table--panels') ? 0 : 1
  const stride = frame.classList.contains('in-pairs') ? 2 : frame.classList.contains('in-triples') ? 3 : 1
  const ellipsis = labels.indexOf('⋯') - axis
  let axisEm = 0
  let widths: number[] = []
  let parts: number[] = []
  let smaller: number[] | undefined
  if (mirrored && labels.length === 5) {
    parts = [2, 3] // Appendix A already gives n on both outside edges.
  } else if (links && labels.length === 11) {
    parts = [3, 3, 4] // Linear, circular and doubly linked lists.
  } else if (adaptive) {
    if ((labels.length - axis) % stride) return
  } else if (labels.length === 5 && labels[1] === 'START' && labels[2] === 'CURRENT' && labels[4] === '输出') {
    // The cursor trace keeps a single table. CSS places the sequence on its own line.
  } else if (labels.length === 30 && steps.replaceAll(' ', '') === '(acfg)(bcd)(aed)(fade)(bgfae)') {
    parts = [16, 13]
    smaller = [11, 11, 7]
  } else if (steps === 'I2 I3 I3 I3 I5* I2 I3 I3 I5 I2 I5 I5 I3 I5 I5') {
    parts = [5, 4, 6]
  } else if (/^J2(?: J3 J5){6}$/.test(steps)) {
    parts = [7, 6]
    smaller = [5, 4, 4]
  } else return

  const continuations: HTMLTableElement[] = []
  const breaks: HTMLBRElement[] = []
  let active = ''
  let folded = false
  let tight = false
  let originalEm = 0
  function needed(overflow: boolean) {
    if (!folded && !overflow) return false
    const size = parseFloat(getComputedStyle(frame).fontSize)
    tight = !adaptive && frame.clientWidth < size * 17.75
    if (!folded) {
      originalEm = frame.scrollWidth / size
      if (adaptive) {
        const cells = [...rows[0].cells].map(cell => cell.getBoundingClientRect().width / size)
        axisEm = axis ? cells.shift()! : 0
        widths = []
        for (let i = 0; i < cells.length; i += stride) {
          widths.push(cells.slice(i, i + stride).reduce((a, b) => a + b))
        }
      }
    }
    if (adaptive) parts = groupsFor(widths, (frame.clientWidth - 1) / size - axisEm, stride, ellipsis)
    return originalEm * size > frame.clientWidth + 1
  }

  // At large text sizes break the working string only between cycles.
  function splitString() {
    for (const run of table.querySelectorAll('.taocp-seq, thead .katex-base')) {
      const walker = document.createTreeWalker(run, NodeFilter.SHOW_TEXT)
      let cycle = 0
      while (cycle < 4 && walker.nextNode()) {
        const node = walker.currentNode as Text
        for (const match of node.data.matchAll(/\(/g)) {
          if (++cycle !== 4) continue
          const br = document.createElement('br')
          node.splitText(match.index!).before(br)
          breaks.push(br)
          break
        }
      }
    }
  }

  function fold(on: boolean) {
    const sizes = tight && smaller ? smaller : parts
    const plan = String(tight) + ':' + sizes.join(',')
    if (on && folded && plan !== active) fold(false)
    if (on === folded) return
    folded = on
    frame.classList.toggle('is-folded', on)
    frame.classList.toggle('is-tight', on && tight)
    if (on) {
      active = plan
      if (tight && !sizes.length) splitString()
      // Move each data cell exactly once. Only the row labels repeat.
      for (let i = 1; i < sizes.length; i++) {
        const part = document.createElement('table')
        part.setAttribute('aria-label', '续表，第 ' + (i + 1) + ' 组，共 ' + sizes.length + ' 组')
        const head = part.createTHead()
        const body = part.createTBody()
        rows.forEach((row, n) => {
          const target = (n ? body : head).insertRow()
          if (axis) target.append(row.cells[0].cloneNode(true))
          for (let j = 0; j < sizes[i]; j++) target.append(row.cells[sizes[0] + axis])
        })
        continuations.push(part)
        frame.append(part)
      }
    } else {
      for (const br of breaks) {
        const parent = br.parentElement
        br.remove()
        parent?.normalize()
      }
      breaks.length = 0
      for (const part of continuations) {
        rows.forEach((row, n) => row.append(...[...part.rows[n].cells].slice(axis)))
        part.remove()
      }
      continuations.length = 0
    }
  }
  return { needed, fold }
}

type ColumnLayout = NonNullable<ReturnType<typeof columnLayout>> & { dispose?: () => void }

function expand(frame: HTMLElement, trigger: HTMLButtonElement, layout?: ColumnLayout) {
  const dialog = document.createElement('dialog')
  const content = document.createElement('div')
  const back = action(spoken('返回正文','Back to text'), 'book-table-back')
  const placeholder = frame.cloneNode(false) as HTMLElement
  const { scrollLeft, scrollTop, offsetHeight } = frame

  dialog.className = 'vp-doc book-table-dialog'
  dialog.setAttribute('aria-label', spoken('展开表格','Expand table'))
  // Move the live table, avoiding duplicate ids and a second KaTeX/SVG tree.
  // Keep the original line targets, surrounding scroll position and focus.
  placeholder.style.height = offsetHeight + 'px'
  placeholder.removeAttribute('id')
  placeholder.removeAttribute('tabindex')
  placeholder.setAttribute('aria-hidden', 'true')
  content.className = 'reading-text'
  if (frame.closest('.taocp-trace')) content.classList.add('taocp-trace')
  if (frame.closest('.taocp-mix-table')) content.classList.add('taocp-mix-table')
  frame.replaceWith(placeholder)
  layout?.fold(false)
  content.append(frame)
  dialog.append(back, content)
  document.body.append(dialog)
  dialog.showModal()
  frame.focus({ preventScroll: true })
  frame.scrollTo(scrollLeft, scrollTop)

  function restore() {
    if (!dialog.isConnected) return
    placeholder.replaceWith(frame)
    layout?.fold(true)
    dialog.remove()
    frame.scrollTo(scrollLeft, scrollTop)
    trigger.focus({ preventScroll: true })
  }
  dialog.addEventListener('close', restore, { once: true })
  dialog.addEventListener('click', event => {
    // Restore before following a section or exercise link inside the table.
    if (event.target instanceof Element && event.target.closest('a, .book-table-back')) restore()
  })
  return restore
}

export function mountTables(root: HTMLElement) {
  const frames = new Map<HTMLElement, Element>()
  const buttons = new Map<HTMLElement, HTMLButtonElement>()
  const layouts = new Map<HTMLElement, ColumnLayout>()
  let close: (() => void) | undefined

  for (const table of root.querySelectorAll('table')) {
    // Linked tableaux and overlaid diagrams must expand as a single unit.
    const group = table.closest<HTMLElement>('.source-tableau-group')
    const frame = group?.firstElementChild?.getAttribute('style')?.match(/display:\s*(?:flex|grid)|position:\s*relative/)
      ? group : table.closest<HTMLElement>('.book-table')
    if (!frame || mounted.has(frame) || frame.closest('.book-table-dialog')) continue
    mounted.add(frame)
    frames.set(frame, frame === group ? group.firstElementChild! : table)
    if (table.matches('table.spectral-table, #sat-stuck-faults')) {
      const layout = columnGroups(frame, table)
      if (layout) layouts.set(frame, layout)
    } else if (frame.matches('.book-table--trace, .book-table--permutation, .book-table--series, .book-table--panels')) {
      const layout = columnLayout(frame, table)
      if (layout) layouts.set(frame, layout)
    } else {
      const layout = readableTable(frame, table)
      if (layout) layouts.set(frame, layout)
    }
  }
  if (!frames.size) return () => {}

  // Start watching dimensions near the reading position. Batch the layout reads
  // before changing any controls, including after sidebar and font changes.
  const sizes = new ResizeObserver(entries => {
    const changed = new Set<HTMLElement>()
    for (const { target } of entries) {
      const frame = frames.has(target as HTMLElement) ? target : target.parentElement
      if (frame && frames.has(frame as HTMLElement) && !frame.closest('.book-table-dialog')) {
        changed.add(frame as HTMLElement)
      }
    }
    const widths = [...changed].map(frame => {
      const overflow = frame.scrollWidth > frame.clientWidth + 1
      const layout = layouts.get(frame)
      return { frame, layout, overflow, wide: layout ? layout.needed(overflow) : overflow }
    })
    for (const { frame, layout, overflow, wide } of widths) {
      layout?.fold(wide)
      frame.classList.toggle('is-fluid', !overflow && frame.classList.contains('book-table--long'))
      if (wide === buttons.has(frame)) continue
      frame.classList.toggle('is-wide', wide)
      if (wide) {
        const button = action(layout ? spoken('查看原表','Original table') : spoken('展开表格','Expand table'), 'book-table-expand')
        button.setAttribute('aria-haspopup', 'dialog')
        button.addEventListener('click', () => { close = expand(frame, button, layout) })
        buttons.set(frame, button)
        frame.tabIndex = 0
        frame.prepend(button)
      } else {
        frame.removeAttribute('tabindex')
        buttons.get(frame)?.remove()
        buttons.delete(frame)
      }
    }
  })
  const nearby = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      const inner = frames.get(target as HTMLElement)
      if (!inner) continue
      // A responsive long table with a sticky header can paint outside
      // its frame. Keep its column widths current through offscreen resizes.
      if (isIntersecting || target.matches('.has-columns, .is-fluid')) {
        sizes.observe(target)
        sizes.observe(inner)
      } else {
        sizes.unobserve(target)
        sizes.unobserve(inner)
      }
    }
  }, { rootMargin: '700px 0px' })
  const localize=()=>{
    for (const [frame,button] of buttons) button.textContent=layouts.has(frame) ? spoken('查看原表','Original table') : spoken('展开表格','Expand table')
  }
  if(frames.size) window.addEventListener('book-ui-change',localize)
  for (const frame of frames.keys()) nearby.observe(frame)

  return () => {
    window.removeEventListener('book-ui-change',localize)
    nearby.disconnect()
    sizes.disconnect()
    close?.()
    for (const frame of frames.keys()) {
      layouts.get(frame)?.fold(false)
      layouts.get(frame)?.dispose?.()
      mounted.delete(frame)
      frame.classList.remove('is-wide', 'is-fluid')
      if (buttons.has(frame)) frame.removeAttribute('tabindex')
      buttons.get(frame)?.remove()
    }
    frames.clear()
    buttons.clear()
    layouts.clear()
  }
}
