type Token = {
  type: string
  content: string
  children?: Token[] | null
  attrJoin(name: string, value: string): void
}

type State = {
  tokens: Token[]
}

type Markdown = {
  core: {
    ruler: {
      push(name: string, rule: (state: State) => void): void
    }
  }
}

export default function figureLayout(md: Markdown) {
  md.core.ruler.push('book_figure_layout', (state) => {
    const tokens = state.tokens
    for (let i = 0; i < tokens.length - 2; i++) {
      if (tokens[i].type !== 'paragraph_open' || tokens[i + 1].type !== 'inline') continue
      const children = tokens[i + 1].children ?? []
      let imgCount = 0
      let hasInlineGlyph = false
      let textParts: string[] = []

      for (const ch of children) {
        if (ch.type === 'image') {
          imgCount++
        } else if (ch.type === 'html_inline') {
          const imgs = ch.content.match(/<img\b[^>]*>/gi)
          if (imgs) {
            imgCount += imgs.length
            if (imgs.some((tag) => /\b(?:inline-glyph|inline-diagram|tree-glyph)\b|vertical-align\s*:\s*middle/i.test(tag))) {
              hasInlineGlyph = true
            }
          }
          const stripped = ch.content
            .replace(/<img\b[^>]*>/gi, '')
            .replace(/<\/?(?:a|span|br|sub|sup|em|strong|b|i)\b[^>]*>/gi, '')
          if (stripped.trim()) textParts.push(stripped)
        } else if (ch.type === 'text' || ch.type === 'code_inline') {
          textParts.push(ch.content)
        } else if (ch.type === 'math_inline') {
          textParts.push(ch.content)
        }
      }

      if (imgCount === 0 || hasInlineGlyph) continue

      const residual = textParts
        .join('')
        .replace(/[\s\u3000\u00a0]+/g, '')
        .trim()

      if (imgCount >= 2 && residual.length <= 40) {
        tokens[i].attrJoin('class', 'book-figure book-figure--row')
      } else if (imgCount === 1 && residual.length === 0) {
        tokens[i].attrJoin('class', 'book-figure')
      } else if (imgCount === 1 && residual.length <= 18) {
        tokens[i].attrJoin('class', 'book-figure book-figure--labeled')
      }
    }
  })
}
