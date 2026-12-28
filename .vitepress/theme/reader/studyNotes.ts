export interface StudyMark {
  page: string
  title: string
  index: number
  quote: string
  memo: string
}

export const MAX_BYTES = 2 * 1024 * 1024

// Only accept source paths, never URLs or fragments supplied by a backup.
export function pagePath(page: string) {
  if (typeof page !== 'string' || page.length > 1024 || !page.endsWith('.md') ||
    /[\\:%?#\u0000-\u001f\u007f]/.test(page) ||
    page.split('/').some(part => !part || part.startsWith('.') || part !== part.trim())) {
    throw new Error('Invalid source path')
  }
  return '/' + page.replace(/(?:(^|\/)index)?\.md$/, '$1').split('/').map(encodeURIComponent).join('/')
}

export function markKey(mark: StudyMark) {
  return JSON.stringify([mark.page, mark.index, mark.quote])
}

// Local records win. A second import of the same file is a no-op.
export function mergeMarks(local: StudyMark[], incoming: StudyMark[]) {
  const records = new Map<string, StudyMark>()
  for (const item of [...local, ...incoming]) {
    const key = markKey(item)
    if (!records.has(key)) records.set(key, item)
  }
  return Array.from(records.values())
}

function checkedMark(value: unknown): StudyMark {
  if (!value || typeof value !== 'object') throw new Error('Invalid record')
  const { page, title, index, quote, memo } = value as StudyMark
  pagePath(page)
  if (typeof title !== 'string' || title.length > 512 ||
    !Number.isSafeInteger(index) || index < 0 || index > 1000000 ||
    typeof quote !== 'string' || !quote.trim() || quote.length > 180 ||
    typeof memo !== 'string' || memo.length > 4000) throw new Error('Invalid record')
  return { page, title, index, quote, memo }
}

export function pack(book: string, marks: StudyMark[]) {
  const data = JSON.stringify({ version: 1, book, marks })
  if (new Blob([data]).size > MAX_BYTES) throw new Error('Too large')
  return data
}

export function unpack(book: string, data: string): StudyMark[] {
  if (new Blob([data]).size > MAX_BYTES) throw new Error('Too large')
  const raw = JSON.parse(data)
  if (raw?.version !== 1 || raw.book !== book || !Array.isArray(raw.marks)) {
    throw new Error('Invalid backup')
  }
  return mergeMarks([], raw.marks.map(checkedMark))
}
