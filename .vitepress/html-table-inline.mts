type Token = {
  type: string
  content: string
}

type State = {
  tokens: Token[]
  env: Record<string, unknown>
}

type Markdown = {
  renderInline(src: string, env?: Record<string, unknown>): string
  core: {
    ruler: {
      push(name: string, rule: (state: State) => void): void
    }
  }
}

export default function htmlTableInline(md: Markdown) {
  md.core.ruler.push('html_table_inline', (state) => {
    for (const token of state.tokens) {
      if (token.type !== 'html_block' || !token.content.includes('<table')) continue
      // Match the browser's table DOM before Vue compiles the page. An
      // implicit tbody can otherwise trigger hydration and lose static SVGs.
      token.content = token.content.replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, (table) => {
        if (/<(?:tbody|thead|tfoot)\b/i.test(table)) return table
        return table.replace(/(?:<tr\b[^>]*>[\s\S]*?<\/tr>\s*)+/gi, '<tbody>$&</tbody>')
      })
      const hasInlineMd = (s: string) =>
        s.includes('$') || s.includes('`') || s.includes('**') || s.includes('](')
      if (!hasInlineMd(token.content)) continue
      token.content = token.content.replace(
        /(<(?:td|th)\b[^>]*>)([\s\S]*?)(<\/(?:td|th)>)/gi,
        (_m, open: string, inner: string, close: string) => {
          if (!hasInlineMd(inner) || /<(?:table|tr|td|th|div)\b/i.test(inner)) {
            return `${open}${inner}${close}`
          }
          const normalized = inner.replace(/\s+/g, ' ').trim()
          // Keep the enclosing document's collected footnotes out of this cell.
          return `${open}${md.renderInline(normalized, { ...state.env, footnotes: undefined })}${close}`
        },
      )
    }
  })
}
