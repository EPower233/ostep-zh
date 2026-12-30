// Build-time alignment. The input blocks are immutable. A row always consumes
// a contiguous run from each source, including its original anchors and links.
const clean = s => s.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim()
const fold = s => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const number = s => s?.toLowerCase().replace(/[–—-]/g, '.').replace(/\b0+(?=\d)/g, '')
const decode = s => s.replace(/&(?:amp|lt|gt|quot|apos|#39);/g, m =>
  ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" })[m])
const texKey = s => s.replace(/\\(?:left|right|quad|qquad)\b|\\[,!;:]/g, '').replace(/\\text\{[^{}]*\}/g, '')
  .replace(/\\Leftrightarrow\b/g, '\\iff').replace(/\\(le|ge|ne)q\b/g, '\\$1')
  .replace(/[\s{}]/g, '').replace(/[.,;]$/, '')
const same = (a, b) => a !== undefined && a !== '' && a === b
const graphic = k => k === 'image' || k === 'table' || k === 'code'

// When numbering changes, a verified heading map takes precedence over digits.
function concordance(info, lang) {
  const titles = new Map(), ids = new Map()
  for (const x of info.landmarks || []) {
    if (x[lang] && x.id) titles.set(fold(x[lang]), x.id)
  }
  for (const [z, e] of Object.entries(info.fragments || {})) {
    if (typeof e === 'string') ids.set(lang === 'zh' ? z : e, z)
  }
  return { titles, ids }
}

const labels = [
  ['exercise', /^(?:习题|练习题?|Exercises?|Practice Problems?|Problems?)\s*(\d+(?:[.-]\d+)*)/i],
  ['answer', /^(?:答案|解答|Answers?|Solutions?)\s*(\d+(?:[.-]\d+)*)/i],
  ['chapter', /^(?:第\s*(\d+)\s*章|Chapter\s+(\d+))/i],
  ['item', /^(?:条款\s*(\d+)|第\s*(\d+)\s*条|Item\s+M?(\d+))/i],
  ['theorem', /^(?:定理|Theorem\b)\s*([a-z]?\d+(?:\.\d+)*|[a-z]\b)?/i],
  ['lemma', /^(?:引理|Lemma\b)\s*([a-z]?\d+(?:\.\d+)*|[a-z]\b)?/i],
  ['definition', /^(?:定义|Definition\b)\s*(\d+(?:\.\d+)*)?/i],
  ['corollary', /^(?:推论|Corollary\b)\s*(\d+(?:\.\d+)*)?/i],
  ['algorithm', /^(?:算法|Algorithm\b)\s*([a-z]?\d+(?:\.\d+)*|[a-z]\b)?/i],
  ['example', /^(?:例题?|Example\b)\s*(\d+(?:\.\d+)*)?/i],
  ['proof', /^(?:证明|Proof\b)/i],
  ['remember', /^(?:请记住|要点速记|Things to Remember)$/i],
  ['refs', /^(?:参考资料|参考文献|References)$/i],
  ['homework', /^(?:作业|Homework\b)/i],
  ['questions', /^(?:问题|Questions)$/i],
  ['professor', /^(?:教授|Professor)\s*:/i],
  ['student', /^(?:学生|Student)\s*:/i],
]

function labelOf(text, heading, html) {
  if (!heading && !/<(?:strong|b)\b|custom-block-title/i.test(html) &&
      !/^(?:定理|引理|推论|证明|算法|例题|Theorem|Lemma|Corollary|Proof|Algorithm|Example)(?:\s|[.:]|\d|$)/i.test(text)) return []
  for (const [role, re] of labels) {
    const m = re.exec(text)
    if (m && (heading || m[1] || text.length === m[0].length ||
        /^(?:professor|student)$/.test(role) || /^[.:。]/.test(text.slice(m[0].length)))) {
      return [role, number(m.slice(1).find(Boolean))]
    }
  }
  if (heading) return ['section', number(/^([a-z]?\d*(?:[.-]\d+)+|\d+)\b/i.exec(text)?.[1])]
  const m = /<strong[^>]*>\s*(\d+(?:\.\d+)+)[.:]?\s*<\/strong>/i.exec(html)
  return m ? ['exercise', number(m[1])] : []
}

function classify(tag, html, text) {
  if (/^h[1-6]$/.test(tag)) return 'heading'
  if (tag === 'figcaption' || /\b(?:figure|table)-caption\b/.test(html) && tag !== 'figure' && !/<img\b/.test(html)) return 'caption'
  if (tag === 'hr') return 'rule'
  if (/^[（(【\[]?\s*(?:译者注|译注|编者注|译者说明|Translator['’]s note|Editor['’]s note)/i.test(text)) return 'editor'
  if (tag === 'blockquote' || /\b(?:custom-block|book-margin-note|github-alert)\b/.test(html) || /^注\s*\d+\s*:/.test(text)) return 'note'
  if (/\b(?:footnotes|footnotes-list)\b/.test(html)) return 'footnotes'
  if (tag === 'ul' || tag === 'ol' || tag === 'dl') return 'list'
  if (tag === 'table' || /<table\b/.test(html)) return 'table'
  if (tag === 'pre' || /<pre\b/.test(html)) return 'code'
  if (tag === 'figure' || tag === 'img' || /<img\b|class="book-figure\b/.test(html) && text.length < 130) return 'image'
  if (/\b(?:katex-block|katex-display|math-display)\b|<math\b[^>]*display=["']block/.test(html)) return 'math'
  if (/^(?:查看答案|返回习题|View answer|Back to exercise|返回章节目录|Back to Chapter Contents|原版 PDF|Source PDF)/i.test(text) && /<a\b/.test(html)) return 'link'
  return 'p'
}

// Short TeX sources avoid double-counting MathML, visual glyphs and hidden
// accessibility text. In Shiki blocks ignore line-number and copy controls.
function feature(b, i, map) {
  const html = b.html || '', ids = b.ids || []
  const tex = Array.from(html.matchAll(/\bdata-tex="([^"]*)"|<annotation\b[^>]*encoding="application\/x-tex"[^>]*>([^<]*)<\/annotation>/gi),
    m => decode(m[1] ?? m[2]))
  let text = clean(b.text || '')
  const ref = ids.find(id => /^ref-/.test(id))
  const kind = ref ? 'reference' : classify(b.tag, html, text)
  if (kind === 'code') {
    const code = /<pre\b[^>]*>([\s\S]*?)<\/pre>/i.exec(html)?.[1]
    if (code) text = decode(code.replace(/<[^>]+>/g, '')).trim()
  }
  if (kind === 'math' && tex.length) text = tex.join(' ')
  const heading = kind === 'heading'
  const [role, num] = labelOf(text, heading, html)
  const declared = heading ? map.titles.get(fold(text)) : undefined
  const alias = ids.map(k => map.ids.get(k)).find(Boolean)
  const caption = kind === 'caption' || graphic(kind)
  const cap = caption && (/(?:^|\s)(图|表|Figure|Table)\s*([a-z]?\d*(?:[.–-]\d+)+|\d+)/i.exec(text) ||
    /^(fig|table)-([a-z]?\d*(?:-\d+)+)$/i.exec(ids.find(k => /^(?:fig|table)-/.test(k)) || ''))
  const fig = cap ? (/^表|^table/i.test(cap[1]) ? 'table:' : 'fig:') + number(cap[2]) : undefined
  const equation = kind === 'math' ? number(/\\tag\*?\s*\{\s*\(?([A-Za-z0-9.-]+)/.exec(text)?.[1] ||
    /\((\d+\.\d+[a-z]?)\)\s*$/i.exec(text)?.[1]) : undefined
  const signature = kind === 'math' ? texKey(text) : kind === 'code'
    ? text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, '') : undefined
  const marks = []
  if (heading && b.tag === 'h1') marks.push(['title', 120])
  if (declared) marks.push(['map:' + declared, 90])
  if (alias && !caption) marks.push(['alias:' + alias, 70])
  for (const id of ids) {
    if (/^(?:ans|ex|sec|ref|thm|eq|lem|alg|prob|def|warmups|basics|homework|quiz|bonus|research)-/i.test(id)) marks.push(['id:' + id, 45])
  }
  if (heading && !declared && !alias && num) marks.push(['heading:' + role + ':' + num, 35])
  if (heading && role !== 'section' && !num) marks.push(['role:' + role, 20])
  if (heading && text && !declared && !alias) marks.push(['name:' + fold(text), 18])
  if (!heading && role && num) marks.push(['label:' + role + ':' + num, 25])
  if (equation) marks.push(['math:' + equation, 25])
  if (signature?.length >= 9 && signature.length < 1600) marks.push([kind + ':' + signature, 7])
  const keys = new Set()
  for (const m of html.matchAll(/\bhref=["']([^"']+)["']/gi)) {
    const a = /#((?:ans|ex|fig|ref|table|eq|sec)-[\w-]+)|\b(item-\d+)\b/i.exec(m[1])
    if (!a) continue
    const target = (a[1] || a[2]).toLowerCase()
    keys.add('@' + target)
    if (kind === 'link') marks.push(['link:' + target, 24])
  }
  for (const raw of tex) {
    const t = texKey(raw)
    if (t.length > 1 && t.length < 240) keys.add('$' + t)
  }
  for (const m of text.matchAll(/0x[\da-f]+|[a-z_][a-z_\d]{1,}|\d+(?:\.\d+)*/gi)) {
    if (keys.size >= 70) break
    keys.add(m[0].toLowerCase())
  }
  const han = text.match(/\p{Script=Han}/gu)?.length || 0
  const length = text.replace(/\s/g, '').length + 1.73 * han
  return { i, n: 1, kind, tag: b.tag, role, num, declared, alias, fig, equation, signature, marks, keys, length, text, ref,
    count: kind === 'list' ? html.match(/<li\b/g)?.length || 1 : 0,
    formula: kind === 'math' ? [signature] : tex.map(texKey),
    displays: kind === 'math' ? [signature] : [],
    end: text.replace(/[)’”】\]]+$/, '').slice(-1).replace(/。/, '.'),
    sentences: text.match(/[。!?！？]|\.(?=\s|$)/g)?.length || 0 }
}

function isSubtitle(z, heading) {
  if (z?.kind !== 'p' || !heading || /\p{Script=Han}/u.test(z.text)) return false
  const title = fold(heading.text.replace(/^(?:item|chapter|appendix)\s+[a-z]?\d*\s*[:.-]?\s*/i, ''))
  const line = fold(z.text)
  return line.length >= 4 && (line === title || line === fold(heading.text))
}

// Two editorial conventions occur in the books: subtitles repeating the
// original title, and captions either above or below their associated plate.
function bundle(units, peer) {
  const out = []
  for (let i = 0; i < units.length; i++) {
    const a = units[i], b = units[i + 1]
    if (!i && a.tag === 'h1' && peer[0]?.tag === 'h1' && isSubtitle(b, peer[0]) && !isSubtitle(peer[1], peer[0])) {
      out.push({ ...a, n: 2 })
      i++
    } else if (b && ((graphic(a.kind) && b.kind === 'caption') ||
        (a.kind === 'caption' && graphic(b.kind)))) {
      const cap = a.kind === 'caption' ? a : b
      const asset = a === cap ? b : a
      const scenario = /(?:场景|case)\s*(\d+)/i.exec(cap.text)?.[1]
      out.push({ ...asset, i: a.i, n: 2, plate: true, first: a.kind, fig: cap.fig || asset.fig, scenario,
        alias: cap.alias || asset.alias, marks: [], keys: new Set([...asset.keys, ...cap.keys]) })
      i++
    } else out.push(a)
  }
  return out
}

// Only one occurrence on each side can be a fixed point. A weighted
// increasing subsequence makes conflicting or reordered anchors optional.
function uniqueMarks(items) {
  const seen = new Map()
  items.forEach((x, i) => {
    for (const [key] of x.marks) seen.set(key, seen.has(key) ? -1 : i)
  })
  return seen
}

function anchors(z, e) {
  const left = uniqueMarks(z), right = uniqueMarks(e)
  const tree = Array(e.length + 1)
  function best(k) {
    let b = { score: 0 }
    for (; k > 0; k -= k & -k) if (tree[k]?.score > b.score) b = tree[k]
    return b
  }
  z.forEach((x, i) => {
    const candidates = []
    for (const [key, weight] of x.marks) {
      const j = right.get(key)
      if (left.get(key) !== i || !(j >= 0)) continue
      const y = e[j]
      if (x.kind !== y.kind || x.kind === 'note' || x.plate || y.plate) continue
      if (x.ref && x.ref !== y.ref) continue
      if (x.declared && y.declared && x.declared !== y.declared) continue
      const prev = best(j)
      candidates.push({ i, j, prev, score: prev.score + weight, reason: key.split(':')[0] })
    }
    for (const c of candidates) {
      for (let k = c.j + 1; k < tree.length; k += k & -k) {
        if (!tree[k] || tree[k].score < c.score) tree[k] = c
      }
    }
  })
  const path = []
  for (let node = best(e.length); node.prev; node = node.prev) path.push(node)
  return path.reverse()
}

// Ignore ordinary English words absent from the Chinese edition, and
// downweight tokens repeated throughout the page.
function vocabulary(z, e) {
  function frequency(items) {
    const freq = new Map()
    for (const x of items) for (const k of x.keys) freq.set(k, (freq.get(k) || 0) + 1)
    return freq
  }
  const a = frequency(z), b = frequency(e)
  const weights = new Map()
  for (const [k, count] of a) {
    if (!b.has(k)) continue
    const w = /^[@$]/.test(k) ? 1.6 : /^\d$/.test(k) ? 0.47 : k.length >= 4 ? 1.05 : 0.8
    weights.set(k, w / Math.sqrt(Math.max(count, b.get(k))))
  }
  for (const x of [...z, ...e]) {
    x.tokens = new Map()
    for (const k of x.keys) if (weights.has(k)) x.tokens.set(k, weights.get(k))
  }
}

function affinity(a, b) {
  if (a.tokens.size > b.tokens.size) [a, b] = [b, a]
  let t = 0
  for (const [k, w] of a.tokens) {
    if (b.tokens.has(k)) t += w
    if (t >= 3) break
  }
  return Math.min(t, 3)
}

function mergeKind(a, b) {
  if (a.plate || b.plate || a.equation || b.equation || a.role || b.role) return
  if (a.kind === b.kind && /^(?:p|math|code|list)$/.test(a.kind)) return a.kind
  if (/^(?:p|math)$/.test(a.kind) && /^(?:p|math|mixed)$/.test(b.kind)) return 'mixed'
}

// Precompute short runs once per region. Most comparisons are 1:1. A split
// paragraph, a split display or a split listing can also match as a unit.
function spans(items, peer) {
  const max = peer.some(y => y.kind === 'list' && y.count > 3) ? 6 : 4
  return items.map((x, i) => {
    const out = [x]
    while (out.length < (x.kind === 'p' ? max : x.kind === 'math' ? 4 : 2)) {
      const a = items[i - out.length], b = out.at(-1)
      if (!a || b.i - a.i > 3 || x.i - a.i >= 6) break
      const kind = mergeKind(a, b)
      if (!kind || kind === 'mixed' && out.length >= 4) break
      out.push({ ...a, kind, length: a.length + b.length, end: b.end, sentences: a.sentences + b.sentences,
        tokens: new Map([...a.tokens, ...b.tokens]), formula: a.formula.concat(b.formula),
        displays: a.displays.concat(b.displays), parts: [a, ...(b.parts || [b])],
        signature: a.signature && b.signature && a.signature + b.signature })
    }
    return out
  })
}

function distance(a, b) {
  return Math.abs(Math.log((a.length + 12) / (b.length + 12)))
}

function corresponds(a, b) {
  if (a.length < 3 || b.length < 3) return false
  if (a.includes(b) || b.includes(a)) return true
  // Different choices of \frac and slash notation after an identical LHS.
  const k = a.indexOf('=')
  return k >= 5 && b.startsWith(a.slice(0, k + 1))
}

function hasDistinctEvidence(run, other) {
  if (!run.parts || run.kind !== 'p') return false
  const seen = new Set()
  for (const x of run.parts) {
    const before = seen.size
    for (const key of x.tokens.keys()) if (key.length >= 4 && other.tokens.has(key)) seen.add(key)
    if (seen.size === before) return false
  }
  return true
}

function cost(a, b, extra, editions) {
  if (a.ref || b.ref) return same(a.ref, b.ref) ? -8 : Infinity
  if (a.scenario && b.scenario && a.scenario !== b.scenario) return Infinity
  // A formula that occupies a separate line in one edition can be inline
  // in the other. Require a common TeX fragment before merging prose and math.
  let inline = false
  if (a.kind === 'mixed' || b.kind === 'mixed' || a.kind === 'math' && b.kind === 'p' || a.kind === 'p' && b.kind === 'math') {
    const [run, other] = a.kind === 'mixed' || b.kind === 'p' ? [a, b] : [b, a]
    if (!other.formula.length || (other.kind !== 'p' && other.kind !== 'math')) return Infinity
    inline = run.displays.every(s => other.formula.some(t => corresponds(s, t)))
    if (!inline) return Infinity
  }
  const itemCount = a.kind === 'list' && b.kind === 'p' ? a.count : b.kind === 'list' && a.kind === 'p' ? b.count : 0
  if (!itemCount && !inline && a.kind !== b.kind && !(a.plate && b.plate)) return Infinity
  if (a.declared || b.declared) return same(a.declared, b.declared) ? -6 : Infinity
  if (a.role && b.role && a.role !== b.role) return Infinity
  if (a.num && b.num && a.num !== b.num && !editions && !same(a.alias, b.alias)) return Infinity
  if (a.equation && b.equation && a.equation !== b.equation) return Infinity
  if (a.fig && b.fig && a.fig !== b.fig && !editions && !same(a.alias, b.alias)) return Infinity
  const kind = a.kind
  const d = distance(a, b)
  const supported = extra && (hasDistinctEvidence(a, b) || hasDistinctEvidence(b, a))
  if (extra && d > 0.8 && !supported && !same(a.signature, b.signature) && affinity(a, b) < 1.4) return Infinity
  let score = 1.33 * extra
  if (supported) score -= 1.35
  if (itemCount) {
    if (d > 0.82 && affinity(a, b) < 1) return Infinity
    score = 0.93 + 0.38 * extra + Math.min(1.7, 0.57 * Math.abs(itemCount - extra - 1))
  }
  if (inline) score += Math.max(0, d - 0.18) * 1.7 - 0.63
  else if (kind === 'p' || kind === 'note' || kind === 'list') {
    score += Math.max(0, d - 0.18) * 2.3
    if (a.end && b.end && a.end !== b.end && /[:?]/.test(a.end + b.end)) score += 0.33
    score += Math.min(0.45, Math.abs(a.sentences - b.sentences) * 0.13)
  } else if (kind === 'heading') {
    if (a.tag !== b.tag) score += 0.74
    if (same(a.num, b.num)) score -= editions ? 0.35 : 2
  } else if (kind !== 'image' && kind !== 'caption' && b.kind !== 'image') score += Math.max(0, d - 0.36) * 1.72
  if (same(a.scenario, b.scenario)) score -= 3
  if (a.role || b.role) score += a.role === b.role ? -0.84 : 0.82
  if (same(a.alias, b.alias) || same(a.equation, b.equation)) score -= 2.5
  if (same(a.fig, b.fig)) score -= editions ? 0.5 : 2.6
  if (same(a.signature, b.signature)) score -= 2.5
  if (a.pos !== undefined) {
    const drift = Math.abs(a.pos - b.pos)
    if (drift > 3) return Infinity
    score += drift * (a.plate || b.plate ? 0.77 : 1.11)
  }
  return score - 1.08 * affinity(a, b)
}

function gap(x) {
  if (x.kind === 'editor') return 0.2
  if (x.kind === 'heading') return 1.2
  return x.length < 18 && x.kind === 'p' ? 1.29 : 1.61
}

function pair(a, b, c, d, reason) {
  return { zi: a.i, ei: b.i, zend: c.i + c.n, eend: d.i + d.n, reason,
    separate: a === c && b === d && a.plate && b.plate && a.first === b.first && a.kind === b.kind }
}

// Banded global alignment within successive fixed points. Include the whole
// step between adjacent diagonals so even a 1:10000 interval is reachable.
// Only seven score rows are live, with one byte of backtrace per visited cell.
function align(z, e, editions) {
  const n = z.length, m = e.length
  if (!n || !m) return []
  const A = spans(z, e), B = spans(e, z)
  const trace = [], live = []
  const radius = 22
  for (let i = 0; i <= n; i++) {
    const lo = Math.max(0, Math.floor((i - 1) * m / n) - radius)
    const hi = Math.min(m, Math.ceil(i * m / n) + radius)
    const values = new Float64Array(hi - lo + 1), path = new Uint8Array(values.length)
    trace.push({ lo, path })
    live[i % 7] = values
    for (let j = lo; j <= hi; j++) {
      if (!(i || j)) continue
      let best = Infinity, step = 0
      if (i && j) {
        const left = A[i - 1], right = B[j - 1]
        for (let u = 1; u <= left.length; u++) {
          if (u > 3 && right[0].kind !== 'list' && left[u - 1].kind !== 'mixed') break
          const prev = live[(i - u) % 7], k = j - trace[i - u].lo
          for (let v = 1; v <= right.length; v++) {
            if (v > 3 && left[0].kind !== 'list' && right[v - 1].kind !== 'mixed') break
            if (u > 1 && v > 1 && (u !== 2 || v !== 2 || left[0].kind !== right[0].kind)) continue
            const base = prev[k - v]
            if (base === undefined) continue
            const total = base + cost(left[u - 1], right[v - 1], u + v - 2, editions)
            if (total < best) { best = total; step = u * 8 + v }
          }
        }
      }
      if (i) {
        const skip = live[(i - 1) % 7][j - trace[i - 1].lo] + gap(z[i - 1])
        if (skip < best) { best = skip; step = 8 }
      }
      if (j > lo) {
        const skip = values[j - lo - 1] + gap(e[j - 1])
        if (skip < best) { best = skip; step = 1 }
      }
      values[j - lo] = best
      path[j - lo] = step
    }
  }
  let i = n, j = m
  const result = []
  while (i || j) {
    const step = trace[i].path[j - trace[i].lo]
    if (!step) throw Error('Unreachable alignment cell')
    const u = step >> 3, v = step & 7
    if (u && v) result.push(pair(z[i - u], e[j - v], z[i - 1], e[j - 1],
      u + v > 2 ? 'split' : z[i - 1].kind))
    i -= u
    j -= v
  }
  return result.reverse()
}

// Printed plates and marginalia are often placed a paragraph earlier or later
// in translation. Compare them by position among paired paragraphs, then take
// the smallest monotone rectangles containing any crossing correspondences.
function lanes(items) {
  const main = [], notes = [], plates = []
  for (const x of items) {
    if (x.plate || x.kind === 'image' || x.kind === 'caption') plates.push(x)
    else if (x.kind === 'note' && !x.role) notes.push(x)
    else main.push(x)
  }
  return { main, notes, plates }
}

function positions(items, main, field) {
  let pos = 0
  for (const x of items) {
    while (pos < main.length && main[pos][field] <= x.i) pos++
    x.pos = pos
  }
}

function insertFloats(base, floats, headsZ, headsE) {
  const before = (x, y) => x.zend <= y.zi && x.eend <= y.ei
  const startsSection = (set, start, stop) => {
    for (let i = start; i < stop; i++) if (set.has(i)) return true
    return false
  }
  const out = []
  let k = 0
  for (const x of floats) {
    while (k < base.length && before(base[k], x)) out.push(base[k++])
    let l = out.length, r = k
    // A chain of displaced notes must never join a whole chapter, nor
    // absorb an intervening section without a matching translation.
    const include = y => {
      x.zi = Math.min(x.zi, y.zi)
      x.ei = Math.min(x.ei, y.ei)
      x.zend = Math.max(x.zend, y.zend)
      x.eend = Math.max(x.eend, y.eend)
      x.reason = 'moved'
      x.separate = false
    }
    const tooWide = () => x.zend - x.zi > 6 || x.eend - x.ei > 6
    while (l && !tooWide() && !before(out[l - 1], x)) include(out[--l])
    while (r < base.length && !tooWide() && !before(x, base[r])) include(base[r++])
    if (tooWide() || startsSection(headsZ, x.zi, x.zend) || startsSection(headsE, x.ei, x.eend)) continue
    k = r
    out.length = l
    out.push(x)
  }
  return out.concat(base.slice(k))
}

function region(z, e, editions) {
  if (!z.length || !e.length) return []
  const heading = x => x.kind === 'heading'
  // An additional numbered subsection between two known landmarks belongs
  // to one edition. Do not borrow the last paragraph of the prior section.
  if (editions) {
    const orphan = x => heading(x) && x.num && x.tag === 'h2' && !x.declared
    const i = z.findIndex(orphan), j = e.findIndex(orphan)
    if (i >= 0 && j < 0 && !e.some(heading)) z = z.slice(0, i)
    if (j >= 0 && i < 0 && !z.some(heading)) e = e.slice(0, j)
  }
  const a = lanes(z), b = lanes(e)
  const main = align(a.main, b.main, editions)
  const heads = items => new Set(items.filter(heading).map(x => x.i))
  const headsZ = heads(z), headsE = heads(e)
  let output = main
  for (const lane of ['plates', 'notes']) {
    positions(a[lane], main, 'zend')
    positions(b[lane], main, 'eend')
    output = insertFloats(output, align(a[lane], b[lane], editions), headsZ, headsE)
  }
  return output
}

function equivalent(z, e) {
  return !!z.html && z.html === e.html && z.tag === e.tag && z.text === e.text &&
    !z.ids?.length && !e.ids?.length && !/\s(?:id|href|src|srcset|lang|name|for|aria-labelledby)\s*=/i.test(z.html)
}

// Some editions print just a synopsis but include an entire online chapter
// in English. Its body may run to hundreds of paragraphs. In this case the
// middle is not a translation candidate, even if it mentions the same terms.
function supplement(z, e) {
  const notice = x => x.kind === 'note' && /在线扩展章节|Online Supplement/i.test(x.text)
  const zi = z.findIndex(notice), ei = e.findIndex(notice)
  const zh = z.findIndex(x => x.tag === 'h1'), eh = e.findIndex(x => x.tag === 'h1')
  if (z.length > 12 || e.length < z.length * 3 || Math.min(zi, ei, zh, eh) < 0 ||
      Math.max(zi, ei, zh, eh) > 2 || (zh < zi) !== (eh < ei)) return
  const link = (i, j) => pair(z[i], e[j], z[i], e[j], 'supplement')
  const head = [link(zi, ei), link(zh, eh)].sort((a, b) => a.zi - b.zi)
  const tail = []
  const start = Math.max(zi, zh) + 1
  let stop = z.length, end = e.length
  if (/^本节剩余/.test(z.at(-1).text) && /^The rest of .*online\./i.test(e.at(-1).text)) {
    tail.unshift(link(--stop, --end))
    if (z[stop - 1].kind === 'note' && e[end - 1].kind === 'note') tail.unshift(link(--stop, --end))
    if (stop > start + 1 && affinity(z[stop - 1], e[end - 1]) > 0.4) tail.unshift(link(--stop, --end))
  } else {
    const refs = z.findIndex(x => /^参考文献$/.test(x.text))
    const other = e.findLastIndex(x => /^References$/i.test(x.text))
    if (refs > start && other > eh) {
      stop = refs
      end = other
      tail.push(link(refs, other), ...align(z.slice(refs + 1), e.slice(other + 1), false))
    }
  }
  let j = Math.max(ei, eh) + 1
  while (j < end && (e[j].kind === 'heading' || e[j].kind === 'note' && !/online section/i.test(e[j].text))) j++
  // A truncated teaser may be printed immediately before the full abstract.
  if (j + 2 < end && e[j + 1].kind === 'heading' && e[j].text.length >= 40 &&
      e[j + 2].text.startsWith(e[j].text.slice(0, 40))) j += 2
  for (let i = start; i < stop && j < end; i++, j++) {
    const a = z[i], b = e[j]
    if (a.kind !== b.kind && !(b.kind === 'note' && /online section/i.test(b.text))) break
    if (distance(a, b) > 0.92 && affinity(a, b) < 0.7) break
    head.push(link(i, j))
  }
  return head.concat(tail)
}

// Reviewed cross-edition differences. Use short, unique content witnesses on
// BOTH sides, including the layout of each run. No page offsets or row IDs:
// edits outside the passage do not move it; a changed passage falls back to DP.
function reviewed(z, e, slug) {
  const ranges = []
  function locate(items, pattern) {
    const hits = items.filter((x, i) => pattern.every((key, j) => {
      const v = items[i + j]
      return v && (typeof key === 'string' ? key === v.kind : key.test(v.text))
    }))
    return hits.length === 1 ? hits[0].i : -1
  }
  function bind(a, b, separate = false) {
    const zi = locate(z, a), ei = locate(e, b)
    if (zi >= 0 && ei >= 0) ranges.push({ zi, ei, z: a.length, e: b.length, separate })
  }
  if (/ostep/i.test(slug)) {
    // One table spans both boot and runtime. The supporting OS table also
    // changes position and is a code listing rather than an HTML table.
    bind([/^我们来看一个例子.*15\.2/, 'p', 'p', 'table', /^表\s*15\.3/],
      [/^OS Requirements$/i, 'code', /^Figure 15\.4/i, 'p', 'p', 'p'])
    bind([/^表\s*15\.4.*时间线/, 'table', 'table', /^表\s*15\.4.*动态重定位/],
      ['table', /^Figure 15\.5.*Boot/i, /^Figures 15\.5/i, 'table', /^Figure 15\.6.*Runtime/i])
    bind([/^此外还有.*命令行工具.*MenuMeters/],
      [/^There are many command-line tools/i, /SUPERUSER/i, /^Finally, there are many different kinds of CPU meters/i])
    // Two neighboring plates printed in the reverse order. Neither can
    // correspond to the other; keep both full plates in their source order.
    bind(['image', /^图\s*7\.6.*SJF/i, 'image', /^图\s*7\.7.*轮转/],
      ['image', /^Figure 7\.7.*Round Robin/i, 'image', /^Figure 7\.6.*SJF/i])
  }
  const result = []
  for (const r of ranges.sort((a, b) => a.zi - b.zi)) {
    const prev = result.at(-1)
    if (!prev || r.zi >= prev.zi + prev.z && r.ei >= prev.ei + prev.e) result.push(r)
  }
  return result
}

function solve(zh, en, info, audit) {
  const prepare = (blocks, lang) => {
    const map = concordance(info, lang)
    return blocks.map((b, i) => feature(b, i, map))
  }
  const rawZ = prepare(zh, 'zh'), rawE = prepare(en, 'en')
  const editions = true
  const records = []
  let zi = 0, ei = 0
  function emit(z, e, reason) {
    records.push({ zi, ei, z, e, reason })
    zi += z
    ei += e
  }
  function serialize({ z, e, zi, ei, reason }) {
    const row = { z, e }
    if (z === 1 && e === 1 && equivalent(zh[zi], en[ei])) row.shared = true
    if (audit) {
      const left = rawZ.slice(zi, zi + z), right = rawE.slice(ei, ei + e)
      const keys = new Set(left.flatMap(x => [...x.keys]))
      const common = Array.from(new Set(right.flatMap(x => [...x.keys].filter(k => keys.has(k)))))
      const kinds = xs => xs.map(x => x.kind + (x.fig || x.equation || x.num ? '(' + (x.fig || x.equation || x.num) + ')' : ''))
      const len = xs => xs.reduce((s, x) => s + x.length, 0)
      const ratio = (len(left) + 12) / (len(right) + 12)
      audit.push({ ...row, zi, ei, reason, left: kinds(left), right: kinds(right),
        common: common.slice(0, 8), ratio: z && e ? +ratio.toFixed(2) : null })
    }
    return row
  }
  function gaps(z, e) {
    while (zi < z) emit(1, 0, 'zh-only')
    while (ei < e) emit(0, 1, 'en-only')
  }
  function consume(x) {
    gaps(x.zi, x.ei)
    if (x.separate) emit(1, 1, 'plate')
    emit(x.zend - zi, x.eend - ei, x.separate ? 'plate' : x.reason)
  }
  function ordinary(endZ, endE) {
    if (zi === endZ || ei === endE) return gaps(endZ, endE)
    const left = rawZ.slice(zi, endZ), right = rawE.slice(ei, endE)
    const Z = bundle(left, right), E = bundle(right, left)
    vocabulary(Z, E)
    const abstract = supplement(Z, E)
    if (abstract) {
      abstract.forEach(consume)
      return gaps(endZ, endE)
    }
    let i = 0, j = 0
    for (const anchor of [...anchors(Z, E), { i: Z.length, j: E.length }]) {
      const stopZ = Z[anchor.i], stopE = E[anchor.j]
      region(Z.slice(i, anchor.i), E.slice(j, anchor.j), editions).forEach(consume)
      gaps(stopZ?.i ?? endZ, stopE?.i ?? endE)
      if (stopZ && stopE) emit(stopZ.n, stopE.n, anchor.reason)
      i = anchor.i + 1
      j = anchor.j + 1
    }
  }
  for (const r of reviewed(rawZ, rawE, info.slug)) {
    ordinary(r.zi, r.ei)
    if (r.separate) gaps(zi + r.z, ei + r.e)
    else emit(r.z, r.e, 'reviewed')
  }
  ordinary(zh.length, en.length)
  return records.map(serialize)
}

export function match(zh, en, info = {}) {
  return solve(zh, en, info)
}

// Same path, with zero-based input positions and evidence for offline review.
export function explain(zh, en, info = {}) {
  const audit = []
  solve(zh, en, info, audit)
  return audit
}
