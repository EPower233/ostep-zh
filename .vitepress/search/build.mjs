import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { keys, shard, words } from './terms.mjs'

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = s => s.replace(/&(amp|lt|gt|quot|apos|nbsp|#x[\da-f]+|#\d+);/gi, (_, name) =>
  entities[name] ?? String.fromCodePoint(parseInt(name.slice(name[1] === 'x' ? 2 : 1), name[1] === 'x' ? 16 : 10)))
const plain = s => decode(s).replace(/[\u200b\ufe0e]/g, '').replace(/\s+/g, ' ').trim()
const attr = (tag, name) => tag.match(new RegExp('\\s' + name + '=(["\'])(.*?)\\1'))?.[2] ?? ''
const breaks = /^(?:p|div|section|li|dt|dd|br|td|th|tr|pre|blockquote|figure|hr)$/
const voidTag = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/
const hidden = / class="[^"]*\b(?:katex|header-anchor|ignore-header|footnote-ref|footnote-backref|line-numbers-wrapper)\b/
const landmarks = /^(?:p|idx|alg|thm|theorem|fig|prog|tab|table|lemma|lem|cor|item|ex|ans)-/
const exercise = /^(习题|练习|答案)\s*\d/

// Consume only VitePress's rendered document, before any deferred page splitting.
// Skip entire KaTeX/SVG subtrees (including nested spans), keeping ordinary code,
// tables and image descriptions. IDs are taken from the HTML, never slugified again.
function passages(html, lang) {
  const rows = []
  let anchor = '', title = '', body = '', heading = false, headId = '', headText = ''
  let skip = '', depth = 0, rowDepth = 0, aliases = [], pending = []
  function flush() {
    if (!title) {
      body = ''
      return
    }
    let text = plain(body)
    if (heading || text) {
      // Bound JSON blocks even for long reference tables with few anchors.
      while (text.length > 3200) {
        rows.push({ anchor, title, text: text.slice(0, 3200), heading, aliases })
        heading = false
        text = text.slice(3104)
      }
      rows.push({ anchor, title, text, heading, aliases })
    }
    body = ''
    heading = false
  }
  for (const [token, slash, name] of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([\w:-]+)\b[^>]*>|[^<]+/g)) {
    if (skip) {
      if (name === skip && (depth += slash ? -1 : 1) === 0) skip = ''
      continue
    }
    if (!name) {
      if (token[0] === '<') continue
      if (headId) headText += token
      else body += token
      continue
    }
    // Inline foreign terms belong to the text. Generated bilingual labels,
    // like parallel rows, should contribute only their selected translation.
    const column = !slash && (rowDepth === 1 || token.includes('book-local-')) &&
      token.includes('lang=') && attr(token, 'lang').split('-')[0]
    if (!slash && (((column === 'zh' || column === 'en') && column !== lang) ||
      /^(?:svg|button|script|style)$/.test(name) ||
      (/^(?:span|a|div|sup)$/.test(name) && hidden.test(token)))) {
      if (voidTag.test(name) || token.endsWith('/>')) continue
      skip = name
      depth = 1
      if (!headId && name === 'span') body += token.includes('katex') ? '…' : ' '
      continue
    }
    if (rowDepth) {
      if (slash) rowDepth--
      else if (!voidTag.test(name) && !token.endsWith('/>')) rowDepth++
    } else if (!slash && token.includes('book-row') && attr(token, 'class').split(/\s+/).includes('book-row')) {
      rowDepth = 1
      const id = decode(attr(token, 'id'))
      if (id && title) {
        flush()
        anchor = id
        aliases = []
      }
    }
    if (/^h[1-6]$/.test(name)) {
      if (!slash) {
        flush()
        headId = decode(attr(token, 'id'))
        headText = ''
      } else if (headId) {
        title = plain(headText)
        aliases = exercise.test(title) ? pending : []
        pending = []
        anchor = aliases[0] || headId
        heading = true
        headId = ''
      }
      continue
    }
    if (headId) continue
    if (name === 'a' && !slash) {
      const id = decode(attr(token, 'id'))
      if (!landmarks.test(id)) continue
      // The printed page may change inside an exercise. Keep its dedicated anchor.
      if (/^(?:ex|ans)-/.test(id)) {
        flush()
        pending.push(id)
      } else if (title && !exercise.test(title) && body.trim()) {
        flush()
        anchor = id
        aliases = []
      }
    }
    if (name === 'img') body += ' ' + attr(token, 'alt') + ' '
    if (breaks.test(name)) body += ' '
  }
  flush()
  return rows
}

