// Run only on already matched rows, after links() and typeset(). The
// deliberately narrow grammar accepts whole plates, never fragments of prose.
import { createHash } from 'node:crypto'
import { readFileSync, realpathSync, statSync } from 'node:fs'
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
  if (!z?.includes('<img ') || !e?.includes('<img ')) return ''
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
