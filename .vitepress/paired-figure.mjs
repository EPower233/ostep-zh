// Run only on already matched rows, after links() and typeset(). The
// deliberately narrow grammar accepts whole plates, never fragments of prose.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'

const asset = /^\/figures\/(?:[\w+-][\w.+-]*\/)*[\w+-][\w.+-]*\.(svg|jpe?g|png)$/i

function sameArtwork(a, b, root) {
  const ext = asset.exec(a)?.[1]
  if (!ext || ext !== asset.exec(b)?.[1]) return false
  if (a === b) return true
  if (!root) return false
  try {
    const dir = realpathSync(resolve(root, 'public/figures')) + sep
    const paths = [a, b].map(s => realpathSync(resolve(root, 'public', '.' + s)))
    if (paths.some(p => !p.startsWith(dir))) return false
    const [x, y] = paths.map(p => statSync(p))
    if (!x.isFile() || !y.isFile() || !x.size || x.size !== y.size) return false
    const [u, v] = paths.map(p => readFileSync(p))
    // Equal SVG bytes in different directories could still resolve relative
    // resources differently. Only internal references are safe to relocate.
    if (/^svg$/i.test(ext) && /@import|xml:base|(?:href\s*=|url\()\s*(?!["']?#)/i.test(u.toString('utf8'))) return false
    const hash = data => createHash('sha256').update(data).digest('hex')
    return hash(u) === hash(v)
  } catch {
    return false
  }
}

// Preserve the generated size, scale, loader, keyboard and viewer attributes
// verbatim. Unknown attributes (e.g. srcset, id, ARIA references) opt out.
const picture = /^<p class="book-figure">\s*<img src="([^"<>]+)" alt="([^"<>]*)"((?: data-fluid-plate style="--plate-em:[\d.]+em;--plate-fit:[\d.]+%")? width="\d+" height="\d+" decoding="async"(?: loading="lazy")? data-plate="(?:tall|wide|normal)"(?: tabindex="0" role="button" aria-haspopup="dialog")?)>\s*<\/p>$/
const frame = /^<figure id="([\w.-]+)"( style="margin:\.4em 0;min-width:0")?>\s*(<p class="book-figure">[^]*?<\/p>)\s*(?:(<figcaption>|<div class="figure-caption">)([^]*?)(<\/figcaption>|<\/div>))?\s*<\/figure>$/
const anchor = /^(?:<div id="[\w.-]+" class="anchor-block"><\/div>\s*|<a id="[\w.-]+"><\/a>\s*|<div class="book-anchor">(?:\s*<a id="[\w.-]+"><\/a>)+\s*<\/div>\s*)+/

function plate(html) {
  const f = frame.exec(html)
  if (f?.[4]) {
    const end = f[4] === '<figcaption>' ? '</figcaption>' : '</div>'
    if (f[6] !== end || /<\/?(?:figure|figcaption|div|img|picture|script|style|iframe)\b/i.test(f[5])) return
  }
  const image = picture.exec(f ? f[3] : html)
  if (image) return { id:f?.[1], style:f?.[2] || '', caption:f?.[5] || '', src:image[1], alt:image[2], props:image[3] }
}

function group(html) {
  const prefix = html.match(anchor)?.[0] || ''
  html = html.slice(prefix.length)
  // Retain author-arranged panels as a single layout. Every panel must
  // correspond in order, with no additional labels or sibling paragraphs.
  const wrapper = /^(<div style="display:(?:flex|grid);[^"<>]*">)([^]*)<\/div>$/.exec(html)
  if (!wrapper) return {prefix, layout:'', items:[plate(html)]}
  const parts = wrapper[2].match(/<figure [^]*?<\/figure>|<p class="book-figure">[^]*?<\/p>/g)
  if (!parts || parts.length < 2 || wrapper[2].replace(/\s/g, '') !== parts.join('').replace(/\s/g, '')) return
  return {prefix, layout:wrapper[1], items:parts.map(plate)}
}

function merge(z, e, info) {
  if (!z || !e || !!z.id !== !!e.id || z.props !== e.props || z.style !== e.style ||
      !!z.caption !== !!e.caption || !sameArtwork(z.src, e.src, info.root)) return ''
  const [main, other] = z.id?.startsWith('pair-') || (!z.id && info.path?.startsWith('en/')) ? [e,z] : [z,e]
  if (main.id && other.id !== 'pair-' + main.id) return ''
  const alt = z.alt === e.alt ? z.alt : [z.alt,e.alt].filter(Boolean).join(' / ')
  const img = '<img src="' + main.src + '" alt="' + alt + '" data-alt-zh="' + z.alt +
    '" data-alt-en="' + e.alt + '"' + z.props + '>'
  if (!z.id) return '<p class="book-figure">' + img + '</p>'
  // The secondary target remains reachable in *all* language modes.
  let result = '<figure class="paired-figure" id="' + main.id + '"' + main.style +
    '><span class="paired-target" id="' + other.id + '"></span>' + img
  if (z.caption) {
    const text = z.caption === e.caption ? z.caption :
      '<div lang="zh-CN">' + z.caption + '</div><div lang="en">' + e.caption + '</div>'
    result += '<figcaption class="figure-caption">' + text + '</figcaption>'
  }
  return result + '</figure>'
}

export function pairedFigure(z, e, info = {}) {
  if (!e?.includes('<img ')) return ''
  if (e.includes('class="book-figure"') && e.includes('fig-en-')) {
    const shared = reviewedFigure(z || '', e, info)
    if (shared) return shared
  }
  if (!z?.includes('<img ')) return ''
  const a = group(z.trim()), b = group(e.trim())
  if (!a || !b || a.layout !== b.layout || a.items.length !== b.items.length) return ''
  const items = a.items.map((item,i) => merge(item,b.items[i],info))
  if (items.some(s => !s)) return ''
  const html = a.prefix + b.prefix + a.layout + items.join('\n') + (a.layout ? '</div>' : '')
  const ids = s => Array.from(s.matchAll(/\sid="([^"]+)"/g), m => m[1]).sort()
  const before = ids(z+e)
  if (new Set(before).size !== before.length || JSON.stringify(before) !== JSON.stringify(ids(html))) return ''
  return html
}
// Editions can redraw the same diagram with different labels or typography.
// The optional manifest records visual review of BOTH drawings. File names,
// figure positions, and similar-looking alt text alone never establish a pair.
const manifests = new Map()
function reviews({ root, slug, path }) {
  if (!root || !slug || !path) return []
  if (!manifests.has(root)) {
    const file = resolve(root, '.vitepress/figure-pairs.json')
    manifests.set(root, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null)
  }
  const config = manifests.get(root)
  if (config?.slug !== slug || !/^[\w-]+$/.test(slug)) return []
  const page = path.replace(/^(zh|en)\//, '')
  const list = config.pages?.[page]
  if (!Array.isArray(list) || !/^[\w-]+\.md$/.test(page)) return []
  return list.filter(item => {
    if (item.valid !== undefined) return item.valid
    const digest = createHash('sha256')
    for (const lang of ['zh','en']) {
      const name = item[lang]
      if (!name && lang === 'zh') continue
      if (!/^[\w-]+$/.test(name)) return false
      const url = '/figures/' + slug + '/' + lang + '/' + name + '.svg'
      const file = resolve(root, 'public', '.' + url)
      if (!existsSync(file)) return false
      digest.update(readFileSync(file, 'utf8').replaceAll('\r\n','\n'))
      item[lang + 'URL'] = url
      item[lang + 'Id'] = 'fig-' + lang + '-' + page.slice(0,-3) + '-' + name
    }
    item.valid = digest.digest('hex') === item.sha256
    return item.valid
  })
}

function reviewedPlate(html) {
  // VitePress treats a terminal "{private}" in the English alt text
  // as a Markdown attribute. It carries no role or layout.
  html = html?.replace('<p private="" class="book-figure">','<p class="book-figure">')
  const f = /^<div id="((?:pair-)?fig-[\w-]+)" class="book-figure">\s*(<p class="book-figure">[^]*?<\/p>)\s*<\/div>$/.exec(html?.trim())
  const p = f && picture.exec(f[2])
  if (p) return {id:f[1], src:p[1], props:p[3]}
}

function reviewedPair(a, b, list) {
  if (!b) return
  return list.find(x => b.src === x.enURL && b.id.replace(/^pair-/,'') === x.enId &&
    (x.zh ? a?.src === x.zhURL && a.id.replace(/^pair-/,'') === x.zhId : !a))
}

// Work on a chapter-local shallow copy of zh. Each edit either exposes an
// embedded plate or moves a reviewed plate across its own adjacent code block.
// Never split HTML or merge prose, never change the order of the code blocks.
export function alignFigurePairs(pairs, zh, en, info = {}) {
  const list = reviews(info)
  if (!list.length) return pairs
  let zi = 0, ei = 0
  const rows = []
  const plateOf = unit => reviewedPlate(unit?.html)
  const code = unit => /<div class="(?:language-[^"]+|book-listing[^"]*)"/.test(unit?.html)
  const prose = units => units.every(u => u.tag === 'p' && !u.html.includes('<img '))
  for (const row of pairs) {
    const a = zh.slice(zi,zi+row.z), b = en.slice(ei,ei+row.e)
    zi += row.z
    ei += row.e
    if (row.shared || a.length !== 3 || b.length !== 3) {
      rows.push(row)
      continue
    }
    if (reviewedPair(plateOf(a[1]),plateOf(b[1]),list) && prose([a[0],a[2],b[0],b[2]])) {
      rows.push({z:1,e:1},{z:1,e:1},{z:1,e:1})
    } else if (prose([...a.slice(0,2),...b.slice(1)]) &&
      list.some(x => x.afterCode && x.zhURL === plateOf(a[2])?.src) &&
      list.some(x => x.afterCode && x.enURL === plateOf(b[0])?.src)) {
      // Two different consecutive diagrams of ordinary and virtual inheritance
      // flank the same two paragraphs in opposite columns.
      rows.push({z:0,e:1},{z:1,e:1},{z:1,e:1},{z:1,e:0})
    } else rows.push(row)
  }
  const result = []
  zi = 0
  ei = 0
  for (let i=0; i<rows.length; ++i) {
    const r = rows[i], m = rows[i+1], n = rows[i+2]
    if (r.z===1 && !r.e && m?.z===1 && m.e===1 && !n?.z && n?.e===1 &&
        code(zh[zi+1]) && code(en[ei]) &&
        reviewedPair(plateOf(zh[zi]),plateOf(en[ei+1]),list)?.afterCode) {
      const picture = zh[zi]
      zh[zi] = zh[zi+1]
      zh[zi+1] = picture
      result.push(m, {z:1,e:1})
      zi+=2
      ei+=2
      i+=2
    } else {
      result.push(r)
      zi+=r.z
      ei+=r.e
    }
  }
  return result
}

function reviewedFigure(z, e, info) {
  const list = reviews(info)
  if (!list.length) return ''
  const a = reviewedPlate(z), b = reviewedPlate(e)
  if (!b || (z.trim() && !a)) return ''
  const item = reviewedPair(a,b,list)
  if (!item) return ''
  const enFirst = info.path.startsWith('en/')
  if (b.id.startsWith('pair-') === enFirst || (a && a.id.startsWith('pair-') !== enFirst)) return ''
  const [main, other] = enFirst || !a ? [b,a] : [a,b]
  const alias = other ? '<span class="paired-target" id="' + other.id + '"></span>' : ''
  const localized = item.use === 'localized'
  const selected = item.use === 'zh' || (localized && !enFirst) ? a : b
  const escape = s => s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const zh = escape(item.zhCaption), en = escape(item.enCaption)
  const variant = (lang,p) => {
    const [,w,h] = / width="(\d+)" height="(\d+)"/.exec(p.props)
    return ' data-' + lang + '-src="' + p.src + '" data-' + lang + '-size="' + w + ' ' + h + '"'
  }
  // staticHtml prefixes every *-src with the deployed site's base path.
  const source = localized ? variant('zh',a) + variant('en',b) : ''
  return '<figure class="paired-figure" id="' + main.id + '" data-reviewed-plate>' + alias +
    '<img src="' + selected.src + '" alt="' + zh + ' / ' + en + '" data-alt-zh="' + zh +
    '" data-alt-en="' + en + '"' + selected.props + source + '>' +
    '<figcaption class="figure-caption"><div lang="zh-CN">' + zh +
    '</div><div lang="en">' + en + '</div></figcaption></figure>'
}
