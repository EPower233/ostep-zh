<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

const selector = '.vp-doc .book-table > table'
const mounted = new Map<HTMLTableElement, () => void>()
let observer: MutationObserver

// An author can wrap a Markdown table in
// <div data-book-fixed="1" data-book-stride="2"> to keep pairs together.
// Never infer a geometry for merged cells, diagrams or an interactive table.
function columns(table: HTMLTableElement) {
  const frame = table.parentElement!
  if (!table.tHead || table.tHead.rows.length !== 1 || table.tBodies.length !== 1 ||
      !table.tBodies[0].rows.length || table.tFoot ||
      table.closest('[data-book-scroll], .book-table--mixal, .book-table--cost, .book-table--comparison, .taocp-mix-table, .taocp-trace, .puzzle-grid, [contenteditable]') ||
      table.matches('[role], [tabindex], [onclick]') ||
      table.querySelector('table, colgroup, [colspan], [rowspan], [headers], [hidden], [id], [aria-hidden="true"]:is(td,th,tr), [tabindex], [role], [onclick], [contenteditable], a, input, select, textarea, button, label, details, iframe, audio, video, canvas, svg, img, object')) return

  const spec = table.closest<HTMLElement>('[data-book-fixed], [data-book-stride]')?.dataset
  if ([spec?.bookFixed, spec?.bookStride].some(s => s !== undefined && !/^\d+$/.test(s))) return
  const fixed = Number(spec?.bookFixed ?? 1)
  const stride = Number(spec?.bookStride ?? 1)
  const header = [...table.tHead.rows[0].cells]
  const count = (header.length - fixed) / stride
  if (!Number.isInteger(fixed) || fixed < 0 || !Number.isInteger(stride) || stride < 1 ||
      !Number.isInteger(count) || count < 2 || header.some(c => c.tagName !== 'TH')) return
  const rows = [...table.rows]
  if (rows.some(row => row.cells.length !== header.length)) return

  // Measure the complete grid in its own pane. A single oversized group
  // still gets a local scrollbar. Ranges are half-open, in source order.
  function ranges() {
    const widths = header.map(cell => cell.getBoundingClientRect().width)
    if (widths.some(w => !w)) return []
    const sum = (start: number, end: number) =>
      widths.slice(start, end).reduce((a, b) => a + b, 0)
    const room = frame.clientWidth - sum(0, fixed) - 2
    const groups: number[][] = []
    let start = fixed
    let used = 0
    for (let i = fixed; i < widths.length; i += stride) {
      const width = sum(i, i + stride)
      if (i > start && used + width > room) {
        groups.push([start, i])
        start = i
        used = 0
      }
      used += width
    }
    groups.push([start, widths.length])
    return groups
  }

  function show(range?: number[]) {
    for (const row of rows) {
      for (let i = fixed; i < row.cells.length; i++) {
        row.cells[i].toggleAttribute('data-book-away', !!range && (i < range[0] || i >= range[1]))
      }
    }
  }
  return { ranges, show, auto: !!spec }
}

function button(label: string, className = '') {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = className
  el.textContent = label
  return el
}

