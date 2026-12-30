// @mdit/plugin-katex emits HTML only, so the visible branch is also the
// only one available to assistive technology. Keep Vue away from TeX braces.
const html = '<span class="katex-html" aria-hidden="true">'
const math = '<span class="katex-html" role="math">'
const tag = '<span class="katex-tag">'
const base = '<span class="katex-base">'
const end = '</span></span>'

// Break a long list after punctuation between ordinary terms. Carry over the
// original strut and spacing. A comma inside a number group, subscript, text,
// fraction or other nested span is not a line-breaking opportunity.
function splitLists(input: string, display = false) {
  if (!input.includes('class="mpunct"') && !/\d{4,}<\/span><span class="mspace"/.test(input)
      && !(display && input.includes('class="mspace"'))) return input
  return input.split(base).map((run, index) => {
    if (!index) return run
    const visible = run.replace(/<[^>]*>|\u200b/g, '')
    if (visible.length < 12) return run
    const strut = run.match(/^<span class="katex-strut"[^>]*><\/span>/)?.[0]
    if (!strut) return run
    let depth = 0
    let prev = 0
    const pieces = []
    // A comma or semicolon can be followed by an explicit thin space or
    // a nonbreaking TeX space in addition to KaTeX's own punctuation glue.
    // Preserve both on the previous line. For a displayed sequence only,
    // permit wrapping between whole digit groups, never inside a group.
    const marker = /<span class="mord">[0-9]+<\/span><span class="mspace"(?: style="margin-right:0\.(?:1667|2222|2778|3333)em;")?>\u00a0?<\/span>(?=<span class="mord">[0-9])|<span class="mord"><span class="mpunct">,<\/span><\/span>|<span class="mpunct">[,;]<\/span>(?:<span class="mspace"(?: style="margin-right:0\.(?:1667|2222|2778|3333)em;")?>\u00a0?<\/span>){0,3}|<span\b|<\/span>/g
    const sequence = display && (run.match(/<span class="mord">[0-9]+<\/span><span class="mspace"/g)?.length || 0) >= 4
    const continued = (run.match(/<span class="mord"><span class="mpunct">,<\/span><\/span>/g)?.length || 0) >= 5
    for (const item of run.matchAll(marker)) {
      if (item[0] === '<span') depth++
      else if (item[0] === '</span>') depth--
      else if (!depth) {
        if (item[0].startsWith('<span class="mord"><') && !continued) continue
        if (item[0].startsWith('<span class="mord">') && !item[0].startsWith('<span class="mord"><') && !sequence &&
            !/^<span class="mord">[0-9]{4,}<\/span>.*1667em;/.test(item[0])) continue
        const right = item.index! + item[0].length
        if (!run.startsWith('<span', right) || run.startsWith('<span class="mspace"', right) ||
            run.startsWith('<span class="mclose', right) || run.startsWith('<span class="mpunct', right)) continue
        pieces.push(run.slice(prev,right) + '</span>')
        prev = right
      }
    }
    if (!prev) return run
    pieces.push(run.slice(prev))
    return pieces.join(base + strut)
  }).join(base)
}

