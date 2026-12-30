// Primary-language anchors are used even when the reader shows the paired
// column. No row numbers or generated block positions are stored on disk.
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const fragment = locator => locator.split('|', 1)[0]

// Localize only generated controls. The manuscript's own links and their
// original wording stay intact inside their respective language columns.
const linkLabels = new Map([
  ['查看答案', ['查看答案', 'View answer']], ['查看自测答案', ['查看自测答案', 'View answer']],
  ['返回自测题', ['返回自测题', 'Back to check']], ['返回原题', ['返回原题', 'Back to question']],
  ['View answer', ['查看答案', 'View answer']], ['Collected answers', ['答案汇总', 'Collected answers']],
  ['Back to check', ['返回自测题', 'Back to check']], ['Back to problem', ['返回原题', 'Back to problem']],
  ['Back to question', ['返回原题', 'Back to question']]
])
function linkText(title, number) {
  const suffix = number ? ' ' + escape(number) : ''
  const labels = linkLabels.get(title)
  if (!labels) return escape(title) + suffix
  return '<span class="book-local-zh" lang="zh-CN">' + escape(labels[0]) + suffix + '</span>' +
    '<span class="book-local-en" lang="en">' + escape(labels[1]) + suffix + '</span>'
}

function url(base, path, loc) {
  const slug = path.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '.html')
  return base + slug.split('/').map(part => encodeURIComponent(part).replaceAll('%2B', '+')).join('/') +
    '#' + fragment(loc)
}

function nth(html, needle, count, start = 0) {
  let at = -1
  for (let i = 0; i < count; ++i) {
    at = html.indexOf(needle, start)
    if (at < 0) break
    start = at + needle.length
  }
  return at
}

// Markdown may split a numbered list across multiple <ol start="..."> runs.
function listItem(html, group, number) {
  const at = html.indexOf('<h2 id="' + group + '"')
  if (at < 0) return -1
  const next = html.indexOf('<h2 ', at + 1)
  const body = html.slice(at, next < 0 ? html.length : next)
  for (const list of body.matchAll(/<ol(?: start="(\d+)")?>([\s\S]*?)<\/ol>/g)) {
    let i = Number(list[1] || 1)
    for (const item of list[0].matchAll(/<li>/g)) {
      if (i++ === number) return at + list.index + item.index
    }
  }
  return -1
}

function locate(html, loc, edits, peer = '') {
  const [id, method, needle] = loc.split('|')
  const prefix = peer ? 'pair-' : ''
  if (!method) {
    const at = html.indexOf(' id="' + prefix + id + '"')
    if (peer && at >= 0) edits.push([at, at, peer])
    return at
  }
  const [type, value] = method.split(':')
  const n = Number(value)
  let at = -1
  if (type === 'find') {
    at = nth(html, needle, n)
  } else if (type === 'code') {
    const inner = nth(html, needle, n)
    if (inner >= 0) {
      // The reader replaces the outer VitePress language wrapper and keeps
      // the original pre. Tag the retained element so code tools still work.
      at = html.lastIndexOf('<pre', inner)
      if (at <= Math.max(html.lastIndexOf('\0', inner), html.lastIndexOf('</pre>', inner))) return -1
    }
  } else if (type === 'list') {
    at = listItem(html, needle, n)
  } else if (type === 'section') {
    // The Chinese answer key already links to the beginning of each section.
    // Keep those URLs intact and add exact question links separately.
    const start = html.indexOf(' id="' + prefix + '自我检测答案"')
    const label = nth(html, '>' + needle + ' 节</a>', n, start)
    if (start >= 0 && label > start) at = html.lastIndexOf('<a ', label)
  }
  if (at < 0) return -1
  const attr = peer || ' id="' + escape(id) + '"'
  if (html[at] === '<') {
    const end = html.indexOf('>', at)
    if (end < 0 || (!peer && html.slice(at, end).includes(' id='))) return -1
    edits.push([end, end, attr])
  } else {
    // Some keys include several independent answers in one paragraph.
    edits.push([at, at + needle.length, '<span' + attr + '>' + needle + '</span>'])
  }
  return at
}

function markLink(html, start, end, href, id, edits, samePage) {
  const target = decodeURIComponent(href)
  const hash = samePage ? target.slice(target.indexOf('#')) : ''
  const body = html.slice(start, end)
  for (const match of body.matchAll(/<a\b[^>]*? href="([^"]+)"[^>]*>/g)) {
    let dest
    try { dest = decodeURIComponent(match[1]) } catch { continue }
    if (target !== dest && (!samePage || hash !== dest)) continue
    // CS:APP 8.2 also points line-number references at the same exercise.
    // Keep those intact and use the actual exercise link in the guide.
    const text = body.slice(match.index + match[0].length, body.indexOf('</a>', match.index))
    if (!samePage && !/习题|答案|原题|exercise|answer|practice problem|solution/i.test(text)) continue
    let tag = match[0]
    if (!/\bbook-ref\b/.test(tag)) {
      tag = tag.includes(' class="')
        ? tag.replace(' class="', ' class="book-ref ')
        : tag.replace('<a ', '<a class="book-ref" ')
    }
    if (!tag.includes(' data-question=')) {
      tag = tag.slice(0, -1) + ' data-question="' + escape(id) + '">'
    }
    const at = start + match.index
    edits.push([at, at + match[0].length, tag])
    return true
  }
  return false
}