function mount(table: HTMLTableElement) {
  const frame = table.parentElement!
  const en = /^en\b/i.test(frame.closest<HTMLElement>('[lang]')?.lang || '')
  const tools = document.createElement('div')
  tools.className = 'book-table-tools'
  const expand = button(en ? 'Full table' : '查看原表', 'book-table-expand')
  expand.setAttribute('aria-haspopup', 'dialog')
  const toggle = button(en ? 'Group columns' : '分组阅读', 'book-table-group')
  const previous = button('‹')
  const next = button('›')
  previous.setAttribute('aria-label', en ? 'Previous columns' : '上一组列')
  next.setAttribute('aria-label', en ? 'Next columns' : '下一组列')
  const select = document.createElement('select')
  select.setAttribute('aria-label', en ? 'Columns' : '选择列组')
  tools.append(toggle, previous, select, next, expand)
  const originalTabIndex = frame.getAttribute('tabindex')
  const grid = columns(table)
  let grouped = grid?.auto
  let groups: number[][] = []
  let anchor = 0
  let close: (() => void) | undefined

  function choose(index: number) {
    const range = groups[index]
    if (!range) return
    select.selectedIndex = index
    previous.disabled = index === 0
    next.disabled = index === groups.length - 1
    anchor = range[0]
    grid?.show(range)
    frame.scrollLeft = 0
  }
  previous.onclick = () => choose(select.selectedIndex - 1)
  next.onclick = () => choose(select.selectedIndex + 1)
  select.onchange = () => choose(select.selectedIndex)
  toggle.onclick = () => { grouped = !grouped; refresh() }

  function reset() {
    tools.remove()
    frame.classList.remove('book-table-long')
    frame.style.removeProperty('--book-tools-height')
    if (originalTabIndex === null) frame.removeAttribute('tabindex')
    else frame.setAttribute('tabindex', originalTabIndex)
  }

  function refresh() {
    if (close || !frame.clientWidth || !table.isConnected) return
    if (groups.length && !select.hidden) grid?.show()
    const wide = table.getBoundingClientRect().width > frame.clientWidth + 1 ||
      table.scrollWidth > frame.clientWidth + 1
    const long = table.rows.length > 8 && table.offsetHeight > window.innerHeight * 0.75
    groups = wide && grid ? grid.ranges() : []
    if (!wide && !long) return reset()
    if (!tools.isConnected) frame.prepend(tools)
    frame.classList.toggle('book-table-long', long)
    frame.tabIndex = 0
    toggle.hidden = groups.length < 2
    const active = !!grouped && !toggle.hidden
    toggle.setAttribute('aria-pressed', String(active))
    toggle.textContent = active ? (en ? 'All columns' : '全部列') : (en ? 'Group columns' : '分组阅读')
    previous.hidden = select.hidden = next.hidden = !active
    if (active) {
      select.replaceChildren(...groups.map(([a, b]) =>
        new Option((en ? 'Col. ' : '列 ') + (a + 1 === b ? b : (a + 1) + '–' + b))))
      choose(Math.max(0, groups.findIndex(([a, b]) => a <= anchor && anchor < b)))
    }
    frame.style.setProperty('--book-tools-height', tools.offsetHeight + 'px')
  }

  // Keep the dialog under the same language, theme and delegated link
  // handlers. Move the live table, never clone IDs, math or form state.
  expand.onclick = () => {
    const dialog = document.createElement('dialog')
    if (!dialog.showModal || close) return
    dialog.className = 'book-table-dialog'
    dialog.setAttribute('aria-label', expand.textContent!)
    const back = button(en ? 'Back to text' : '返回正文')
    const minus = button('−')
    const plus = button('+')
    minus.setAttribute('aria-label', en ? 'Zoom out' : '缩小表格')
    plus.setAttribute('aria-label', en ? 'Zoom in' : '放大表格')
    const scale = button('100%')
    scale.title = en ? 'Reset zoom' : '重置缩放'
    const bar = document.createElement('div')
    bar.className = 'book-table-tools'
    bar.append(back, minus, scale, plus)
    const viewport = document.createElement('div')
    viewport.className = 'book-table-viewport'
    viewport.tabIndex = 0
    const sheet = document.createElement('div')
    sheet.className = frame.className
    sheet.classList.remove('book-table-long')
    viewport.append(sheet)
    dialog.append(bar, viewport)
    const { scrollLeft, scrollTop, offsetHeight } = frame
    const height = frame.style.height
    frame.style.height = offsetHeight + 'px'
    frame.append(dialog)
    grid?.show()
    sheet.append(table)
    let zoom = 100
    function resize(value: number) {
      zoom = value
      sheet.style.setProperty('zoom', String(zoom / 100))
      scale.textContent = zoom + '%'
      minus.disabled = zoom <= 50
      plus.disabled = zoom >= 200
    }
    minus.onclick = () => resize(zoom - 10)
    plus.onclick = () => resize(zoom + 10)
    scale.onclick = () => resize(100)
    close = () => {
      if (!close) return
      close = undefined
      if (dialog.open) dialog.close()
      // A route or peer replacement may already have removed the dialog.
      // Never reinsert an old article into a recycled frame.
      if (dialog.parentElement === frame && table.parentElement === sheet) frame.append(table)
      dialog.remove()
      frame.style.height = height
      refresh()
      frame.scrollTo(scrollLeft, scrollTop)
      if (expand.isConnected) expand.focus({ preventScroll: true })
    }
    back.onclick = close
    dialog.onclose = close
    dialog.onclick = event => {
      if (event.target === dialog || (event.target instanceof Element && event.target.closest('a'))) close?.()
    }
    dialog.showModal()
    viewport.focus({ preventScroll: true })
  }

  // Changing the toolbar or the set of visible cells can itself resize the
  // table. Wait until the observer has delivered the current batch.
  let pending = 0
  function schedule() {
    if (!pending) pending = requestAnimationFrame(() => { pending = 0; refresh() })
  }
  const sizes = new ResizeObserver(schedule)
  sizes.observe(frame)
  sizes.observe(table)
  window.addEventListener('resize', schedule)
  const beforePrint = () => close?.()
  window.addEventListener('beforeprint', beforePrint)
  return () => {
    sizes.disconnect()
    cancelAnimationFrame(pending)
    window.removeEventListener('resize', schedule)
    window.removeEventListener('beforeprint', beforePrint)
    close?.()
    grid?.show()
    reset()
  }
}

