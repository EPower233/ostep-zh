import type { MarkdownRenderer } from 'vitepress'

type Token = Parameters<MarkdownRenderer['renderer']['renderToken']>[0][number]
const tableCode = new WeakSet<Token>()

function cellText(token: Token) {
  return (token.children ?? [])
    .map(child => child.type === 'html_inline' ? '' : child.content)
    .join('').trim()
}

// Identify the optional fields by name. Several listings omit LOC or the
// line number, one starts with a machine word, and one ends in punched data.
function mixField(text: string) {
  if (/^(行号|line|#)$/i.test(text)) return 'line'
  if (/^(loc|标号|label|方案)$/i.test(text)) return 'loc'
  if (/^(op|opcode|操作|指令)$/i.test(text)) return 'op'
  if (/^(address|addr|地址|操作数)$/i.test(text)) return 'addr'
  if (/^(次数|频次|times|freq|count)$/i.test(text)) return 'times'
  if (/^(注释|说明|comment|remarks?)$/i.test(text)) return 'note'
  if (/^(汇编后的指令|汇编指令|assembled|word)$/i.test(text)) return 'word'
  if (text === '卡片上穿孔的字符') return 'extra'
  return ''
}

function tableClass(columns: number, rows: number, axis: boolean, grid = false) {
  let cls = 'book-table'
  if (columns >= 10) cls += ' book-table--dense'
  else if (columns >= 7) cls += ' book-table--compact'
  if (grid) cls += ' book-table--grid'
  if (axis && columns >= 7 && rows > 1) cls += ' book-table--axis'
  if (rows >= 25 || (columns >= 7 && rows >= 18)) cls += ' book-table--long'
  return cls
}

// Only independent columns can be read in successive blocks. A numeric
// top row alone is not enough: it may be the input to a sorting trace.
function seriesClass(labels: string[]) {
  if (labels.join('|') === 'n|H_n|B_n|F_n|n') return 'book-table--panels has-end-labels'
  if (labels.join('|') === 'R=|0|1|2|3 或更大') return 'book-table--series'
  if (labels.length === 4 && labels.every(v => /^\d+\/29 \\sim \d+\/29$/.test(v))) return 'book-table--panels'
  // Vol. 4A, exercise 14. Each answer compares two complete Latin squares.
  if (labels.join('|') === '(a)|(b)|(c)|(d)|(e)') return 'book-table--panels book-table--latin'
  if (labels.join('|') === '(a)|(a)|(c)|(c)|(e)|(e)') return 'book-table--panels book-table--latin in-pairs'
  // §4.6.3 table 1 is read down each column. Its first row is data.
  if (labels.join('|') === '23|163|229|319|371|413|453|553|599|645|707|741|813|849|903') {
    return 'book-table--panels book-table--values'
  }
  if (labels.length < 6) return ''
  const [key, ...values] = labels
  // An interval such as [1 .. 12] is one cell. Keep it intact and wrap
  // independent n columns in groups with their m axis on narrow screens.
  if (/^m\s*[/／]\s*n$/.test(key) && values.every((value, index) => value === String(index + 1))) {
    return 'book-table--series book-table--grid'
  }
  if (key === '形状' && labels[6] === '全非平面（手性）') return 'book-table--series in-pairs'
  if (key === '内存位置' && labels[1] === '直链 INFO' && labels[4] === '循环链 INFO' && labels[7] === '双链 INFO') {
    return 'book-table--series has-link-fields'
  }
  const repeated = (count: number) => labels.length % count === 0
    && labels.every((label, i) => label === labels[i % count])
  if (key === '滞后 (l, k)' && repeated(1)) return 'book-table--panels'
  if (labels.every(v => /^\d+\\Rightarrow\d+$/.test(v))) return 'book-table--panels'
  if (['h_s', 'r', '图表循环'].includes(key) && repeated(2)) return 'book-table--panels in-pairs'
  if ((['存储库大小', 'k'].includes(key) && repeated(3))
      || (labels.length % 3 === 0 && labels.every((label, i) =>
        i % 3 === 0 ? /^[CULD].*\(f\)$/.test(label) : label === (i % 3 === 1 ? '类' : '函数')))) {
    return 'book-table--panels in-triples'
  }
  const numeric = /^(?:[Nnkp]=?|长度|位置|答卷|给定|m\s*\/\s*n|F\(\\alpha\),G\(\\beta\))$/.test(key)
  if (numeric && values.every(v => /^(?:\d+(?:[.^]\d+)?|\\cdots)$/.test(v))) return 'book-table--series'
  if (key === 'n=' && values.at(-1) === '' && values.slice(0, -1).every(v => /^\d+$/.test(v))) return 'book-table--series'
  if (!key && values.every(v => /^(?:[nc]=\d+|r\(d,\d*d\))$/.test(v))) return 'book-table--series'
  if (!key && values[0] === 'z' && values.slice(1, -1).every(v => /^z\^\{\d+\}$/.test(v))) return 'book-table--series'
  if (key === 'n' && values.every(v => /^(?:\\overline )?[Vc]_\{\d+\}\(n\)$/.test(v))) return 'book-table--series'
  if (key === 'n' && values.every(v => v.includes('\\genfrac{\\langle}{\\rangle}'))) return 'book-table--series'
  if (key === 'S' && values.every(v => /^T=\d+$/.test(v))) return 'book-table--series'
  return ''
}

function markdownTable(tokens: Token[], start: number) {
  const fields: string[] = []
  const labels: string[] = []
  const headers: Token[] = []
  const prose = new Set<number>()
  let hanLabels = 0
  let col = 0
  let rows = 0
  let mix = false
  let splitTimes = false
  let pairedImages = false
  let trace = false
  let series = ''
  let grid = true
  let axis = true
  let array = false
  for (let i = start + 1; i < tokens.length && tokens[i].type !== 'table_close'; i++) {
    const t = tokens[i]
    if (t.type === 'tr_open') {
      col = 0
      rows++
    } else if (t.type === 'thead_close') {
      mix = fields.includes('op') && fields.includes('addr') && !fields.includes('') && fields.length >= 3 && fields.length <= 7
      pairedImages = labels.length === 3 && labels[1] === '组合前' && labels[2] === '组合后'
      trace = labels[0] === '经过步骤' || (labels[1] === '(' && labels[labels.length - 1] === ')')
      series = seriesClass(labels)
      if (series.endsWith('book-table--values')) {
        // Markdown reserves the first row for headings. Here it contains
        // values like every other row, with neither column nor row labels.
        axis = false
        for (const cell of tokens.slice(start, i)) {
          if (cell.type === 'th_open' || cell.type === 'th_close') cell.tag = 'td'
        }
      } else if (trace || series) headers.forEach(header => header.attrSet('scope', 'col'))
      if (mix) headers.forEach((header, n) => header.attrSet('class', 'mix-' + fields[n]))
    } else if (t.type === 'th_open') {
      const text = cellText(tokens[i + 1])
      if (/^[\u3400-\u9fff]{1,5}$/.test(text)) hanLabels++
      labels.push(text)
      fields.push(mixField(text))
      headers.push(t)
      if (col && text.length > 6) grid = false
      col++
    } else if (t.type === 'td_open') {
      const field = fields[col]
      if (field === 'addr' || labels[0] === '时间') {
        for (const child of tokens[i + 1].children ?? []) {
          if (child.type === 'code_inline') tableCode.add(child)
        }
      }
      if ((trace || series.startsWith('book-table--series')) && !col) t.attrSet('role', 'rowheader')
      if (series.endsWith('has-end-labels') && (!col || col === labels.length - 1)) t.attrSet('role', 'rowheader')
      if (pairedImages) {
        t.attrSet('data-column', labels[col])
      } else if (mix) {
        if (field === 'times' && cellText(tokens[i + 1]).length > 2) splitTimes = true
        if (field === 'addr') {
          const length = cellText(tokens[i + 1]).length
          if (length >= 16) splitTimes = true
          if (length >= 17) t.attrSet('class', 'mix-extended')
          else if (length >= 9) t.attrSet('class', 'mix-long')
        }
        if (field !== 'loc' && field !== 'op' && field !== 'addr') t.attrSet('class', 'mix-' + field)
      } else {
        const text = cellText(tokens[i + 1])
        if (text.includes('\\begin{gathered}')) array = true
        // A space groups thousands in large values. Keep the number intact,
        // while longer sequences such as the sixteen sorting keys can wrap.
        if (/^\d{1,3}(?: \d{3}){1,6}$/.test(text)) t.attrSet('class', 'table-number')
        if (!col && text.length > 12) axis = false
        if (col && text.length > 6) grid = false
        // One representative cell sets a lower bound on the entire text
        // column, avoiding single-character lines next to a wide formula.
        if (!prose.has(col) && (text.match(/[\u3400-\u9fff]/g)?.length ?? 0) >= 4) {
          prose.add(col)
          t.attrSet('class', 'table-prose')
        }
      }
      col++
    }
  }
  if (pairedImages) return 'book-table book-table--paired'
  if (!mix) {
    if (labels.length === 4 && labels[1] === '第一步' && labels[3] === '第三步') {
      return 'book-table book-table--ruled book-table--stages'
    }
    if (fields.length <= 10) headers.forEach((header, n) => {
      if ((labels[n].match(/[\u3400-\u9fff]/g)?.length ?? 0) >= 4) header.attrSet('class', 'table-label')
    })
    const cls = tableClass(fields.length, rows, axis, grid && fields.length >= 10)
    if (hanLabels >= 20) return cls + ' book-table--matrix'
    const ruled = cls + ' book-table--ruled'
    if (trace) return ruled + (labels[0] === '经过步骤' ? ' book-table--trace' : ' book-table--permutation')
    if (series) return ruled + ' ' + series
    if (labels[0] === '磁带' || labels.includes('回卷时间') || labels.every((v, i) => v === 'T' + (i + 1))) {
      return ruled + ' book-table--tapes'
    }
    if (labels[1] === '#0' && labels[16] === '#f') return ruled + ' book-table--characters'
    if (labels[1]?.startsWith('\\begin{vmatrix}n')) return ruled + ' book-table--counts'
    if (labels[4]?.startsWith('\\mathit{mate}')) return ruled + ' book-table--mates'
    return array && fields.length < 7 ? ruled + ' book-table--dense' : ruled
  }

  let cls = 'book-table book-table--mixal'
  for (const field of ['line', 'times']) {
    if (fields.includes(field)) cls += ' has-' + field
  }
  if (!fields.includes('loc')) cls += ' no-loc'
  if (splitTimes && fields.includes('times')) cls += ' split-times'
  return cls
}

// Count the source columns (including spans), not KaTeX's generated nodes.
// Layout and puzzle tables retain the positioning specified in the book.
function htmlClass(tag: string, body: string) {
  if (/\bpuzzle-grid\b|\bsat-grid389\b/.test(tag)) return 'book-table book-table--board'
  if (/\btaocp-mix-table\b|border-collapse:\s*separate|\bdata-permutation-(?:cycle|order)\b/.test(tag)) return 'book-table'
  if (/\bdata-(?:selection|natural)-table\b/.test(tag) || /\bdata-(?:shell|merge)-state=/.test(body)) {
    return 'book-table book-table--sorting'
  }
  let rows = 0
  let columns = 0
  for (const row of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    rows++
    let count = 0
    for (const [cell] of row[1].matchAll(/<t[dh]\b[^>]*>/gi)) {
      count += Number(/\bcolspan=["']?(\d+)/i.exec(cell)?.[1] ?? 1)
    }
    columns = Math.max(columns, count)
  }
  const axis = /\bsat-stuck-faults\b/.test(tag)
    || (/<thead\b/i.test(body) && !/\browspan=/i.test(body) && !/data-binary-merge-table|binary-matrix/.test(tag))
  const cls = tableClass(columns, rows, axis)
  // Border lines convey structure in boards, fault grids, memory diagrams
  // and schedules. Ordinary data tables use three horizontal rules.
  const framed = /binary-matrix|sat-(?:stuck-faults|linked-cells|schedule|mem117)|32 字节|taocp-hash-table/.test(tag)
  // §7.2.2.2 (117). Repeat the memory address and value labels on continuations.
  if (/\bid=["']sat-mem117["']/.test(tag)) return cls + ' book-table--series'
  if (framed || !/<thead\b/i.test(body)) return cls
  const ruled = cls + ' book-table--ruled'
  if (/<th colspan="4">(?:各个调味品的编码|叠加编码)<\/th>/.test(body)) return ruled + ' book-table--codes'
  if (columns < 6 || /(?:colspan|rowspan)=/i.test(body)) return ruled
  const head = body.slice(0, body.indexOf('</thead>'))
  const labels = [...head.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)]
    .map(match => match[1].replace(/<[^>]*>|\u200b/g, '').trim())
  const series = seriesClass(labels)
  return series ? ruled + ' ' + series : ruled
}

export default function readableTables(md: MarkdownRenderer) {
  const { renderer } = md
  const open = renderer.rules.table_open
  const close = renderer.rules.table_close
  const htmlBlock = renderer.rules.html_block
  const code = renderer.rules.code_inline

  // Allow a narrow line to break at the argument list or between MMIX
  // constants. A wbr preserves the exact source when selecting and copying.
  if (code) renderer.rules.code_inline = (tokens, index, options, env, self) => {
    const html = code(tokens, index, options, env, self)
    if (!tableCode.has(tokens[index])) return html
    if (/^ASSIGN\(BUF\d+\)$/.test(tokens[index].content)) return html.replace('ASSIGN(', 'ASSIGN<wbr>(')
    return html.replace(/(#[\da-f]{16}(?:\||&amp;))/i, '$1<wbr>')
  }

  renderer.rules.table_open = (tokens, index, options, env, self) => {
    const table = open?.(tokens, index, options, env, self) ?? self.renderToken(tokens, index, options)
    const cls = markdownTable(tokens, index)
    // Keyboard focus belongs on the scroll container, not on its table.
    return '<div class="' + cls + '">\n' + table.replace(' tabindex="0"', '')
  }
  renderer.rules.table_close = (tokens, index, options, env, self) => {
    const table = close?.(tokens, index, options, env, self) ?? self.renderToken(tokens, index, options)
    return table + '</div>\n'
  }
  renderer.rules.html_block = (tokens, index, options, env, self) => {
    const html = htmlBlock?.(tokens, index, options, env, self) ?? tokens[index].content
    // A Markdown image in a cell can split a table over multiple HTML tokens.
    // Open/close independently so that the SVG and all its data rows stay together.
    return html.replace(/<\/?table\b[^>]*>/gi, (tag, offset: number) => {
      if (tag[1] === '/') return tag + '</div>'
      const end = html.indexOf('</table>', offset)
      const body = html.slice(offset + tag.length, end === -1 ? undefined : end)
      return '<div class="' + htmlClass(tag, body) + '">' + tag
    })
  }
}