function apply(rows, columns, data, html, edits, path) {
  if (!edits.length) return
  const chunks = []
  let start = 0
  for (const [at, end, replacement] of edits.sort((a, b) => a[0] - b[0])) {
    if (at < start) throw Error('Overlapping question anchors: ' + path)
    chunks.push(html.slice(start, at), replacement)
    start = end
  }
  chunks.push(html.slice(start))
  const updated = chunks.join('').split('\0')
  if (updated.length !== rows.length) throw Error('Question changed row count: ' + path)
  for (let i = 0; i < rows.length; i++) {
    if (data[i] !== updated[i]) rows[i][columns[i]] = updated[i]
  }
}

// Use the question key, not the translation of an answer heading or its row.
// Unnumbered study items must point to each other uniquely within each page.
function peers(entries, path) {
  const unique = new Map()
  for (const entry of entries) {
    const id = fragment(entry[0])
    unique.set(id, unique.has(id) ? null : entry)
  }
  const result = new Map()
  for (const [id, item] of unique) {
    if (!item) continue
    if (id.startsWith('check-')) {
      result.set(id, item)
      continue
    }
    if (!id.startsWith('study-') || item[1] || item[3] !== '习题') continue
    const [link] = item[4] || []
    if (item[4]?.length !== 1 || link[1] !== path) continue
    const answer = unique.get(fragment(link[2]))
    if (!answer || answer[1] || answer[3] !== '答案' || answer[4]?.length !== 1) continue
    const [, back, target] = answer[4][0]
    if (back !== path || fragment(target) !== id) continue
    result.set(id, item)
    result.set('answer:' + id, answer)
  }
  return result
}

function annotatePeers(page, rows, all, main) {
  const other = all[page.pair]
  if (!other?.length || !all[page.path].some(([loc]) => /^(check|study)-/.test(loc))) return
  const paired = peers(other, page.pair)
  if (!paired.size) return
  const columns = rows.map(row => row.both ? 'both' : main === 'z' ? 'e' : 'z')
  const data = rows.map((row, i) => row[columns[i]] || '')
  const html = data.join('\0')
  const edits = []
  for (const [key, [loc, number,, role]] of peers(all[page.path], page.path)) {
    const peer = paired.get(key)
    if (!peer || peer[1] !== number || peer[3] !== role) continue
    const type = key.startsWith('check-') ? 'check' : 'study'
    const attr = ' data-peer-' + type + '="' + escape(fragment(loc)) + '"'
    if (locate(html, peer[0], edits, attr) < 0) {
      throw Error('Missing translated question in ' + page.path + ': ' + peer[0])
    }
  }
  apply(rows, columns, data, html, edits, page.path)
}

export function questionsFor(page, rows, all, base) {
  const entries = all[page.path]
  if (!entries?.length) return []
  const main = page.lang === 'en' ? 'e' : 'z'
  const columns = rows.map(row => row.both ? 'both' : main)
  const data = rows.map((row, i) => row[columns[i]] || '')
  const html = data.join('\0')
  const edits = []
  let current = 0, next = data[0]?.length || 0, prev = -1
  const matches = entries.map(([loc]) => {
    const at = locate(html, loc, edits)
    if (at <= prev) throw Error('Missing or out-of-order question in ' + page.path + ': ' + loc)
    while (at >= next && current < rows.length - 1) next += 1 + data[++current].length
    prev = at
    return {at, row:rows[current], id:fragment(loc)}
  })
  const quiz = entries.map(([, number, group, role, links = []], i) => {
    const {at, row, id} = matches[i]
    const added = []
    for (const [title, target, anchor] of links) {
      const href = url(base, target, anchor)
      if (markLink(html, at, matches[i + 1]?.at ?? html.length, href, id, edits, target === page.path)) continue
      added.push('<a class="book-ref" href="' + escape(href) + '">' + linkText(title, number) + '</a>')
    }
    if (added.length) {
      row.after = (row.after || '') + '<p class="book-links" data-question="' +
        escape(id) + '">' + added.join(' ') + '</p>'
    }
    return [id, number, group, role]
  })
  apply(rows, columns, data, html, edits, page.path)
  annotatePeers(page, rows, all, main)
  return quiz.filter(([,number]) => number)
}