// VitePress replaces the article on navigation and the peer pane arrives
// independently by v-html. Ignore mutations from our own controls.
function scan() {
  for (const [table, dispose] of mounted) {
    if (!table.isConnected) { dispose(); mounted.delete(table) }
  }
  for (const table of document.querySelectorAll<HTMLTableElement>(selector)) {
    if (!mounted.has(table) && !table.parentElement!.closest('table, dialog')) {
      mounted.set(table, mount(table))
    }
  }
}
onMounted(() => {
  if (typeof ResizeObserver === 'undefined') return
  observer = new MutationObserver(records => {
    if (records.some(r => [...r.addedNodes, ...r.removedNodes].some(n =>
      n instanceof Element && (n.matches('table') || n.querySelector('table'))))) scan()
  })
  observer.observe(document.body, { subtree: true, childList: true })
  scan()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  for (const dispose of mounted.values()) dispose()
  mounted.clear()
})
</script>

<template><span hidden aria-hidden="true" /></template>

<style>
.vp-doc .book-table-tools {
  position: sticky;
  inset: 0 auto auto 0;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: .3rem;
  box-sizing: border-box;
  width: 100%;
  padding: .35rem 0;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
  font: 500 .85rem/1.5 var(--vp-font-family-base);
}
.vp-doc .book-table-tools :is(button,select) {
  min-height: 2rem;
  min-width: 2rem;
  max-width: 100%;
  padding: .2rem .45rem;
  border: 1px solid var(--vp-c-divider);
  border-radius: .4rem;
  background: var(--vp-c-bg-soft);
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.vp-doc .book-table-tools select { appearance: auto; }
.vp-doc .book-table-tools :disabled { opacity: .45; cursor: default; }
.vp-doc .book-table-tools :enabled:hover { color: var(--vp-c-brand-1); }
.vp-doc .book-table-tools :focus-visible { outline: 2px solid var(--vp-c-brand-1); }
.vp-doc dialog.book-table-dialog {
  width: 96vw;
  max-width: 96vw;
  height: 94dvh;
  max-height: 94dvh;
  margin: auto;
  padding: .65rem;
  box-sizing: border-box;
  border: 1px solid var(--vp-c-divider);
  border-radius: .8rem;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
}
.vp-doc dialog.book-table-dialog[open] { display: flex; flex-direction: column; }
.vp-doc dialog.book-table-dialog::backdrop { background: rgb(0 0 0 / 48%); }
.vp-doc .book-table-viewport { overflow: auto; overscroll-behavior: contain; flex: 1; }
.vp-doc .book-table-dialog .book-table-viewport > .book-table {
  overflow: visible;
  max-height: none;
  margin: 0;
}
@media screen {
  html:has(dialog.book-table-dialog[open]) { overflow: hidden; }
  .vp-doc .book-table [data-book-away], .vp-doc .book-table-tools [hidden] { display: none !important; }
  .vp-doc .book-table.book-table-long { max-height: 76svh; overflow: auto; }
  .vp-doc .book-table.book-table-long > table > thead {
    position: sticky;
    top: var(--book-tools-height, 0px);
    z-index: 2;
    background: var(--vp-c-bg-soft);
  }
}
@media print {
  .vp-doc .book-table-tools { display: none !important; }
  .vp-doc .book-table { overflow: visible !important; max-height: none !important; }
  .vp-doc .book-table:not(.book-table--mixal) > table:not(.puzzle-grid) :is(th, td, code) {
    white-space: normal;
    overflow-wrap: anywhere;
    min-width: 0;
    padding-inline: .15em;
    font-size: 9pt;
  }
}
</style>
