import { withBase } from 'vitepress'
import settings from '../book-settings.json'
import contents from './contents.json'
import { markId, valid, type ReadingMark } from './reading-marks'
import { hashMark, sourceMark, validPage } from './mark-legacy'

// Reuse the shelf's complete list of manuscript paths. The JSON file never
// supplies a URL, a storage key, a book title for navigation, or HTML.
type Entry = { link: string; text: string; n?: number }
const pages = new Map<string, Entry>()
function indexPages() {
  for (const group of contents) {
    for (const chapter of group.chapters) {
      for (const item of chapter.items) {
        const path = item.link.slice(1)
        pages.set(path + (path.endsWith('/') ? 'index.md' : '.md'), item)
      }
    }
  }
}

const format = 'epower-reading-marks'
export const maxBytes = 16 * 1024 * 1024
// Preserve the original Error.message for standalone callers. The panel
// chooses the display language, even when it changes after a failed import.
export class BackupError extends Error {
  constructor(message: string, readonly english: string) { super(message) }
}
const byteError = () => new BackupError('备份文件超过 16 MB，未作更改。', 'The backup exceeds 16 MB. No changes were made.')
const wrongBook = () => new BackupError('这份备份不属于本书，未作更改。', 'This backup belongs to another book. No changes were made.')
const badFormat = () => new BackupError('无法识别备份格式或版本，未作更改。', 'Unknown backup format or version. No changes were made.')
const countError = () => new BackupError('备份记录过多，未作更改。', 'The backup has too many entries. No changes were made.')
const fields = 'page title heading label piece child file top section sectionRow row legacyRow note quote'

function shape(value: unknown, fields: string): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = fields.split(' ')
  return Object.keys(value).every(key => keys.includes(key))
}

function pageInfo(path: unknown) {
  if (!validPage(path)) return
  if (!pages.size) indexPages()
  return pages.get(path)
}

function native(value: unknown) {
  if (!shape(value, fields)) return
  const mark = value as ReadingMark
  const page = pageInfo(mark.page)
  if (!page || !valid(mark) || mark.child > 1_000_000 || mark.piece > 1_000_000 ||
      Math.abs(mark.top) > 10_000_000 || /[<>:\\/\u0000-\u001f\u007f]/.test(mark.heading) ||
      (mark.legacyRow !== undefined && typeof mark.legacyRow !== 'boolean') ||
      (mark.quote !== undefined && !shape(mark.quote, 'index kind offset'))) return
  for (const row of [mark.row, mark.sectionRow]) {
    if (row && page.n !== undefined && Number(row.slice(1)) >= page.n) return
  }
  return mark
}

// Old hash readers exported arrays, without an envelope. Only a matching
// family, a known section and an in-range original block identify this book.
function fromBlocks(value: unknown) {
  if (!shape(value, 'sid i section label note updated') || typeof value.sid !== 'string') return
  const page = pageInfo('read/' + value.sid + '.md')
  if (!page?.n || typeof value.i !== 'number' || !Number.isSafeInteger(value.i) ||
      value.i < 0 || value.i >= page.n ||
      (value.section !== undefined && typeof value.section !== 'boolean') ||
      (value.label !== undefined && (typeof value.label !== 'string' || value.label.length > 120)) ||
      (value.note !== undefined && (typeof value.note !== 'string' || value.note.length > 4000)) ||
      (value.updated !== undefined && !Number.isFinite(value.updated))) return
  const mark = hashMark(value, withBase('/'))
  if (mark) return native({ ...mark, title: page.text })
}

function fromNotes(value: unknown) {
  if (!shape(value, 'page title index quote memo kind offset') || !pageInfo(value.page) ||
      typeof value.memo !== 'string' ||
      (value.kind !== undefined && (typeof value.kind !== 'string' || !['figure', 'table', 'code', 'formula'].includes(value.kind))) ||
      (value.offset !== undefined && !Number.isFinite(value.offset))) return
  return native(sourceMark(value, withBase('/'), false))
}

function checked(list: unknown[], convert: (v: unknown) => ReadingMark | undefined) {
  if (list.length > 50_000) throw countError()
  return list.map((item, index) => {
    const mark = convert(item)
    if (!mark) throw new BackupError('第 ' + (index + 1) + ' 条书签格式或位置无效，请核对书籍和文件。未作更改。',
      'Bookmark ' + (index + 1) + ' has an invalid format or location. Check the book and file. No changes were made.')
    return mark
  })
}

export function packMarks(marks: ReadingMark[]) {
  const data = { format, version: 1, book: settings.slug, marks: checked(marks, native) }
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json;charset=utf-8' })
  if (blob.size > maxBytes) throw byteError()
  return blob
}

export async function unpackMarks(file: Blob) {
  if (file.size > maxBytes) throw byteError()
  let data: unknown
  try {
    const bytes = await file.arrayBuffer()
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch { throw new BackupError('无法读取 JSON 文件，请检查文件是否完整。未作更改。', 'Could not read the JSON file. Check that the file is complete. No changes were made.') }

  if (Array.isArray(data)) {
    if (settings.type !== 'blocks' || !data.length) throw badFormat()
    return checked(data, fromBlocks)
  }
  if (!shape(data, 'format version book marks') || data.version !== 1 || !Array.isArray(data.marks))
    throw badFormat()
  if (data.format === format) {
    if (data.book !== settings.slug) throw wrongBook()
    return checked(data.marks, native)
  }
  if (data.format !== undefined || settings.type !== 'markdown') throw badFormat()
  const title = (settings as { legacyTitle?: string }).legacyTitle || settings.title
  if (data.book !== JSON.stringify([withBase('/'), title])) throw wrongBook()
  return checked(data.marks, fromNotes)
}

// The original array is the storage snapshot passed back at confirmation.
// Keep all existing records and their order, including any old duplicates.
export function planMerge(current: ReadingMark[], incoming: ReadingMark[]) {
  const next = current.slice()
  const positions = new Map<string, number>()
  current.forEach((mark, i) => {
    const key = markId(mark)
    positions.set(key, positions.has(key) ? -1 : i)
  })
  let added = 0, filled = 0, repeated = 0
  const conflicts: ReadingMark[] = []
  for (const mark of incoming) {
    const key = markId(mark)
    const index = positions.get(key)
    if (index === undefined) {
      positions.set(key, next.length)
      next.push(mark)
      added++
    } else if (!mark.note || next[index]?.note === mark.note) {
      repeated++
    } else if (index >= 0 && !next[index].note) {
      next[index] = { ...next[index], note: mark.note }
      filled++
    } else {
      conflicts.push(mark)
    }
  }
  return { current, next, added, filled, repeated, conflicts }
}
