import { keys, normalize, shard, words } from './terms.mjs'

const pageSize = 8

function parseQuery(raw) {
  let text = normalize(raw).trim().replace(/^§\s*/, '')
  const id = text.match(/^#?(ex|ans)-((?:\d+-)+)(\d+)$/)
  if (id) text = id[2].slice(0, -1).replaceAll('-', '.') + (id[1] === 'ex' ? ' 习题 ' : ' 答案 ') + id[3]

  const section = text.match(/\d+(?:\.\d+)+/)?.[0]
  const rest = section ? text.replace(section, ' ').trim() : text
  const item = rest.match(/(?:习题|练习|答案|题|#)\s*[-#]?\s*(\d+)(?![\d.])\s*题?/) ??
    rest.match(/第\s*(\d+)\s*题/) ??
    (section && rest.match(/^-?\s*(\d+)\s*(?:题|答案)?$/))
  const number = item?.[1]
  const exercise = number && (rest.includes('答案') ? '答案#' : '习题#') + number
  const terms = words(item ? rest.replace(item[0], ' ').replace(/习题|练习|答案/g, '') : text)
  const grams = [...new Set(terms.flatMap(term => Array.from(keys(term))))]
  // Long pasted phrases must not fan out into unbounded network requests.
  const selected = grams.length <= 6 ? grams : Array.from({ length: 6 },
    (_, i) => grams[Math.round(i * (grams.length - 1) / 5)])
  if (exercise) selected.push(exercise)
  return { terms, selected, number, section: item && section, text }
}

function postings(base64) {
  const scores = new Map()
  if (typeof base64 !== 'string') return scores
  const bytes = atob(base64)
  let id = 0, n = 0, shift = 0
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes.charCodeAt(i)
    n |= (b & 127) << shift
    if (b >= 128) shift += 7
    else {
      id += n >>> 2
      scores.set(id, (n & 3) + 1)
      n = shift = 0
    }
  }
  return scores
}

function findBlock(starts, id) {
  let a = 0, b = starts.length
  while (b - a > 1) {
    const mid = (a + b) >>> 1
    if (starts[mid] <= id) a = mid
    else b = mid
  }
  return a
}

function snippet(text, terms) {
  const source = text.normalize('NFKC')
  const folded = source.toLowerCase()
  const first = terms.map(t => folded.indexOf(t)).find(i => i >= 0) ?? 0
  const start = Math.max(0, first - 33)
  return (start ? '…' : '') + source.slice(start, start + 112) + (start + 112 < source.length ? '…' : '')
}

// Yields the matching titles first. Each subsequent call to next() requests only
// enough passages for one more page. Read, parse and intersect everything off the UI thread.
export async function* search(read, raw, group = '', english = false) {
  const q = parseQuery(raw)
  if (!q.selected.length) {
    yield { hits: [], more: false }
    return
  }
  const { version, pages, headings, blocks } = await read('index')
  const starts = pages.map(([id]) => id)
  const pageOf = id => pages[findBlock(starts, id)]
  const matches = value => q.terms.every(term => value.includes(term))
  const eligible = page => !group || page[3] === group
  const preferEnglish = english && !/\p{Script=Han}/u.test(q.text)
  const languageScore = page => preferEnglish && page[4] === 'en' ? 1 : 0

  function result(id, anchor, label, body = '') {
    const [, url, page, group, lang, titleEn] = pageOf(id)
    const suffix = anchor.match(/^p-(\d+)$/)
    return {
      url: url + '#' + encodeURIComponent(anchor),
      group, lang,
      context: label === page ? '' : (english && titleEn || page),
      title: label + (suffix ? (english ? ' · p. ' + suffix[1] : ' · 第 ' + suffix[1] + ' 页') : ''),
      snippet: snippet(body, q.terms)
    }
  }

  const titles = []
  if (!q.number) for (const [id, label, anchor] of headings) {
    const page = pageOf(id)
    const name = normalize(label)
    if (!eligible(page) || !matches(name)) continue
    const plain = name.replace(/^[*\d.]+\s+/, '')
    const score = (plain === q.text ? 30 : plain.startsWith(q.text) ? 15 : 0)
      + (id === page[0] ? 10 : 0) - (/答案|解答|answers/i.test(page[2]) ? 8 : 0)
    titles.push({ id, label, anchor, score: score + languageScore(page) })
  }
  titles.sort((a, b) => b.score - a.score || a.label.length - b.label.length || a.id - b.id)
  if (titles.length) {
    const preview = new Map()
    for (const t of titles) {
      const hit = result(t.id, t.anchor, t.label)
      if (!preview.has(hit.url)) preview.set(hit.url, hit)
      if (preview.size === pageSize) break
    }
    yield { preview: true, hits: [...preview.values()] }
  }

  const lists = await Promise.all(q.selected.map(async key =>
    postings((await read('keys/' + shard(key), version))[key])))
  lists.sort((a, b) => a.size - b.size)
  const titleIds = new Set(titles.map(t => t.id))
  const body = []
  for (const id of lists[0].keys()) {
    if (titleIds.has(id) || !lists.every(list => list.has(id))) continue
    const page = pageOf(id)
    if (!eligible(page)) continue
    const score = lists.reduce((n, list) => n + list.get(id), 0) / lists.length
      - (/索引|\bindex\b/i.test(page[2]) || page[1].endsWith('/') ? 5 : 0)
      - (/答案|解答|answers/i.test(page[2]) ? 1 : 0)
    body.push({ id, score: score + languageScore(page) })
  }
  body.sort((a, b) => b.score - a.score || a.id - b.id)
  const ranked = titles.concat(body)
  const seen = new Set()
  let cursor = 0
  do {
    const hits = []
    // A false positive is possible for an n-gram intersection. Bound attempts
    // even when a common fragment has thousands of candidates and no exact hits.
    const end = Math.min(ranked.length, cursor + pageSize + 4)
    while (cursor < end && hits.length < pageSize) {
      const batch = ranked.slice(cursor, Math.min(end, cursor + Math.min(4, pageSize - hits.length)))
      cursor += batch.length
      const rows = await Promise.all(batch.map(async ({ id }) => {
        const block = findBlock(blocks, id)
        return (await read('text/' + block, version))[id - blocks[block]]
      }))
      rows.forEach(([anchor, label, text, aliases], i) => {
        const { id } = batch[i]
        if (!titleIds.has(id) && !matches(normalize(label + ' ' + text))) return
        const target = aliases?.find(a => a.endsWith('-' + q.number)) || anchor
        if (q.section) {
          const [, , title, group] = pageOf(id)
          const numbers = words([title, group, label, target.replaceAll('-', '.')].join(' '))
          if (!numbers.includes(q.section) && !numbers.includes(q.section + '.' + q.number)) return
        }
        const hit = result(id, target, label, text)
        if (seen.has(hit.url)) return
        seen.add(hit.url)
        hits.push(hit)
      })
    }
    yield { hits, more: cursor < ranked.length }
  } while (cursor < ranked.length)
}