function pageRows(html, file, lang) {
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1]
  if (!main?.includes('vp-doc')) throw new Error('搜索需要完整的正文 HTML：' + file)
  const languages = lang === 'bi' ? (/\slang=["']en[-"']/.test(main) ? ['zh', 'en'] : ['zh']) : [lang]
  // Each language has its own heading chain and target IDs, even on one URL.
  const streams = languages.map(language => [language, passages(main, language)])
    .filter(([, rows]) => rows.length)
  if (!streams.length) throw new Error('缺少可供搜索的标题：' + file)
  return streams
}

// Store sorted document ID deltas as varints, with two low bits of term frequency.
// Plain JSON shards work on static hosts without any custom MIME/encoding setup.
function addDocument(postings, row, id) {
  const counts = new Map()
  const text = row.heading ? row.title + ' ' + row.text : row.text
  for (const word of words(text)) {
    for (const key of keys(word, true)) {
      if (key.length <= 80) counts.set(key, Math.min(3, (counts.get(key) ?? -1) + 1))
    }
  }
  if (row.heading && exercise.test(row.title)) {
    const prefix = row.title.startsWith('答案') ? '答案#' : '习题#'
    for (const n of row.title.match(/\d+/g)) counts.set(prefix + n, 3)
  }
  for (const [key, freq] of counts) {
    let list = postings.get(key)
    if (!list) postings.set(key, list = { last: 0, bytes: [] })
    let n = (id - list.last) * 4 + freq
    list.last = id
    while (n >= 128) {
      list.bytes.push((n & 127) | 128)
      n >>>= 7
    }
    list.bytes.push(n)
  }
}

export async function buildSearch(root, dist, { outputDir = join(dist, 'book-search') } = {}) {
  const input = resolve(root, dist)
  const out = resolve(root, outputDir)
  mkdirSync(join(out, 'text'), { recursive: true })
  mkdirSync(join(out, 'keys'), { recursive: true })
  const hash = createHash('sha256')
  const pages = [], headings = [], blocks = [], postings = new Map()
  let docs = 0, block = [], bytes = 0
  function save(file, data) {
    hash.update(data)
    writeFileSync(join(out, file + '.json'), data)
  }
  function flushBlock() {
    if (!block.length) return
    save('text/' + blocks.length, '[' + block.join(',') + ']')
    blocks.push(docs - block.length)
    block = []
    bytes = 0
  }
  const catalog = JSON.parse(readFileSync(join(root, '.vitepress', 'book-catalog.json'), 'utf8').replace(/^\uFEFF/, ''))
  const groups = [...new Set(catalog.pages.map(page => page.group))]
  // Keep original group keys for filtering. Some books have separate Chinese
  // and English routes for the same chapter, others use one bilingual route.
  const byPath = new Map(catalog.pages.map(page => [page.path, page]))
  const englishGroup = new Map()
  for (const page of catalog.pages) {
    const peer = byPath.get(page.pair)
    const name = page.eg || page.enGroup || (peer?.lang === 'en' && peer.group)
    if (name && !englishGroup.has(page.group)) englishGroup.set(page.group, name)
  }
  if (groups.includes('书后材料') && !englishGroup.has('书后材料')) englishGroup.set('书后材料', 'Back Matter')
  const groupsEn = Object.fromEntries(englishGroup)
  const exampleLang = catalog.pages.some(page => page.lang !== 'en') ? 'zh' : 'en'
  const examples = new Set()
  const examplesEn = new Set()
  for (const page of catalog.pages) {
    const file = page.path.replaceAll('\\', '/').replace(/\.md$/, '.html')
    const url = '/' + file.replace(/(^|\/)index\.html$/, '$1').split('/').map(encodeURIComponent).join('/')
    for (const [lang, rows] of pageRows(readFileSync(join(input, file), 'utf8'), file, page.lang)) {
      const peer = byPath.get(page.pair)
      const titleEn = page.enTitle || (peer?.lang === 'en' && peer.title)
      const entry = [docs, url, rows[0].title, page.group, lang]
      if (lang === 'zh' && titleEn) entry.push(titleEn)
      pages.push(entry)
      for (const row of rows) {
        if (row.heading && !exercise.test(row.title)) {
          headings.push([docs, row.title, row.anchor])
          if (examplesEn.size < 4 && lang === 'en' && !/书前|书后|前置|附录|索引|^(?:Front|Back) Matter|^Appendix/i.test(page.group)) {
            const label = row.title.replace(/^(?:(?:chapter|section)\s+)?§?\d+(?:\.\d+)*[\s.·:-]+/i, '').trim()
            if (label.length >= 3 && label.length <= 36 && /[a-z]/i.test(label) && !/\p{Script=Han}/u.test(label) &&
              !/^(?:contents|copyright|preface|exercises?|answers?|notes|summary)$/i.test(label)) examplesEn.add(label)
          }
          if (examples.size < 4 && lang === exampleLang && !/书前|书后|前置|附录|索引/.test(page.group)) {
            const label = row.title.replace(/^(?:第\s*\d+\s*[章节篇部]|§?\d+(?:\.\d+)*)[、\s.:：-]+/, '').trim()
            if (label.length >= 2 && label.length <= 16 && words(label).length &&
              !/^(目录|版权|序言|出版|译序|前言|致谢|扉页|封面|习题|练习|答案)/.test(label)) examples.add(label)
          }
        }
        addDocument(postings, row, docs)
        const record = [row.anchor, row.title, row.text]
        if (row.aliases.length > 1) record.push(row.aliases)
        const data = JSON.stringify(record)
        if (bytes + Buffer.byteLength(data) > 12288) flushBlock()
        block.push(data)
        bytes += Buffer.byteLength(data) + 1
        docs++
      }
    }
  }
  if (!pages.length) throw new Error('目录中未找到可搜索的页面：' + input)
  flushBlock()
  const buckets = Array.from({ length: 1024 }, () => Object.create(null))
  for (const [key, { bytes }] of postings) buckets[shard(key)][key] = Buffer.from(bytes).toString('base64')
  buckets.forEach((bucket, i) => save('keys/' + i, JSON.stringify(bucket)))
  const version = hash.update(JSON.stringify(pages)).digest('hex').slice(0, 12)
  const manifest = { version, pages, headings, blocks }
  writeFileSync(join(out, 'index.json'), JSON.stringify(manifest))
  writeFileSync(join(out, 'scopes.json'), JSON.stringify({ groups, groupsEn, examples: [...examples], examplesEn: [...examplesEn] }))
  console.log('搜索索引：', catalog.pages.length, '页，', docs, '段，', blocks.length, '个正文分片。')
}
