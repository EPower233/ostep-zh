// Shared by the template and the fast SFC preflight. Do not fold whitespace
// before Markdown parses backticks, or interpret the contents of literal HTML as TeX.
export function renderCell(md, inner, env) {
  const render = part => /[$\x60]/.test(part)
    ? md.renderInline(part, { ...env, footnotes: undefined }) : part
  const literals = /<(pre|code|kbd|samp|math|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
  let result = '', offset = 0
  for (const m of inner.matchAll(literals)) {
    result += render(inner.slice(offset, m.index))
    const literal = m[0]
    result += literal.includes('{{') && !/^<[^>]*\bv-pre\b/i.test(literal)
      ? literal.replace(/^<([a-z]+)/i, '<$1 v-pre') : literal
    offset = m.index + literal.length
  }
  return result + render(inner.slice(offset))
}
