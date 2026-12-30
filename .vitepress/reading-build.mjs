import { listings } from './code-listings.mjs'
import { Parser } from 'htmlparser2'
import { createHash } from 'node:crypto'
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

// Content stays in the original Markdown files. Render the opening of each chapter
// as HTML. Later sections are static, independently cacheable reading blocks.
const escape = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const attr = (s, k) => s.match(new RegExp(`\\b${k}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1]
const identity = (s) => createHash('sha256').update(s).digest('hex').slice(0, 24)
const bytes = Buffer.byteLength
const figures = new Map()
function dimensions(file, view) {
  const key = view ? file + '#' + view : file
  if (figures.has(key)) return figures.get(key)
  const b = readFileSync(file)
  let w, h
  if (/\.svg$/i.test(file)) {
    // Two named views of one SVG can wrap independently. The full drawing
    // remains available at its existing URL without duplicating geometry.
    const tag = view
      ? b.toString('utf8').match(/<view\b[^>]*>/g)?.find(t => attr(t, 'id') === view)
      : b.toString('utf8', 0, 3500).match(/<svg\b[^>]*>/)?.[0]
    if (!tag) throw Error('Missing SVG or named view: ' + key)
    const vb = attr(tag, 'viewBox')?.trim().split(/[ ,]+/).map(Number)
    const num = (k) => {
      const v = attr(tag, k)
      return v && /^\d*\.?\d+(?:px|pt)?$/.test(v) ? parseFloat(v) : 0
    }
    w = num('width') || vb?.[2]
    h = num('height') || vb?.[3]
    if (vb?.[2] && vb?.[3] && Math.abs(w / h / (vb[2] / vb[3]) - 1) > 0.03) h = (w * vb[3]) / vb[2]
  } else if (b[0] === 137 && b[1] === 80) {
    w = b.readUInt32BE(16)
    h = b.readUInt32BE(20)
  } else if (b[0] === 255 && b[1] === 216) {
    let i = 2
    while (i + 9 < b.length && b[i] === 255) {
      const k = b[i + 1]
      if (k === 255) {
        i++
        continue
      }
      if ([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207].includes(k)) {
        h = b.readUInt16BE(i + 5)
        w = b.readUInt16BE(i + 7)
        break
      }
      if (k === 218 || k === 217) break
      i += b.readUInt16BE(i + 2) + 2
    }
  }
  if (!(w > 0 && h > 0)) throw Error('Unsupported image size: ' + file)
  const size = [w, h]
  figures.set(key, size)
  return size
}
function images(html, root) {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = attr(tag, 'src')
    if (!src?.startsWith('/figures/')) return tag
    const [path, view] = src.split('#')
    const file = resolve(root, 'public', '.' + decodeURIComponent(path))
    if (!existsSync(file)) throw Error(`Missing figure ${src}`)
    const [iw, ih] = dimensions(file, view)
    const cls = attr(tag, 'class') || ''
    const width = parseFloat(attr(tag, 'width')) || 0,
      height = parseFloat(attr(tag, 'height')) || 0
    const requested = width || (height ? (height * iw) / ih : iw)
    const w = Math.max(1, Math.round(requested)),
      h = Math.max(1, Math.round((requested * ih) / iw))
    const inline =
      /\b(?:inline-glyph|tree-glyph|inline-diagram)\b/.test(cls) || /vertical-align:\s*middle/.test(tag)
    // Preserve the editor's explicit dimensions and inline symbols. Only
    // free-standing plates can grow with the column and reader type size.
    const free = !inline && !view && !width && !height && !cls && !attr(tag, 'style') && /\.svg$/i.test(path)
    const sizing = view
      ? ` data-plate-view="${iw / ih}" style="aspect-ratio:${iw}/${ih}"`
      : free ? ` data-fluid-plate style="--plate-em:${+(w / 17).toFixed(3)}em;--plate-fit:${+Math.min(100, w / 6.65).toFixed(3)}%"` : ''
    // If a timeline wraps into two consecutive halves, either half can
    // open the complete labelled scheme from the same SVG in the viewer.
    const enlarge = attr(tag, 'data-enlarge')
    const full = enlarge && dimensions(file, enlarge)
    const props = sizing + (full ? ` data-enlarge-ratio="${full[0] / full[1]}" data-enlarge-size="${full[0]}"` : '') +
      ` width="${w}" height="${h}" decoding="async" loading="lazy"` +
      (inline
        ? ''
        : ` data-plate="${h / w > 1.27 ? 'tall' : w >= 510 ? 'wide' : 'normal'}" tabindex="0" role="button" aria-haspopup="dialog"`)
    return tag
      .replace(/\s(?:width|height|decoding|loading)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s*\/?>$/, props + '>')
  })
}
// Never split inside a table, list, equation, figure, code sample or callout.
// Keep the original markup and order, including the whitespace between nodes.
export function partsOf(source, split = true) {
  const elements = [],
    toc = []
  let depth = 0,
    head = null,
    skip = 0,
    unit = null
  const parser = new Parser(
    {
      onopentag(tag, a) {
        if (depth === 0) {
          unit = {
            at: parser.startIndex,
            tag,
            klass: a.class || '',
            ids: [],
            text: 0,
            heads: 0,
            images: 0,
            rows: 0,
            formula: 0,
          }
          elements.push(unit)
        }
        depth++
        if (!unit) return
        if (a.id) unit.ids.push(a.id)
        if (/^h[123]$/.test(tag) && a.id) {
          head = { tag, depth, id: a.id, title: '' }
          unit.heads++
        }
        if (
          head &&
          /(?:^|\s)(?:ignore-header|header-anchor|taocp-rec|footnote-ref|taocp-rating)(?:\s|$)/.test(
            a.class || ''
          ) &&
          !skip
        )
          skip = depth
        if (tag === 'img' && !/\b(?:inline-glyph|tree-glyph)\b/.test(a.class || ''))
          unit.images += Math.min(1800, Number(a.height) || 100)
        if (tag === 'tr') unit.rows++
        if (a.class?.includes('katex-block')) unit.formula++
      },
      ontext(t) {
        if (unit) unit.text += t.trim().length
        if (head && !skip) head.title += t
      },
      onclosetag() {
        if (head && depth === head.depth) {
          if (head.tag !== 'h1')
            toc.push([Number(head.tag[1]), head.id, head.title.replace(/[\u200b\n]/g, '').trim()])
          head = null
        }
        if (skip === depth) skip = 0
        depth--
        if (depth === 0) unit = null
      },
    },
    { decodeEntities: true, recognizeSelfClosing: true }
  )
  parser.end(source)
  if (depth !== 0) throw Error('Unbalanced reading document')
  if (!elements.length) return { slices: [{ content: source, ids: [], wide: 100, narrow: 140 }], toc }
  elements[0].at = 0
  for (let i = 0; i < elements.length; i++) {
    const q = elements[i],
      e = elements[i + 1]?.at ?? source.length
    q.length = bytes(source.slice(q.at, e))
    q.stub = !q.text && !q.images && !q.rows && q.length < 1200
  }
  const boundary = (i) => {
    const prev = elements[i - 1],
      cur = elements[i]
    if (!prev || !cur || prev.stub || /^h\d$/.test(prev.tag) || prev.tag === 'hr') return false
    if (/(?:figure-caption|figcaption|book-number)/.test(cur.klass) || cur.tag === 'figcaption') return false
    if (/(?:figure-caption--before|book-code-label)/.test(prev.klass)) return false
    if (cur.klass.includes('historical-reading')) return false
    if (prev.images && (cur.tag === 'small' || cur.klass.includes('caption'))) return false
    return true
  }
  const slices = []
  let start = 0,
    total = 0
  const finish = (end) => {
    const nodes = elements.slice(start, end)
    const content = source.slice(elements[start].at, elements[end]?.at ?? source.length)
    const ids = nodes.flatMap((el) => el.ids)
    const height = (ratio) =>
      Math.ceil(
        nodes.reduce(
          (t, q) =>
            t +
            (q.stub
              ? 0
              : (q.heads ? 66 : q.tag === 'hr' ? 40 : 15) +
                Math.max(1, Math.ceil(q.text / ratio)) * 29 +
                q.images * (ratio < 26 ? 0.68 : 0.88) +
                q.rows * 29 +
                q.formula * 31),
          0
        )
      )
    slices.push({ content, ids, wide: height(42), narrow: height(20) })
    start = end
    total = 0
  }
  const size = bytes(source)
  for (let i = 0; i < elements.length; i++) {
    const cap = start === 0 ? 100 * 1024 : 174 * 1024
    const q = elements[i],
      header = !!q.heads || (q.stub && !!elements[i + 1]?.heads)
    if (
      split &&
      size > 158 * 1024 &&
      i > start &&
      boundary(i) &&
      ((total >= cap * 0.65 && header) || (total > cap * 0.24 && total + q.length > cap) || total >= cap)
    )
      finish(i)
    total += q.length
  }
  finish(elements.length)
  if (slices.map((s) => s.content).join('') !== source) throw Error('Reading blocks lost content')
  return { slices, toc }
}
const write = (p, s) => {
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, s)
}
function staticHtml(s, base) {
  return s
    .replace(/ v-pre(?:="(?:true)?")?(?=[\s/>])(?=[^<>]*>)/g, '')
    .replace(/(\b(?:src|href)=["'])\/(?=figures\/|volume[1-4][ab]?\/)/g, '$1' + base)
}
function typeset(root, raw) {
  return images(raw, root)
    .replace(
      /<span class="katex-display">/g,
      '<span class="katex-display" tabindex="0" aria-haspopup="dialog">'
    )
    .replace(
      /(<a\b[^>]*\bhref="[^"]*"[^>]*>\s*<img\b[^>]+) tabindex="0" role="button" aria-haspopup="dialog"/g,
      '$1'
    )
    .replace(
      /<div class="((?:note|tip) custom-block github-alert)"><p class="custom-block-title">(?:TIP|NOTE)<\/p>\s*/g,
      (_, cls) => `<div class="${cls} ${cls.startsWith('tip') ? 'book-theorem' : 'book-note'}">`
    )
    .replace(
      /<div class="((?:note|tip) custom-block github-alert)">(?=<p class="custom-block-title">(?:\s*(?:<strong>|<a\b[^>]*>|<\/a>))*\s*(算法|定理|引理|推论))/g,
      (_, cls, title) => `<div class="${cls} ${title === '算法' ? 'book-algorithm' : 'book-theorem'}">`
    )
    .replace(
      /<(li|p)><strong>((?:[A-ZΑ-Ω]{1,2})\d{1,2}[.．])(?=\s*[［\[]|<\/strong>)/g,
      (_, element, label) =>
        `<${element} class="algorithm-step${label.length > 3 ? ' step-long' : ''}"><strong><span class="step-id">${label}</span>`
    )
    .replace(/<li>\s*<p class="(algorithm-step(?: step-long)?)">/g, '<li class="$1"><p>')
    .replace(/<p>\s*<\/p>/g, '')
    .replace(/<p>(\s*(?:<a id="[^"]+"><\/a>\s*)+)<\/p>/g, '<div class="book-anchor">$1</div>')
    .replace(
      /<p>(\([1-4]\))<\/p>(?=\s*<div class="language-text\b)/g,
      '<p class="book-code-label"><strong>$1</strong></p>'
    )
    .replace(/<p>(?:<strong>)?(\([0-9]{1,3}[a-z′]?\))(?:<\/strong>)?<\/p>/g, '<p class="book-number">$1</p>')
    .replace(
      /<p>(?=<span (?:v-pre )?data-tex="\([0-9]{1,3}[a-z′]?\)" class="katex">(?:[^<]|<\/?span\b[^>]*>)*<\/p>)/g,
      '<p class="book-number book-number-math">'
    )
    .replace(
      /<a href="([^"]*#(?:eq|ex|ans|thm|alg|fig|tab|table|prog)-[^"]+)">([^<\n]{1,12})<\/a>/g,
      '<a class="book-ref" href="$1">$2</a>'
    )
    .replace(/(<a class="header-anchor" href="[^"]+") aria-label="[^"]*"/g, '$1 aria-label="本段链接"')
}
function article(root, base, source, env, out, pageInfo, isDual, quiz) {
  const rel = pageInfo.path
  source=listings(source)
  const { slices, toc } = partsOf(source, !!out)
  const page = rel.replace(/\.md$/, '.html')
  const openChapter = pageInfo.lang === 'en' ? 'Open full chapter' : '打开完整章节'
  let chunks = ''
  const log = []
  for (let i = 0; i < slices.length; i++) {
    const { content, ids, wide, narrow } = slices[i]
    if (i === 0) {
      // These chapters have no user-supplied templates. Treat the trusted
      // pre-rendered body as one static value, not millions of Vue nodes.
      const initial = staticHtml(content, base)
      if (/(?:\sv-(?:if|for|bind|html|on|pre)\b|\s:(?:src|href)=|<script\b|<iframe\b)/i.test(initial))
        throw Error(`Not a static reading block: ${rel} ${i}`)
      chunks += `<section class="book-part" data-piece="0" v-html="${escape(JSON.stringify(initial))}"></section>\n`
      log.push([bytes(content), ids.length, wide])
      continue
    }
    const html = staticHtml(content, base)
    if (/(?:\sv-(?:if|for|bind|html|on|pre)\b|\s:(?:src|href)=|<script\b|<iframe\b)/i.test(html))
      throw Error(`Not a static reading block: ${rel} ${i}`)
    const file = identity(html) + '.txt'
    write(join(out, 'parts', file), html)
    const spec = [i, file, ids]
    chunks += `<section class="book-part book-pending" data-piece="${i}" data-book-part="${escape(JSON.stringify(spec))}" style="--est-wide:${wide}px;--est-mobile:${narrow}px"><div class="book-wait" aria-live="polite"><a class="book-load" href="${escape(base + 'print/' + page)}" target="_self">${openChapter}</a></div></section>\n`
    log.push([bytes(html), ids.length, wide])
  }
  if (out) {
    const full = staticHtml(source, base)
    const lang = pageInfo.lang === 'en' ? 'en' : 'zh-CN'
    write(
      join(out, 'full', page),
      `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${escape(env.frontmatter?.title || env.title || '')}</title></head><body><main><div class="vp-doc"><div class="reading-text" data-reading="${escape(rel)}" data-lang="${pageInfo.lang}" data-parallel="${isDual ? 1 : 0}">${full}</div></div></main></body></html>`
    )
    write(
      join(out, 'checks', page + '.json'),
      JSON.stringify({ page, size: bytes(source), parts: log, headings: toc.length })
    )
  }
  return `<div class="reading-text" data-reading="${escape(rel)}" data-outline="${escape(JSON.stringify(toc))}" data-quiz="${escape(JSON.stringify(quiz||[]))}" data-lang="${pageInfo.lang}" data-pair="${escape(pageInfo.pair||'')}" data-parallel="${isDual ? 1 : 0}">${chunks}</div>`
}
import { prepare } from './manuscript.mjs'

export function bookRendering(md, root, base) {
  const render = md.render.bind(md)
  const out = process.env.TAOCP_BUILD_STAGE
  const preparePage = prepare(root, base, render, raw => typeset(root,raw), out)
  md.render = (text, env = {}) => {
    const rel = env.realPath && env.relativePath?.replaceAll('\\','/')
    const result = render(text, env)
    if (!rel || rel === 'index.md') return result
    const { source, page, isDual, quiz } = preparePage(rel, result, env)
    return article(root, base, source, env, out, page, isDual, quiz)
  }
}
