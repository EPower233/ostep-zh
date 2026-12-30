import { reviewedPlates } from './shared-plates-map.mjs'

// Markdown plates are relative to the public folder. The bilingual JSON
// renderer already prepends the deployment base to artwork in 书库/assets.
function asset(src, base) {
  if (!src || !/^\/(?!\/)/.test(src)) return ''
  const url = base && src.startsWith(base) ? '/' + src.slice(base.length) : src
  return /^\/(?:figures|书库\/assets)\/(?:[\w+-][\w.+-]*\/)*[\w+-][\w.+-]*\.(?:svg|jpg|png)$/.test(url)
    ? url : ''
}

export function isSharedPlatePair(zhURL, enURL, {slug, base} = {}) {
  const z = asset(zhURL, base), e = asset(enURL, base)
  if (!z || !e || z === e) return false
  if (slug === 'cod-riscv-zh' || slug === 'ostep-zh') return reviewedPlates.get(slug + z) === e
  if (slug === 'csapp-3e-zh') {
    if (/^\/figures\/reader\/csapp-[\d-]+-zh\.svg$/.test(z)) return z.replace(/-zh\.svg$/, '-en.svg') === e
    return /^\/figures\/(?!en\/)[\w-]+\/[\w.+-]+\.svg$/.test(z) && z.replace('/figures/', '/figures/en/') === e
  }
  if (slug === 'computer-networking-9e' && !z.startsWith('/书库/assets/net/drawings/')) return false
  if (slug === 'clrs-4e' && !z.startsWith('/书库/assets/')) return false
  if (slug === 'discrete-math-8e' && !z.startsWith('/书库/assets/dm/drawings/')) return false
  if (!['computer-networking-9e', 'clrs-4e', 'discrete-math-8e'].includes(slug)) return false
  return /-zh\.svg$/.test(z) && (z.replace(/-zh\.svg$/, '-en.svg') === e ||
    (slug === 'clrs-4e' && z.replace(/-zh\.svg$/, '.svg') === e))
}

// Deliberately accept only the two whole-plate grammars emitted by these
// renderers. Links, prose, IDs on the image, figures nested in a list,
// and multiple panels stay in the original bilingual row.
const anchors = /^(?:(?:<div id="[\w.-]+" class="anchor-block"><\/div>|<a id="[\w.-]+"><\/a>|<div class="book-anchor">(?:\s*<a id="[\w.-]+"><\/a>)+\s*<\/div>)\s*)+/
const md = /^<p class="book-figure">\s*(<img [^<>]+>)\s*<\/p>$/
// In CS:APP §4, the Chinese caption immediately follows the artwork.
// The English caption follows a list of panel labels in a later row. Bind
// only a single, numbered caption whose two reference targets corroborate it.
const caption = /\s*<div class="figure-caption">\s*(<p>图\s*(\d+-\d+)(?!\d)(?:[^<]|<code>[^<>]*<\/code>)*<\/p>)\s*<\/div>$/
const bi = /^(<figure class="book-figure"(?: data-source-page="[\d–-]+")?(?: aria-describedby="b\d+(?: b\d+)*")?>)\s*(?:<picture class="stacked-plate"><source media="\(max-width:600px\)" srcset="([^"<>]+)">)?(<img [^<>]+>)(<\/picture>)?\s*<\/figure>$/
const legacy = /^<img src="([^"<>]+)" alt="([^"<>]*)"(?: data-fluid-plate style="(--plate-em:[\d.]+em;--plate-fit:[\d.]+%)")? width="(\d+)" height="(\d+)" decoding="async"(?: loading="lazy")? data-plate="(wide|tall|normal)"(?: tabindex="0" role="button" aria-haspopup="dialog")?>$/
const diagram = /^<img(?: loading="lazy")?(?: tabindex="0" role="button" aria-haspopup="dialog")? data-plate="figure" src="([^"<>]+)" class="[\w -]+" alt="([^"<>]*)" width="(\d+)" height="(\d+)" style="(width:[\d.]+em;max-width:100%;height:auto;aspect-ratio:[\d.]+ \/ [\d.]+)" decoding="async">$/
function plate(html) {
  const prefix = html.match(anchors)?.[0] || ''
  const body = html.slice(prefix.length)
  const p = md.exec(body)
  const f = !p && bi.exec(body)
  if (!p && (!f || !!f[2] !== !!f[4])) return
  const img = p ? p[1] : f[3]
  const match = (p ? legacy : diagram).exec(img)
  if (!match) return
  const [,src,alt] = match
  const [style, w, h, type] = p ? match.slice(3) : [match[5], match[3], match[4], 'figure']
  const narrow = f?.[2]
  if (+w < 1 || +h < 1 || (narrow && narrow !== src.replace(/\.svg$/, '-narrow.svg'))) return
  const frame = p ? '<figure class="book-figure">' : f[1]
  return {prefix, frame, src, alt, style:style || '', w, h, type, img, narrow}
}
const ids = html => Array.from(html.matchAll(/ id="([^"]+)"/g), m=>m[1])
const variant = (p, lang) => ' data-' + lang + '-src="' + p.src + '" data-' + lang + '-size="' +
  p.w + ' ' + p.h + '" data-' + lang + '-style="' + p.style + '" data-' + lang + '-plate="' + p.type + '"'

export function sharedPlates(z, e, info = {}) {
  if (!z?.includes('<img ') || !e?.includes('<img ')) return ''
  const tail = info.slug === 'csapp-3e-zh' && caption.exec(z.trimEnd())
  if (tail) z = z.slice(0, tail.index)
  const a = plate(z.trim()), b = plate(e.trim())
  if (!a || !b || !isSharedPlatePair(a.src, b.src, info)) return ''
  if (a.frame !== b.frame || !!a.narrow !== !!b.narrow || !!a.style !== !!b.style) return ''
  const invariant = p => p.img.replace(/ (?:src|alt|style|width|height|data-plate)="[^"]*"/g, '')
  if (invariant(a) !== invariant(b)) return ''
  const targets = ids(z+e)
  if (new Set(targets).size !== targets.length) return ''
  if (tail && (targets.length !== 2 || !targets.includes('fig-' + tail[2]) ||
    !targets.includes('pair-fig-' + tail[2]))) return ''
  const lang = info.pageLang === 'en' || (!info.pageLang && info.path?.startsWith('en/')) ? 'en' : 'zh'
  const main = lang === 'en' ? b : a
  const open = main.frame.slice(0,-1) + ' data-shared-plate="' + lang + '">'
  const metadata = ' data-shared-art data-alt-zh="' + a.alt + '" data-alt-en="' + b.alt + '"' +
    variant(a,'zh') + variant(b,'en')
  let img = main.img.slice(0,-1) + metadata + '>'
  if (main.narrow) {
    img = '<picture class="stacked-plate"><source media="(max-width:600px)" srcset="' + main.narrow +
      '" data-zh-srcset="' + a.narrow + '" data-en-srcset="' + b.narrow + '">' + img + '</picture>'
  }
  const note = tail ? '<figcaption class="figure-caption" lang="zh-CN">' + tail[1] + '</figcaption>' : ''
  return a.prefix + b.prefix + open + img +
    '<button type="button" class="plate-language" hidden></button>' + note + '</figure>'
}
