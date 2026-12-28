import type { MarkdownRenderer } from 'vitepress'

type Token = Parameters<MarkdownRenderer['renderer']['renderToken']>[0][number]

function isProseComparison(tokens: Token[], start: number): boolean {
  let longRows = 0
  let lengths: number[] = []
  for (let i = start + 1; i < tokens.length && tokens[i].type !== 'table_close'; i++) {
    const token = tokens[i]
    if (token.type === 'tr_open') lengths = []
    if (token.type === 'td_open') {
      const text = (tokens[i + 1]?.children ?? []).map(child => child.content).join('')
      lengths.push(text.trim().length)
    }
    if (token.type === 'tr_close' && lengths.length === 2 && lengths.every(length => length >= 40)) {
      longRows++
    }
  }
  return longRows >= 2
}

function isUniformCellGrid(tokens: Token[], start: number): boolean {
  let maxCols = 0
  let rowCols = 0
  let cellCount = 0
  for (let i = start + 1; i < tokens.length && tokens[i].type !== 'table_close'; i++) {
    const token = tokens[i]
    if (token.type === 'tr_open') rowCols = 0
    if (token.type === 'th_open' || token.type === 'td_open') {
      rowCols++
      cellCount++
      const text = (tokens[i + 1]?.children ?? []).map(child => child.content).join('').trim()
      if (text.length > 6) return false
    }
    if (token.type === 'tr_close' && rowCols > maxCols) maxCols = rowCols
  }
  return cellCount >= 4 && maxCols >= 10
}

function tableHeaders(tokens: Token[], start: number): string[] {
  const headers: string[] = []
  let inHead = false
  for (let i = start + 1; i < tokens.length && tokens[i].type !== 'table_close'; i++) {
    const token = tokens[i]
    if (token.type === 'thead_open') inHead = true
    else if (token.type === 'thead_close') break
    else if (inHead && token.type === 'th_open') {
      const text = (tokens[i + 1]?.children ?? []).map(child => child.type === 'html_inline' ? '' : child.content).join('').trim().toLowerCase()
      headers.push(text)
    }
  }
  return headers
}

function isCostTable(headers: string[]) {
  // The first field may be the algorithm's name or an empty heading.
  return headers.length === 3
    && /^(代价|成本|耗费|cost)$/.test(headers[1])
    && /^(次数|执行次数|频次|times|count|frequency|executions)$/.test(headers[2])
}

function detectMixalListing(headers: string[]) {
  if (headers.length < 3 || headers.length > 7) return { isMixal: false }
  const hasLoc = headers.some(h => /^(loc|标号|label)$/.test(h))
  const hasOp = headers.some(h => /^(op|opcode|操作|指令)$/.test(h))
  const hasAddr = headers.some(h => /^(address|addr|地址|操作数)$/.test(h))
  const hasLine = headers.some(h => /^(行号|line|#)$/.test(h))
  const hasComment = /^(注释|说明|comments?|remarks?)$/.test(headers[headers.length - 1])
  const hasAssembled = /^(汇编后的指令|汇编指令|assembled|word)$/.test(headers[0])
  const isMixal = (hasLoc && hasOp) || (hasOp && hasAddr) || (hasLine && hasOp && hasComment)
  const hasTimes = headers.some(h => /^(次数|频次|times|freq|count)$/.test(h))
  return { isMixal, hasTimes, hasAssembled, hasLine, hasComment }
}

export default function readableTables(md: MarkdownRenderer) {
  const { renderer } = md
  const open = renderer.rules.table_open
  const close = renderer.rules.table_close
  const htmlBlock = renderer.rules.html_block

  renderer.rules.table_open = (tokens, index, options, env, self) => {
    const table = open?.(tokens, index, options, env, self) ?? self.renderToken(tokens, index, options)
    let modifiers = ''
    const headers = tableHeaders(tokens, index)
    const mixal = detectMixalListing(headers)
    if (isCostTable(headers)) {
      modifiers += ' book-table--cost'
    } else if (mixal.isMixal) {
      modifiers += ' book-table--mixal'
      if (mixal.hasTimes) modifiers += ' book-table--mixal-timed'
      if (mixal.hasComment) modifiers += ' book-table--mixal-comment'
      if (mixal.hasAssembled) modifiers += ' book-table--mixal-assembled'
      else if (!mixal.hasLine) modifiers += ' book-table--mixal-unnumbered'
    } else {
      if (isProseComparison(tokens, index)) modifiers += ' book-table--comparison'
      if (isUniformCellGrid(tokens, index)) modifiers += ' book-table--grid'
    }
    return `<div class="book-table${modifiers}">\n${table}`
  }
  renderer.rules.table_close = (tokens, index, options, env, self) => {
    const table = close?.(tokens, index, options, env, self) ?? self.renderToken(tokens, index, options)
    return `${table}</div>\n`
  }
  renderer.rules.html_block = (tokens, index, options, env, self) => {
    const html = htmlBlock?.(tokens, index, options, env, self) ?? tokens[index].content
    return html.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, '<div class="book-table">$&</div>')
  }
}
