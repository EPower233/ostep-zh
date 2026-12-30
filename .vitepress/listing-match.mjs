// Compare the highlighted source, never the Markdown fence or the line numbers.
// Shiki escapes ASCII punctuation as numeric and named character references.
function text(markup) {
  return markup.replace(/<[^>]*>/g, '').replace(/&(?:#(?:x[\da-f]+|\d+)|amp|quot|lt|gt|apos);/gi, token => {
    if (token[1] !== '#') return ({'&amp;':'&','&quot;':'"','&lt;':'<','&gt;':'>','&apos;':"'"})[token] ?? token
    const n = token[2].toLowerCase() === 'x' ? parseInt(token.slice(3), 16) : parseInt(token.slice(2), 10)
    return n <= 0x10ffff ? String.fromCodePoint(n) : token
  })
}

// Whitespace can be different without changing a program. Keep token boundaries:
// "+ +" is not "++", and slashes inside a string are not a comment. Reject
// ambiguous examples (continued lines, incomplete literals or comments).
function program(input) {
  if (/\\\r?\n|\?\?\/|%:|##/.test(input)) return
  const token = /[ \t\r\f\v]+|\n|\/\/[^\n]*|\/\*[\s\S]*?\*\/|(?:u8|[uLU])?R"([^\s()\\]{0,16})\([\s\S]*?\)\1"[\p{L}\p{N}_]*|(?:u8|[uLU])?(?:"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')[\p{L}\p{N}_]*|[\p{L}_$][\p{L}\p{N}_$]*|\.?\d(?:[eEpP][+-]|[\w.]|'[\w])*|%:%:|>>=|<<=|<=>|->\*|\.\.\.|(?:[-+*/%<>=!&|^])=|::|\.\*|->|\+\+|--|&&|\|\||<<|>>|##|<:|:>|<%|%>|%:|[^\s'"]/guy
  const words = [], comments = []
  let directive = false
  for (let i = 0; i < input.length;) {
    // A header name is one token even when it contains whitespace. The
    // adjacency of a macro's name and '(' distinguishes function-like macros.
    const directiveHead = input[i]==='#' && /^(?:#[ \t]*include[ \t]*(?:<[^>\n]+>|"[^"\n]+")|#[ \t]*define[ \t]+[a-zA-Z_]\w*\(?)/.exec(input.slice(i))?.[0]
    if (directiveHead) {
      directive = true
      words.push(directiveHead)
      i += directiveHead.length
      token.lastIndex = i
      continue
    }
    // A few printed examples contain English sentences as placeholders.
    if (input[i]==="'" && /[A-Za-z]/.test(input[i-1]||'') && /^'(?:s|re|ll|t|ve|d)\b/.test(input.slice(i))) {
      words.push("'")
      token.lastIndex = ++i
      continue
    }
    const part = token.exec(input)?.[0]
    if (!part || part === '/' && input[i+1] === '*' ||
        /^(?:u8|[uLU])?R$/.test(part) && input[token.lastIndex] === '"') return
    i = token.lastIndex
    if (part === '\n') {
      if (directive) words.push(part)
      directive = false
    } else if (part.startsWith('//') || part.startsWith('/*')) {
      comments.push(part)
    } else if (part.trim()) {
      if (part === '#') directive = true
      words.push(part)
    }
  }
  return { key: JSON.stringify(words), comments:comments.join('\n'), count:words.length }
}

function assembly(input) {
  const comments=[]
  const lines=[]
  for (const line of input.split('\n')) {
    // Do not interpret the contents of quoted data as instructions.
    if (/["'\\]/.test(line)) return
    const at=line.indexOf('//')
    const source=at<0?line:line.slice(0,at)
    if (at>=0) comments.push(line.slice(at))
    const normalized=source.trim().replace(/[ \t]+/g,' ').replace(/ *, */g,',')
    if (normalized) lines.push(normalized)
  }
  return {key:lines.join('\n'), comments:comments.join('\n'), count:lines.length}
}

// Printed pseudocode uses explicit comment spans, end-of-line //, or a trailing
// brace-delimited note. Keep the complete remaining markup, indentation and math.
function pseudocode(markup) {
  const comments = []
  const key = markup.replace(/<span class="comment">[^\n]*|(?<=^|[ \t])\/\/[^\n]*|\{[^{}\n]+\}(?=[ \t]*(?:\n|$|\bthen\b))/gm, note => {
    // A set literal such as {i, j} is part of the algorithm. Brace notes may
    // also sit between a conditional and its "then" on the same printed line.
    if (note.startsWith('{') && !/\p{Script=Han}|[A-Za-z]{2}/u.test(text(note))) return note
    comments.push(text(note))
    return ''
  })
  return {key, comments:comments.join('\n'), count:key.trim().length}
}

export function compareListings(lang, left, right) {
  if (left === right) return 'same'
  const a = text(left), b = text(right)
  let z, e
  if (lang === 'algorithm') {
    z = pseudocode(left)
    e = pseudocode(right)
  } else {
    if (a === b) return 'format'
    const parse = /^(?:cpp|c\+\+|c|hcl)$/.test(lang) ? program
      : /^(?:asm|risc-?v)$/.test(lang) ? assembly : null
    if (!parse) return
    z = parse(a)
    e = parse(b)
  }
  if (!z?.count || z.key !== e?.key) return
  if (z.comments.replace(/\s/g,'') === e.comments.replace(/\s/g,'')) return 'format'
  if (/\p{Script=Han}/u.test(z.comments) && /[A-Za-z]{2}/.test(e.comments) &&
      !/\p{Script=Han}/u.test(e.comments)) return 'comments'
  // Differences such as a missing or untranslated note remain accessible
  // under the actual edition name. Do not promise a translation we lack.
  return 'edition'
}
