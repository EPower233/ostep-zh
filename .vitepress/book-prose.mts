import type MarkdownIt from 'markdown-it'
import type Token from 'markdown-it/lib/token.mjs'

const letters = 'abcdefghijklmnopqrstuvwxyz'.split('')
const roman = 'i ii iii iv v vi vii viii ix x xi xii xiii xiv xv xvi xvii xviii xix xx'.split(' ')
const numbers = Array.from({ length: 32 }, (_, i) => String(i + 1))
const orders = [letters, roman, numbers]
const markers = /\(([a-z]|[ivx]{2,5}|\d{1,2}|[a-g](?:, ?[a-g]){1,3})\)(?=[ \t\u3000])/g
const afterSentence = /[。！？；：?!;:]\s*$|\.\s+$/

type Mark = { label: string; part: number; start: number; end: number; first: boolean; selected: boolean }

// The examples, citations and equation numbers also contain parenthesised
// letters or numbers. Require a real item at the start of a paragraph, or a
// sequence separated by punctuation. Never split an inline link, code or math.
function boundaries(tokens: Token[], answer: boolean) {
  const marks: Mark[] = []
  let nested = 0
  let text = ''
  for (const [part, token] of tokens.entries()) {
    nested += token.nesting
    if (nested === 0 && token.type === 'text') {
      for (const m of token.content.matchAll(markers)) {
        const before = text + token.content.slice(0, m.index)
        const first = !before.trim()
        const label = m[1]
        if (label.includes(',') && (!first || !answer)) continue
        const prompt =
          label === 'a' &&
          /(?:证明|计算|要求|恰有|强制|考虑|我们有|解数为|选项为|结果为|这样得到)\s*$/.test(before)
        if (!first && !prompt && !afterSentence.test(before) && !/[）)]$/.test(before)) continue
        marks.push({
          part,
          label,
          start: m.index!,
          end: m.index! + m[0].length,
          first,
          selected: first && !/^\d/.test(label),
        })
      }
    }
    // Preserve sentence boundaries across text tokens, without peeking inside
    // a math span or mistaking the end of a link for paragraph punctuation.
    if (token.type === 'text') text = (text + token.content).slice(-64)
    else if (token.type === 'softbreak') text += '\n'
    else text += '·'
  }
  for (const seq of orders) {
    for (let i = 0; i < marks.length; i++) {
      const start = seq.indexOf(marks[i].label)
      if (start !== 0 && (!marks[i].first || start < 0)) continue
      let j = i + 1
      while (j < marks.length && marks[j].label === seq[start + j - i]) j++
      if (j > i + 1) for (let k = i; k < j; k++) marks[k].selected = true
    }
  }
  return marks.filter((m) => m.selected)
}

function clone(t: Token) {
  return Object.assign(Object.create(Object.getPrototypeOf(t)), t) as Token
}

export default function bookProse(md: MarkdownIt) {
  md.core.ruler.push('book_question_parts', (state) => {
    if (!state.env?.relativePath?.startsWith('volume') || state.env.indexingHeadings) return
    const out: Token[] = []
    const all = state.tokens
    let htmlDepth = 0
    for (let i = 0; i < all.length; i++) {
      const [open, body, close] = [all[i], all[i + 1], all[i + 2]]
      // Markdown can also appear between raw HTML tags, e.g. the (a) and (b)
      // caption for two diagrams. Let that container determine its layout.
      if (open.type === 'html_block') {
        for (const tag of open.content.matchAll(/<(\/?)(?:div|figure|table|details|aside)\b[^>]*>/gi)) {
          htmlDepth = Math.max(0, htmlDepth + (tag[1] ? -1 : 1))
        }
      }
      if (
        htmlDepth ||
        open.type !== 'paragraph_open' ||
        open.hidden ||
        open.level !== 0 ||
        open.attrs ||
        body?.type !== 'inline' ||
        !body.children ||
        !body.content.includes('(') ||
        /^\([a-z]{1,5}\)\s*(?:[和及或]\s*\(|的(?:选择|证明|结论|结果)|部分在)/.test(body.content) ||
        close?.type !== 'paragraph_close' ||
        body.children.some((t) => t.type === 'html_inline' && !/^<img\b/.test(t.content))
      ) {
        out.push(open)
        continue
      }
      const marks = boundaries(body.children, state.env.relativePath.includes('/answers/'))
      if (!marks.length) {
        out.push(open)
        continue
      }

      let chunks: Token[] = []
      let label = ''
      const flush = () => {
        if (!chunks.length) return
        const start = clone(open)
        if (label) {
          start.attrJoin('class', 'book-subpart')
          if (label.includes(',')) start.attrJoin('class', label.length > 4 ? 'multi-marker' : 'pair-marker')
          else if (label.length > 2) start.attrJoin('class', 'long-marker')
        }
        const mid = clone(body)
        mid.children = chunks
        out.push(start, mid, clone(close))
        chunks = []
      }

      for (const [part, item] of body.children.entries()) {
        const starts = marks.filter((mark) => mark.part === part)
        if (!starts.length) {
          chunks.push(item)
          continue
        }
        let from = 0
        function append(to: number) {
          const content = item.content.slice(from, to)
          if (content) chunks.push(Object.assign(clone(item), { content }))
        }
        for (const mark of starts) {
          append(mark.start)
          flush()
          label = mark.label
          const tag = new state.Token('html_inline', '', 0)
          tag.content = `<span class="part-label">(${label})</span>`
          chunks.push(tag)
          from = mark.end
        }
        append(item.content.length)
      }
      flush()
      i += 2
    }
    state.tokens = out
  })
}