// A short expression should stay intact in prose. For longer expressions,
// expose only KaTeX's own top-level operator boundaries to the line breaker.
// A potentially wide base gets an intrinsic-size wrapper. The browser
// decides whether it needs to scroll, with no client-side width measurement.
function inlineMath(markup: string): string {
  markup = splitLists(markup)
  const first = markup.indexOf(base)
  if (first < 0 || !markup.endsWith(end) || markup.includes('katex-newline')) return markup

  const parts = markup.slice(first + base.length, -end.length).split(base)
  let symbols = 0
  let flexible = parts.length > 3
  const runs = parts.map(part => {
    const length = part.replace(/<[^>]*>|\u200b/g, '').replace(/&(?:lt|gt|amp|quot|#x27);/g, 'x').length
    symbols += length
    if (length <= 5 && !/class="(?:mtable|sqrt|mord text)"|width:|margin-right:[1-9]/.test(part)) {
      return base + part
    }
    flexible = true
    return '<span class="math-unit">' + base + part + '</span>'
  })
  return markup.slice(0, first) + runs.join(flexible || symbols > 6 ? '<wbr>' : '') + end
}

// A pair of parallel assignments often has a comma followed by \qquad.
// KaTeX normally ties both sides together. At the top level only, make the
// gap a collapsible word space that disappears at a wrap. Leave nested
// fractions, aligned environments and matrices untouched.
const separator = /(<span class="mpunct">[,;]<\/span>)?<span class="mspace" style="margin-right:([12])em;"><\/span>(?:<span class="mspace" style="margin-right:0\.1667em;"><\/span>)?/g

// \left and \right normally make the entire expression between them
// indivisible. When a long, top-level pair encloses an addition or equality,
// give it the same break opportunities as ordinary parentheses. Keep both
// original, already-sized delimiters, and the strut on every line. A nested
// pair, a numerator or a matrix cell will be at a different depth.
function fencedBreaks(text: string) {
  const fence = '<span class="minner">'
  if (!text.includes(fence) || !text.includes('delimcenter')) return text
  return text.split(base).map((run, i) => {
    if (!i || !run.includes(fence) || run.replace(/<[^>]*>|\u200b/g, '').length < 20) return run
    const strut = run.match(/^<span class="katex-strut"[^>]*><\/span>/)?.[0]
    if (!strut) return run
    const tokens = /<span class="(?:mbin|mrel)">[+−±=≡≤≥]<\/span>(?:<span class="mspace" style="margin-right:0\.(?:2222|2778)em;"><\/span>)?|<span\b[^>]*>|<\/span>/g
    let depth = 0, inside = false
    return run.replace(tokens, (token, offset: number) => {
      if (token === '</span>') {
        if (--depth === 0) inside = false
      } else if (token.endsWith('</span>')) {
        if (inside && depth === 1 && !run.startsWith('<span class="mclose', offset + token.length)) {
          return token + '</span></span>' + base + strut + fence
        }
      } else {
        if (!depth) inside = token === fence && run.startsWith('<span class="mopen delimcenter"', offset + token.length)
        depth++
      }
      return token
    })
  }).join(base)
}

function displayMath(markup: string): string {
  // A multiplier that follows a large matrix belongs with its scalar.
  // The visual order and the spacing of the unbroken line do not change.
  if (markup.includes('class="mtable"')) {
    markup = markup.replace(/(<span class="mspace" style="margin-right:0\.2222em;"><\/span><span class="mbin">×<\/span><span class="mspace" style="margin-right:0\.2222em;"><\/span>)(<\/span><span class="katex-base"><span class="katex-strut"[^>]*><\/span>)(?=<span class="mord"><span class="mopen nulldelimiter">)/g, '$2$1')
  }
  if (!markup.includes('class="mspace"')) return markup
  return markup.replace(separator, (gap, punctuation, size, offset: number) => {
    const start = markup.lastIndexOf(base, offset)
    if (start < 0 || markup.lastIndexOf(tag, offset) > start || markup.startsWith('</span>', offset + gap.length)) return gap
    const left = markup.slice(start + base.length, offset)
    if (left.split('<span').length !== left.split('</span>').length) return gap
    const strut = left.match(/^<span class="katex-strut"[^>]*><\/span>/)
    if (!strut) return gap
    if (!left.slice(strut[0].length).replace(/<[^>]+>|\u200b/g, '')) return gap
    return (punctuation || '') + '</span><span class="math-gap-' + size + '"></span>' + base + strut[0]
  })
}

// Wrap simultaneous assignments as units first. If an individual clause
// is too wide on its own, its normal KaTeX operator breaks still work.
export function flowMath(markup: string) {
  // A \quad followed by \allowbreak already ends a base. Do not give an
  // empty break marker a copy of a preceding matrix's full height.
  const body = displayMath(markup).replace(/<span class="katex-base"><span class="katex-strut"[^>]*><\/span><span class="mspace allowbreak"><\/span>(?:<span class="mspace" style="margin-right:0\.1667em;"><\/span>)?<\/span>(?=<span class="katex-base">)/g, '')
  const clause = (text: string) => {
    const bases = fencedBreaks(splitLists(text, true)).split(base)
    return bases.map((b, i) => {
      if (!i) return b
      const note = /class="mord cjk_fallback">[^<]*[\u3400-\u9fff]{2}/.test(b)
      return (note ? '<span class="katex-base math-annotation">' : base) + b
    }).join('')
  }
  if (!body.includes('class="math-gap-')) return clause(body)
  const clauses = body.split(/(<span class="math-gap-[12]"><\/span>)/)
  return clauses.map((piece, i) => i % 2 ? piece :
    '<span class="math-clause">' + clause(piece) + '</span>').join('')
}

export default function mathReader(content: string, displayMode: boolean): string {
  const markup = content.replace(/^<([a-z]+)/i, '<$1 v-pre').replace(html, math)
  if (!displayMode) return inlineMath(markup)
  const before = markup.indexOf(math)
  const after = markup.includes(tag) ? markup.indexOf(tag) : markup.lastIndexOf('</span></span></span></p>')
  const display = before < 0 || after < before ? markup :
    markup.slice(0, before + math.length) + flowMath(markup.slice(before + math.length, after)) + markup.slice(after)
  if (!display.includes(tag) || !display.includes(math)) return display

  // Keep KaTeX's top-level break opportunities together in one flex item.
  // The equation number then occupies its own column, even after wrapping.
  return display
    .replace(math, math + '<span class="book-equation">')
    .replace(tag, '</span>' + tag)
}
