import { renderToString } from 'katex'
import { parseDocument, DomUtils } from 'htmlparser2'
import type { Element } from 'domhandler'
import { flowMath } from './math-reader.mts'

// KaTeX stores each column of an aligned environment as one unbreakable
// vertical list. Reuse the author's rows and alignment points, but let the
// browser break a long expression at its own outer operators within a cell.
// Keep explicit row spacing and the contents of nested environments native.
const outer = /^\\begin\{(aligned|gathered|align\*)\}([\s\S]+)\\end\{\1\}\s*(?:\\tag\{[^{}]*\})?$/
const formula = '<span class="katex-html" role="math">'
const equation = '<span class="book-equation">'
const number = '<span class="katex-tag">'
const startCell = '<span class="katex-html" aria-hidden="true">'
const tail = '</span></span></span>'

function rowsOf(source: string) {
  let depth = 0
  let start = 0
  let nested = 0
  const rows: string[][] = [[]]
  const addCell = (i: number) => rows.at(-1)!.push(source.slice(start, i).trim())
  for (const m of source.matchAll(/\\(begin|end)\s*\{[^{}]+\}|\\(?:\\|&|\{|\})|[{}&%]/g)) {
    if (m[1]) nested += m[1] === 'begin' ? 1 : -1
    else if (m[0] === '{') depth++
    else if (m[0] === '}') depth--
    else if (m[0] === '%') return
    else if (!depth && !nested && (m[0] === '\\\\' || m[0] === '&')) {
      addCell(m.index!)
      start = m.index! + m[0].length
      if (m[0] === '\\\\') {
        if (/^\s*[\[*]/.test(source.slice(start))) return
        rows.push([])
      }
    }
  }
  addCell(source.length)
  // A final \\ is a terminator, not an extra empty row.
  if (rows.at(-1)?.length === 1 && !rows.at(-1)![0]) rows.pop()
  if (depth || nested || !rows.length || rows.some(r => !r.join(''))) return
  return rows
}

// Some transcriptions group the entire cell, including a leading empty
// atom in the right cell. Remove only a group that encloses *all* the
// source. Keep arguments, scripts, escaped braces and adjoining groups.
function ungroup(s: string) {
  while (s.startsWith('{') && s.endsWith('}')) {
    let depth = 0
    for (const m of s.matchAll(/\\.|[{}]/gs)) {
      if (m[0] === '{') depth++
      if (m[0] === '}' && --depth === 0 && m.index !== s.length - 1) return s
    }
    if (depth) return s
    s = s.slice(1, -1).trim()
  }
  return s
}

const relation = /^(?:[=<>]|\\(?:leq?|geq?|equiv|approx|sim|to|gets|leftarrow|rightarrow|longrightarrow|iff|in|vdash)(?![a-zA-Z]))/
const leading = /^(?:(?:\{\s*\}|\\(?:qquad|quad)\b)\s*)*/

// Additional alignment points may encode a table rather than a list of
// equations. Stack only identifiable independent pairs or their comments.
function additionalColumns(rows: string[][], n: number) {
  const notes = new Set<number>()
  for (let col = 2; col < n; col += 2) {
    const pairs = rows.map(r => [r[col] || '', r[col + 1] || '']).filter(([l,r]) => l || r)
    if (!pairs.length) return
    if (pairs.every(([l,r]) => (col + 1 === n ? !r : !l) && /\\text\s*\{/.test(l || r))) {
      notes.add(col)
    } else if (!pairs.every(([,r]) => relation.test(r.replace(leading, '')))) return
  }
  return notes
}

// A chain of binomials or operators can have no binary signs, hence no
// native breaks. Offer a break between whole factors in a long base. Use
// the original offsets so the markup of the factors is never serialized
// again. A fraction, root, subscript, fenced group or array stays atomic.
function factors(markup: string) {
  if (!/(?:class="(?:mop|mfrac)|class="mord">[+−]<)/.test(markup)) return markup
  const tree = parseDocument(markup, { withStartIndices: true, withEndIndices: true })
  const cuts = new Map<number, string>()
  for (const base of DomUtils.findAll(e => e.attribs.class === 'katex-base', tree.children)) {
    if (clean(DomUtils.textContent(base)).length < 17) continue
    const strut = children(base, 'katex-strut')[0]
    if (!strut || strut.endIndex == null || base.startIndex == null) continue
    const head = markup.slice(base.startIndex, strut.endIndex + 1)
    let previous = ''
    let length = 0
    for (const el of base.children) {
      if (el.type !== 'tag' || el.startIndex == null || el === strut) continue
      const kind = el.attribs.class?.split(' ')[0]
      const text = clean(DomUtils.textContent(el))
      if (!text) continue
      const fraction = kind === 'mord' && children(el, 'mfrac').length > 0
      const bigOp = kind === 'mop' && /∑|∏|∫|^exp$|^lim$/.test(text)
      if (length >= 4 && (previous === 'sign' ||
          ((bigOp || fraction) && !['mopen','mbin','mrel','mpunct'].includes(previous)))) {
        cuts.set(el.startIndex, '</span>' + head)
        length = 0
      }
      previous = kind === 'mord' && /^[+−]$/.test(text) && length ? 'sign' : kind
      length += text.length
    }
  }
  let out = ''
  let start = 0
  for (const [end, next] of cuts) {
    out += markup.slice(start, end) + next
    start = end
  }
  return out + markup.slice(start)
}

const clean = (s: string) => s.replace(/[\s\u200b]+/g, '')
const children = (el: Element, name: string) => DomUtils.getChildren(el).filter(
  (c): c is Element => c.type === 'tag' && c.attribs.class?.split(' ').includes(name)
)

// Read the glyphs from each cell of the unmodified, column-major rendering.
// If KaTeX changes its markup or any glyph would change, keep its original.
function glyphs(markup: string) {
  const tree = parseDocument(markup)
  const table = DomUtils.findOne(el => el.attribs.class === 'mtable', tree.children)
  if (!table) return []
  return table.children.filter((e): e is Element =>
    e.type === 'tag' && /^col-align-[clr]$/.test(e.attribs.class)
  ).map(c => {
    const stack = children(c, 'vlist-t')[0]
    const row = stack && children(stack, 'vlist-r')[0]
    const list = row && children(row, 'vlist')[0]
    return list ? list.children.filter(c => c.type === 'tag').map(c => clean(DomUtils.textContent(c))) : []
  })
}

export function alignedMath(tex: string, html: string, macros: Record<string,string>) {
  const match = tex.match(outer)
  if (!match || !html.includes(formula) || /\\(?:tag|hline|intertext|cr|nonumber|label|notag)\b/.test(match[2])) return html
  const source = rowsOf(match[2])
  if (!source) return html
  const rows = source.map(r => r.map(ungroup))
  const centered = match[1] === 'gathered'
  const n = Math.max(...rows.map(row => row.length))
  if (centered && n !== 1) return html
  const notes = additionalColumns(rows, n)
  if (!notes) return html
  const start = html.indexOf(formula) + formula.length
  const labeled = html.startsWith(equation, start)
  const last = labeled ? html.lastIndexOf('</span>' + number) : html.lastIndexOf(tail + '</p>')
  if (last < start) return html
  const original = glyphs(html)
  // KaTeX omits a row from later columns when the source lacks that
  // alignment point. An explicitly blank cell still consumes a slot.
  if (original.length !== n || original.some((col, i) => col.length !== rows.filter(r => r.length > i).length)) return html
  const indices = Array(n).fill(0)
  let lines = ''
  let left = 0
  for (const row of rows) {
    let cells = ''
    for (let col = 0; col < n; col++) {
      const expr = row[col] || ''
      let content = ''
      if (expr) {
        let rendered: string
        try {
          rendered = renderToString((col % 2 ? '{}' : '') + expr, {
            displayMode: true, output:'html', strict:'ignore', throwOnError:true, macros: { ...macros }
          })
        } catch { return html }
        const first = rendered.indexOf(startCell)
        if (first < 0 || !rendered.endsWith(tail)) return html
        content = rendered.slice(first + startCell.length, -tail.length)
      }
      const flow = factors(flowMath(content))
      const visible = clean(DomUtils.textContent(parseDocument(flow)))
      if (col < row.length && visible !== original[col][indices[col]++]) return html
      if (!(col % 2) && !notes.has(col)) left = Math.max(left, visible.length)
      if (n > 2 && !(col % 2)) {
        const kind = !expr && !row[col+1] ? ' math-blank' : notes.has(col) ? ' math-note' : ''
        cells += `<span class="math-pair${kind}">`
        if (col + 1 === n) cells += '<span class="math-cell"></span>'
      }
      cells += `<span class="math-cell">${flow}</span>`
      if (n > 2 && (col % 2 || col + 1 === n)) cells += '</span>'
    }
    lines += `<span class="math-row">${cells}</span>`
  }
  const pair = rows.some(r => r.some(s => /\\end\{pmatrix\}\s*\\times\s*\\begin\{pmatrix\}/.test(s)))
  const style = (centered ? 'math-center' : n === 1 ? 'math-right' : n > 2 ?
    'math-multi' + (left > 7 ? ' math-wide-key' : '') + (n > 4 && !notes.size ? ' math-many' : '') :
    left ? ('math-align' + (left > 7 ? ' math-long-left' : '')) : 'math-left') +
    (pair ? ' math-product' : '')
  const columns = n > 2 ? ` style="--math-pairs:${Math.ceil(n / 2)}"` : ''
  return html.slice(0, start + (labeled ? equation.length : 0)) +
    `<span class="math-lines ${style}"${columns}>${lines}</span>` + html.slice(last)
}
