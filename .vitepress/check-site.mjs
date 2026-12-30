// Offline audit. Keep one chapter in memory; detach persistent strings from input buffers.
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { existsSync, readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { paperTables } from './paper-tables.mjs'

const here = fileURLToPath(new URL('.', import.meta.url))
const read = path => readFileSync(path, 'utf8')
const detach = s => Buffer.from(s).toString()
const hash = s => createHash('sha256').update(s).digest('hex')
const route = page => page.replace(/(^|\/)index\.html$/, '$1')
const decode = s => { try { return decodeURIComponent(s) } catch { return s } }
const printMarkup = source => paperTables(source).replaceAll(' loading="lazy"', '')
  .replace(/ tabindex="0"(?: role="button")? aria-haspopup="dialog"/g, '')
const legacy = /\b(?:bilingual-(?:split|peer-pane|divider|paired|row-peer|rows)|reader-split-progress|syncScroll|BilingualLayout)\b/
const oldComponents = /^(?:bilinguallayout|(?:vp-?|book-?)?code-?(?:group|block|file|tab|tabs|sample)|client-?only|mermaid(?:-?diagram)?|script|iframe|template)$/i
const data = (a, name, fallback) => {
  try { return JSON.parse(a[name]) } catch { return fallback }
}
function firstDiff(a, b) {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const show = s => s.slice(Math.max(0, i - 35), i + 90)
  return { offset: i, reader: show(a), print: show(b) }
}
function walk(root, prefix = '', files = new Set()) {
  for (const f of readdirSync(join(root, prefix), { withFileTypes: true })) {
    if (f.isDirectory()) walk(root, prefix + f.name + '/', files)
    else if (f.isFile()) files.add(prefix + f.name)
  }
  return files
}

export function audit(vp, slug, parserRoot = vp) {
  const start = Date.now()
  const { Parser } = createRequire(join(parserRoot,'build.mjs'))('htmlparser2')
  const catalog = JSON.parse(read(join(vp, 'book-catalog.json')))
  const dist = join(vp, 'dist'), files = walk(dist)
  const base=process.env.PAGES_BASE_PATH||'/', host = 'https://reader.invalid'
  const pages = new Map(catalog.pages.map(p => [p.path.replace(/\.md$/, '.html'), p]))
  const counts = { catalog: catalog.pages.length, print: 0, matched: 0, readerBytes: 0, deferred: 0,
    rows: 0, twin: 0, shared: 0, headings: 0, anchors: 0, links: 0, media: 0, external: 0,
    fragments: 0, images: 0, tables: 0, pre: 0, tex: 0, katex: 0, mathml: 0, pairedTexts: 0 }
  const errors = {}, review = {}, chapter = {}
  // IDs and links are retained only until all chapters' anchor sets are known.
  const targets = new Map(), refs = [], parts = new Set(), checkedMedia = new Set()
  function issue(bucket, code, page, detail) {
    const group = bucket[code] ??= { count: 0, examples: [] }
    group.count++
    if (group.examples.length < (bucket === errors ? 100 : 10)) group.examples.push({ page, detail })
  }
  const fail = (code,page,detail) => issue(errors,code,page,detail)
  const warn = (code,page,detail) => issue(review,code,page,detail)
  if (!pages.size) fail('emptyCatalog','book-catalog.json')
  if (catalog.slug !== slug) fail('slugMismatch','book-catalog.json',catalog.slug)
  if (pages.size !== catalog.pages.length) fail('duplicateCatalogPath','book-catalog.json',pages.size)
  for (const f of files) {
    if (f.startsWith('print/') && f.endsWith('.html')) {
      counts.print++
      if (!pages.has(f.slice(6))) fail('extraPrint', f)
    } else if (f.endsWith('.html') && !pages.has(f) && !['index.html','404.html'].includes(f)) {
      warn('extraHtml',f)
    }
    if (/^assets\/[^/]+\.(css|js)$/.test(f) && !f.includes('.md.')) {
      const match = legacy.exec(read(join(dist, f)))
      if (match) fail('oldScrollBundle',f,match[0])
    }
  }
  const parse = (html, callbacks) => new Parser(callbacks, { decodeEntities: true, recognizeSelfClosing: true }).end(html)
  function remember(page, row, kind, raw) {
    if (!raw?.trim()) {
      if (kind === 'media') fail('emptyMedia',page,row)
      else warn('emptyLink',page,row)
      return
    }
    if (kind === 'media') counts.media++
    else counts.links++
    if (/^data:/i.test(raw)) return
    if (/^javascript:/i.test(raw)) { fail('scriptLink',page,row); return }
    if (/^(?:[\w+.-]+:|\/\/)/i.test(raw) && !raw.startsWith(host + base)) {
      counts.external++
      if (kind === 'media') warn('externalMedia',page,raw.slice(0,180))
      return
    }
    refs.push([page, row, kind, detach(raw.trim())])
  }
  function scan(html, state, home = false) {
    let depth = 0, skip = 0, navigation = 0, row = '', head = null, rowDepth = 0, langs = 0, twin = false
    const { page, ids, heads } = state
    const pieceIDs = []
    const snippet = detail => ({ row, text: String(detail).slice(0,170) })
    parse(html,{
      onopentag(tag,a) {
        depth++
        const cls = a.class || ''
        // Per-language question/backlink actions are audited as links. Do
        // not count these UI labels as words in the manuscript digest.
        if (!navigation && tag === 'p' && cls === 'book-links' && a['data-question']) navigation=depth
        if (/^book-row(?:\s|$)/.test(cls)) {
          rowDepth = depth
          langs = 0
          twin = cls.split(/\s+/).includes('book-twin')
          row = a.id ? detach(a.id) : ''
          if (row !== 'title') {
            const expected = 'b' + state.next++
            if (row !== expected) fail('rowSequence',page,{ expected,row })
          }
          state.rows++
          if (twin) state.twin++
        }
        if (rowDepth && depth === rowDepth+1 && tag === 'div') {
          if (a.lang === 'zh-CN') langs |= 1
          if (a.lang === 'en') langs |= 2
        }
        if (cls === 'book-both') state.shared++
        if (a.id) {
          const id = detach(a.id)
          if (ids.has(id)) fail('duplicateId',page,snippet(id))
          ids.add(id)
          pieceIDs.push(id)
        }
        if (tag === 'a' && a.name) state.names.add(detach(a.name))
        if (tag === 'a' || tag === 'area') {
          if (a.href !== undefined) remember(page,row,'link',a.href)
          if (cls === 'header-anchor' && (!head || decode(a.href?.slice(1)) !== head.id || !a.href?.startsWith('#')))
            fail('headingPermalink',page,{row,href:a.href,id:head?.id})
        }
        if (!home && /^h[1-6]$/.test(tag)) {
          head = {depth,id:a.id}
          if (!a.id) fail('headingNoId',page,{row,tag})
          if (a.id && /^h[23]$/.test(tag)) heads.push([+tag[1],a.id])
          if (tag === 'h1') state.h1++
          counts.headings++
        }
        if (tag === 'img') {
          counts.images++
          if (a.src === undefined && !a.srcset) fail('imageNoSource',page,row)
        }
        if (tag === 'table') counts.tables++
        if (tag === 'pre') counts.pre++
        if (a.src !== undefined) remember(page,row,'media',a.src)
        if (a.poster !== undefined) remember(page,row,'media',a.poster)
        if (a.srcset) {
          // Commas inside data URLs do not separate candidates.
          for (const candidate of a.srcset.matchAll(/(?:^|,)\s*(data:[^\s]+|[^,\s]+)(?:\s+[^,]*)?/gi))
            remember(page,row,'media',candidate[1])
        }
        if (tag === 'object' && a.data) remember(page,row,'media',a.data)
        if (tag === 'image' || tag === 'use') remember(page,row,'media',a.href || a['xlink:href'])
        for (const attr of ['aria-labelledby','aria-describedby','for']) {
          if (!home && a[attr]) for (const id of a[attr].trim().split(/\s+/)) state.idrefs.push([row,attr,id])
        }
        if (cls === 'katex') counts.katex++
        if (tag === 'math') counts.mathml++
        if (a['data-tex'] !== undefined) {
          counts.tex++
          if (!a['data-tex'].trim()) warn('emptyTex',page,row)
          if (!/\bkatex(?:-display|-block)?\b/.test(cls)) warn('texFallback',page,snippet(a['data-tex']))
        }
        if (tag === 'merror' || /(?:^|\s)(?:katex-error|math-error|mjx-merror|mathjax-error)(?:\s|$)/i.test(cls) || a['data-mjx-error'] !== undefined)
          fail('mathError',page,snippet(a.title || a['data-mjx-error'] || cls || tag))
        if (legacy.test(cls)) fail('oldScroll',page,snippet(cls))
        if ((oldComponents.test(tag) && !(tag==='template' && 'data-listing-alt' in a)) || 'v-pre' in a || 'v-html' in a || 'v-if' in a || 'v-for' in a ||
          'v-bind' in a || 'v-on' in a || ':src' in a || ':href' in a)
          fail('uncompiledElement',page,snippet('<'+tag+' '+Object.keys(a).join(' ')+'>'))
        if (!skip && (/^(?:code|pre|samp|kbd|svg|math|script|style)$/.test(tag) || cls.startsWith('katex'))) skip = depth
      },
      ontext(t) {
        if (state.text && !navigation) state.text.update(t)
        if (skip || !t.trim()) return
        if (/\$\$[^$\n]{1,400}\$\$|\\(?:begin\{(?:align|equation|matrix)|frac\{|sqrt\{|[([][^\n]+\\[)\]])/.test(t))
          warn('possibleRawTex',page,snippet(t))
        if (/```|::: ?code-group|<\/?(?:code|pre|CodeGroup|CodeBlock)\b|\{\{[^{}]{1,100}\}\}/.test(t))
          warn('possibleRawCode',page,snippet(t))
        if (t.includes('�')) warn('replacementCharacter',page,snippet(t))
      },
      onclosetag() {
        if (depth === rowDepth) {
          if (twin && langs !== 3) fail('incompleteTwin',page,{row,langs})
          rowDepth = 0
        }
        if (head?.depth === depth) head = null
        if (navigation === depth) navigation = 0
        if (skip === depth) skip = 0
        depth--
      }
    })
    return pieceIDs
  }
  const newState = page => ({page,ids:new Set(),names:new Set(),heads:[],idrefs:[],next:0,rows:0,twin:0,shared:0,h1:0})
  if (files.has('index.html')) {
    const home = read(join(dist,'index.html')).match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0]
    if (home) {
      const state = newState('index.html')
      scan(home,state,true)
      targets.set(state.page,state.ids)
    } else fail('missingContents','index.html')
  } else fail('missingHome','index.html')
  for (const [page, meta] of pages) {
    if (!files.has(page)) fail('missingReader',page)
    if (!files.has('print/'+page)) fail('missingPrint',page)
    if (meta.pair && !pages.has(meta.pair.replace(/\.md$/,'.html'))) fail('missingPair',page,meta.pair)
    if (!files.has(page) || !files.has('print/'+page)) continue
    try {
      const shell = read(join(dist,page))
      const paper = read(join(dist,'print',page))
      const state = newState(page)
      if (meta.pair) state.text = createHash('sha256')
      const stale = legacy.exec(shell)
      if (stale) fail('oldScrollShell',page,stale[0])
      const canonical = paper.match(/<link rel="canonical" href="([^"]+)"/)?.[1]
      if (decode(canonical) !== base+route(page)) fail('canonical',page,canonical)
      const open = shell.match(/<div class="reading-text" [^>]+>/)
      const full = paper.match(/<div class="reading-text" [^>]+>/)
      if (!open || !full) { fail('missingArticle',page); continue }
      const attrs = tag => {
        let result
        parse(tag,{onopentag(_,a) { result = a }})
        return result
      }
      const a = attrs(open[0])
      if (a['data-reading'] !== meta.path || attrs(full[0])['data-reading'] !== meta.path || a['data-lang'] !== meta.lang)
        fail('readerIdentity',page,a['data-reading'])
      if (meta.pair && a['data-parallel'] !== '1') fail('missingParallel',page)
      const mainEnd = shell.indexOf('</main>',open.index)
      const readerEnd = shell.lastIndexOf('</section>',mainEnd)
      const printEnd = paper.lastIndexOf('</div></div></main>')
      if (readerEnd < open.index || printEnd < full.index) { fail('malformedArticle',page); continue }
      const body = shell.slice(open.index+open[0].length,readerEnd+10)
      const printed = paper.slice(full.index+full[0].length,printEnd)
      const blocks = [...body.matchAll(/<section class="book-part(?: book-pending)?" [^>]*>/g)]
      if (!blocks.length || blocks[0].index !== 0) fail('missingOpening',page)
      const slices = []
      for (const [i, block] of blocks.entries()) {
        const b = attrs(block[0])
        const inner = body.slice(block.index+block[0].length,blocks[i+1]?.index).trimEnd()
        if (!inner.endsWith('</section>') || b['data-piece'] !== String(i)) fail('pieceSequence',page,i)
        if (!i) {
          if (b['data-book-part']) fail('deferredOpening',page)
          slices.push(inner.slice(0,-10))
          scan(slices[0],state)
          continue
        }
        const [idx,file,manifest] = data(b,'data-book-part',[])
        if (i !== idx || !/^[0-9a-f]{24}\.txt$/.test(file) || !Array.isArray(manifest)) {
          fail('badManifest',page,i)
          continue
        }
        if (!inner.includes('href="'+base+'print/'+page+'"')) fail('badPrintFallback',page,i)
        const path = 'reading/'+file
        if (!files.has(path)) { fail('missingPiece',page,file); continue }
        parts.add(path)
        const piece = read(join(dist,path))
        if (hash(piece).slice(0,24)+'.txt' !== file) fail('pieceDigest',page,file)
        slices.push(piece)
        const actual = scan(piece,state)
        if (actual.length !== manifest.length || actual.some((id,k)=>id!==manifest[k])) {
          const k = actual.findIndex((id,j)=>id!==manifest[j])
          fail('pieceAnchors',page,{i,file,k,actual:actual[k],claimed:manifest[k],counts:[actual.length,manifest.length]})
        }
        counts.deferred++
      }
      const outline = data(a,'data-outline',null)
      if (!Array.isArray(outline) || outline.length !== state.heads.length ||
        state.heads.some(([level,id],i) => level !== outline[i]?.[0] || id !== outline[i]?.[1]))
        fail('outlineMismatch',page,{actual:state.heads.length,claimed:outline?.length})
      if (!state.rows) fail('emptyReader',page)
      if (!state.h1) warn('missingH1',page)
      if (meta.pair && !state.twin && !state.shared) warn('noTwins',page)
      for (const [row,attr,id] of state.idrefs) if (!state.ids.has(id)) warn('unresolvedLabel',page,{row,attr,id})
      for (const id of state.names) state.ids.add(id)
      targets.set(page,state.ids)
      const source = slices.join(''), expected = printMarkup(source)
      const match = printed === expected
      if (!match) fail('printMismatch',page,firstDiff(expected,printed))
      else counts.matched++
      const bytes = Buffer.byteLength(source)
      counts.readerBytes += bytes
      counts.anchors += state.ids.size
      for (const k of ['rows','twin','shared']) counts[k] += state[k]
      chapter[page] = { match,bytes,parts:slices.length,rows:state.rows,twin:state.twin,shared:state.shared,
        ids:state.ids.size,sha256:hash(source),textSha256:state.text?.digest('hex') }
    } catch (error) {
      fail('auditException',page,String(error.stack).slice(0,400))
    }
  }
  for (const [page, meta] of pages) {
    if (!meta.pair) continue
    const peer = meta.pair.replace(/\.md$/,'.html')
    if (pages.get(peer)?.pair !== meta.path) { warn('nonReciprocalPair',page,peer); continue }
    if (page >= peer || !chapter[page] || !chapter[peer]) continue
    if (chapter[page].textSha256 !== chapter[peer].textSha256) warn('pairedTextDiff',page,peer)
    else counts.pairedTexts++
  }
  for (const f of files) if (f.startsWith('reading/') && f.endsWith('.txt') && !parts.has(f)) warn('orphanPiece',f)
  function resolveUrl(page,raw) {
    const url = new URL(raw,host+base+route(page))
    const path = decode(url.pathname)
    if (url.origin !== host || !path.startsWith(base)) return { outside:path }
    let f = path.slice(base.length)
    if (f.endsWith('/') || !f) f += 'index.html'
    if (!files.has(f)) {
      if (files.has(f+'.html')) f += '.html'
      else if (files.has(f+'/index.html')) f += '/index.html'
    }
    return { f, id:decode(url.hash.slice(1).split(':~:text=')[0]) }
  }
  for (const [page,row,kind,raw] of refs) {
    let resolved
    try { resolved = resolveUrl(page,raw) } catch { fail('invalidUrl',page,{row,raw}); continue }
    const {f,id,outside} = resolved
    if (outside) { fail('outsideBase',page,{row,kind,raw}); continue }
    if (!files.has(f)) { fail(kind === 'media' ? 'missingMedia':'missingLink',page,{row,raw,f}); continue }
    if (kind === 'media' && !checkedMedia.has(f)) {
      if (!statSync(join(dist,f)).size || (f.endsWith('.html') && !raw.startsWith('#'))) fail('invalidMedia',page,{row,raw})
      checkedMedia.add(f)
    }
    if (id) {
      counts.fragments++
      if (f.endsWith('.html')) {
        const ids = targets.get(f.replace(/^print\//,''))
        if (!ids) warn('unknownFragmentPage',page,{row,raw})
        else if (!ids.has(id) && id.toLowerCase() !== 'top') fail('missingFragment',page,{row,raw,f,id})
      } else if (/\.svg$/i.test(f) && !id.startsWith('svgView(')) {
        if (!targets.has(f)) targets.set(f,new Set([...read(join(dist,f)).matchAll(/\bid=["']([^"']+)["']/g)].map(m=>detach(m[1]))))
        if (!targets.get(f).has(id)) fail('missingSvgId',page,{row,raw})
      }
    }
    // The logical target above uses the canonical URL. HTML canonical links do
    // not change document.baseURI. Report actual print-only drift separately.
    if (page !== 'index.html' && !/^(?:[#?\/]|[\w+.-]+:)/.test(raw)) {
      const actual = resolveUrl('print/'+page,raw)
      if (!files.has(actual.f)) warn('printRelativeOnly',page,{row,raw,canonical:f,physical:actual.f})
    }
  }
  counts.uniquePieces = parts.size
  counts.uniqueMedia = checkedMedia.size
  const total = groups => Object.values(groups).reduce((s,x)=>s+x.count,0)
  return { slug, checkedAt:new Date().toISOString(), passed:!total(errors), counts, failures:total(errors), warnings:total(review), errors, review,
    seconds:(Date.now()-start)/1000, peakMiB:Math.ceil(process.resourceUsage().maxRSS/1024), chapter }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const slug=JSON.parse(read(join(here,'book-catalog.json'))).slug
  const result=audit(here,slug)
  console.log('Book audit',result.counts)
  if (result.warnings) console.warn('Review:',Object.keys(result.review))
  if (!result.passed) {
    console.error(JSON.stringify(result.errors,null,2).slice(0,12000))
    process.exitCode=1
  }
}
