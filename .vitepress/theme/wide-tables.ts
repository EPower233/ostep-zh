import { paperTables } from '../paper-tables.mjs'

// Two reference tables have more columns than a page can hold. Keep the
// original cells in order and give every group the same row identifiers.
// Column ranges here are zero-based and half open, including merged headers.
type Group = { label: string; fixed: number; first: number; end: number }

function subsets(count: number, capacity: number) {
  const n = Math.ceil(count / Math.max(1, capacity))
  return Array.from({ length: n }, (_, i) => [Math.round((i * count) / n), Math.round(((i + 1) * count) / n)])
}

function circuit(names: string[], widths: number[], available: number) {
  const capacity = Math.floor((available - widths[0] - widths[1]) / Math.max(...widths.slice(2)))
  return subsets(names.length, capacity).map(([a, b]) => ({
    label: a + 1 === b ? names[a] : names[a] + ' – ' + names[b - 1],
    fixed: 2,
    first: 2 + a * 2,
    end: 2 + b * 2,
  }))
}

function spectral(widths: number[], available: number) {
  const groups: Group[] = []
  const sum = (i: number, j: number) => widths.slice(i, j).reduce((a, b) => a + b)
  const fixed = available > sum(0, 8) ? 3 : 1
  if (fixed === 1) groups.push({ label: '参数 a, m', fixed, first: 1, end: 3 })
  for (const [i, name] of ['ν²', 'lg ν', 'μ'].entries()) {
    const column = 3 + 5 * i
    // Allow room for the label of the last row under the μ group.
    const left = i === 2 ? Math.max(4.4, sum(0, fixed)) : sum(0, fixed)
    const room = available - left
    const capacity =
      room >= sum(column, column + 5) ? 5 : Math.floor(room / Math.max(...widths.slice(column, column + 5)))
    for (const [a, b] of subsets(5, capacity)) {
      const label = name + ' · ' + (a + 2) + (a + 1 === b ? '' : '–' + (b + 1))
      groups.push({ label, fixed, first: column + a, end: column + b })
    }
  }
  return groups
}

function arrow(icon: string, label: string) {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = icon
  button.setAttribute('aria-label', label)
  button.title = label
  return button
}

export function columnGroups(frame: HTMLElement, table: HTMLTableElement) {
  const faults = table.id === 'sat-stuck-faults'
  const rows = [...table.rows]
  const headers = [...rows[0].cells]
  if (
    faults
      ? headers.length !== 52 || rows[1]?.cells.length !== 100
      : headers.length !== 18 || rows.at(-1)?.cells[0]?.colSpan !== 13
  )
    return
  const names = faults
    ? headers.slice(2).map((th) => {
        const tex = th.querySelector<HTMLElement>('[data-tex]')?.dataset.tex || th.textContent?.trim() || ''
        return tex
          .replace(/_\{(\d)\}/g, (_, n) => '₀₁₂₃₄₅₆₇₈₉'[n])
          .replace(/\^\{(\d)\}/g, (_, n) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[n])
      })
    : []
  const cells = rows.map((row, i) => {
    let column = faults && i === 1 ? 2 : 0
    return [...row.cells].map((cell) => {
      const first = column
      column += cell.colSpan
      return { cell, first, end: column }
    })
  })
  if (cells.some((row) => row.at(-1)?.end !== (faults ? 102 : 18))) return
  const bar = document.createElement('div')
  const previous = arrow('‹', '上一组列')
  const next = arrow('›', '下一组列')
  const select = document.createElement('select')
  select.setAttribute('aria-label', faults ? '选择一组故障信号' : '选择谱检验指标')
  bar.className = 'book-columns'
  bar.append(previous, select, next)

  let widths: number[] = []
  let groups: Group[] = []
  let active = ''
  let selected = 0

  function show(index: number) {
    const group = groups[index]
    if (!group) return
    selected = index
    select.selectedIndex = index
    previous.disabled = !index
    next.disabled = index === groups.length - 1
    for (const row of cells) {
      for (const { cell, first, end } of row) {
        const hidden = first >= group.fixed && (first < group.first || end > group.end)
        if (cell.hidden !== hidden) cell.hidden = hidden
      }
    }
    if (!faults) {
      const footer = rows[rows.length - 1]
      footer.hidden = group.first < 13
      footer.cells[0].colSpan = group.fixed
    }
  }
  previous.onclick = () => show(selected - 1)
  next.onclick = () => show(selected + 1)
  select.onchange = () => show(select.selectedIndex)

  function needed(overflow: boolean) {
    const size = parseFloat(getComputedStyle(headers[0]).fontSize)
    if (!active) {
      if (!overflow) return false
      widths = headers.map((cell) => cell.getBoundingClientRect().width / size)
    }
    const available = (frame.clientWidth - 6) / size
    if (widths.reduce((a, b) => a + b) <= available) return false
    const anchor = groups[selected]?.first ?? 0
    groups = faults ? circuit(names, widths, available) : spectral(widths, available)
    selected = Math.max(
      0,
      groups.findIndex((g) => g.first <= anchor && g.end > anchor)
    )
    return true
  }

  function fold(on: boolean) {
    const plan = on ? groups.map((g) => g.label).join('|') : ''
    if (active === plan) return
    active = plan
    frame.classList.toggle('has-columns', on)
    if (on) {
      select.replaceChildren(...groups.map((group) => new Option(group.label)))
      table.before(bar)
      show(selected)
    } else {
      bar.remove()
      for (const row of cells) for (const { cell } of row) if (cell.hidden) cell.hidden = false
      if (!faults) {
        const footer = rows[rows.length - 1]
        footer.hidden = false
        footer.cells[0].colSpan = 13
      }
    }
  }
  // Browser printing needs all columns even if the current group is narrow.
  // Only create these continuations during a print job.
  let paper: HTMLElement | undefined
  function beforePrint() {
    if (paper || !table.isConnected) return
    const copy = table.cloneNode(true) as HTMLTableElement
    for (const element of copy.querySelectorAll('[hidden]')) element.removeAttribute('hidden')
    if (!faults) copy.rows[copy.rows.length - 1].cells[0].colSpan = 13
    paper = document.createElement('div')
    paper.className = 'book-table book-table--dense paper-only'
    paper.innerHTML = paperTables(copy.outerHTML).replace(' id="sat-stuck-faults"', '')
    frame.after(paper)
  }
  function afterPrint() {
    paper?.remove()
    paper = undefined
  }
  window.addEventListener('beforeprint', beforePrint)
  window.addEventListener('afterprint', afterPrint)
  function dispose() {
    window.removeEventListener('beforeprint', beforePrint)
    window.removeEventListener('afterprint', afterPrint)
    afterPrint()
  }
  return { needed, fold, dispose }
}
