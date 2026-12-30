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

// Line-oriented languages: keep operands, line boundaries, and quoted
// values intact. A hash without a leading space may be an immediate.
function annotatedLines(input,lang) {
  const comments=[], lines=[]
  const asm=/^(?:asm|risc-?v)$/.test(lang)
  const hash=/^(?:asm|makefile|console|bash|sh|python)$/.test(lang)
  const slash=!/^(?:makefile|bash|sh|python)$/.test(lang)
  for (const line of input.split('\n')) {
    let at=-1, quote=''
    for(let i=0;i<line.length;i++){
      const c=line[i]
      if(c==='\\'){++i;continue}
      if(quote){if(c===quote)quote='';continue}
      if(c==='"'||c==="'"&&lang!=='verilog'){quote=c;continue}
      if (i && !/[ \t]/.test(line[i-1])) continue
      if (slash && line.startsWith('//',i) ||
          hash && c==='#' && !/^#(?:include|define|if|endif|!|\d)/.test(line.slice(i)) ||
          lang==='asm' && c===';' && /\s/.test(line[i+1]||'')){
        at=i
        break
      }
    }
    if(quote) return
    const code=(at<0?line:line.slice(0,at)).trimEnd()
    if(at>=0)comments.push(line.slice(at))
    if(!code)continue
    lines.push(asm && !/['"\\]/.test(code)
      ?code.trim().replace(/[ \t]+/g,' ').replace(/ *, */g,',')
      :code)
  }
  return {key:JSON.stringify(lines),comments:comments.join('\n'),count:lines.length}
}

// Printed pseudocode uses explicit comment spans, end-of-line //, or a trailing
// brace-delimited note. Keep the complete remaining markup, indentation and math.
function pseudocode(markup) {
  const comments = []
  const key = markup.replace(/<span class="comment">(?:[^<]|<(?!\/?span\b)[^>]*>)*<\/span>/g, note => {
    comments.push(text(note))
    return ''
  }).replace(/<span class="comment">[^\n]*|(?<=^|[ \t])\/\/[^\n]*|\{[^{}\n]+\}(?=[ \t]*(?:\n|$|\bthen\b))/gm, note => {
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
  // Some listings print annotations in a margin without a comment
  // delimiter. Match only the known labels, on identical lines, in context.
  if (/^(?:console|asm|c)$/.test(lang)) {
    const normalize=(s)=>s.replace(/^(?:Read-only code segment|只读代码段)$/gm,'<READONLY>')
      .replace(/^(?:Read\/write data segment|可读写数据段)$/gm,'<READWRITE>')
      .replace(/(R_X86_64_(?:32|PC32)\s+[\w-]+[ \t]+)(?:Relocation entry|重定位条目)$/gm,'$1<RELOC>')
      .replace(/(:\s+)(?:Body of switch statement omitted|\/\* 此处省略 switch 语句体 \*\/)$/gm,'$1<OMITTED>')
    if (a!==b && normalize(a)===normalize(b) && /\p{Script=Han}/u.test(a) && !/\p{Script=Han}/u.test(b)) return 'comments'
  }
  let z, e
  if (lang === 'algorithm') {
    z = pseudocode(left)
    e = pseudocode(right)
  } else {
    if (a === b) return 'format'
    const parse = /^(?:cpp|c\+\+|c|hcl)$/.test(lang) ? program
      : /^(?:asm|risc-?v|verilog|text|console|makefile|bash|sh|python|java)$/.test(lang) ? v=>annotatedLines(v,lang) : null
    if (!parse) return
    z = parse(a)
    e = parse(b)
  }
  if (!z?.count || z.key !== e?.key) return
  if (z.comments.replace(/\s/g,'') === e.comments.replace(/\s/g,'')) return 'format'
  if (/[A-Za-z]{2}/.test(e.comments) && /\p{Script=Han}/u.test(z.comments) &&
      !/\p{Script=Han}/u.test(e.comments)) return 'comments'
  // Differences such as a missing or untranslated note remain accessible
  // under the actual edition name. Do not promise a translation we lack.
  return 'edition'
}
