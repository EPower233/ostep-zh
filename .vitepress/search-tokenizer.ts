// Use the same tokenizer when building the local index and reading it in the browser.
// A function in VitePress site data is lost during JSON serialization.
const words = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-Hans', { granularity: 'word' })
  : undefined

export function tokenizeBook(text: string): string[] {
  const normalized = text.normalize('NFKC').toLowerCase()
  if (words) return Array.from(words.segment(normalized))
    .filter(item => item.isWordLike)
    .map(item => item.segment)
  return normalized.match(/\p{Script=Han}|[\p{Script=Latin}\p{N}_]+|[\p{L}\p{N}]/gu) ?? []
}

type Hit = { title: string; score: number }
type Index = { search(query: string, options?: { prefix: boolean; fuzzy: boolean }): Hit[] }
type Loader = () => Promise<{ default: string }>

// Cache loaded indexes for this dialog only. A new dialog or HMR update
// receives fresh loaders. No index is requested before the first query.
export function createBookSearch<T>(
  loaders: Record<string, Loader>, locale: string, home: boolean,
  MiniSearch: { loadJSON(json: string, options: T): Index }, options: T,
) {
  const cache = new Map<string, Promise<Index>>()
  async function lookup(key: string, query: string, target?: ReturnType<typeof numberedHeading>) {
    if (!cache.has(key)) {
      cache.set(key, loaders[key]().then(data => MiniSearch.loadJSON(data.default, options)))
    }
    const index = await cache.get(key)!
    if (target) {
      return index.search(target.number, { prefix: false, fuzzy: false })
        .filter(hit => numberedHeading(hit.title)?.key === target.key)
    }
    return index.search(query)
  }
  return {
    async search(query: string) {
      if (!query.trim()) return []
      const target = numberedHeading(query, true)
      const local = loaders[locale] ? await lookup(locale, query, target) : []
      if (!home && local.length) return local
      const others = Object.keys(loaders).filter(key => key !== locale)
      const hits = local.concat(...await Promise.all(others.map(async key => {
        try {
          return await lookup(key, query, target)
        } catch (error) {
          cache.delete(key)
          console.warn('Unable to load additional search index', key, error)
          return []
        }
      })))
      return hits.sort((a, b) => {
        if (target) {
          const zh = /^\p{Script=Han}/u
          const prefer = (hit: Hit) => Number(zh.test(hit.title) === zh.test(query.trim()))
          return prefer(b) - prefer(a) || b.score - a.score
        }
        return b.score - a.score
      })
    },
  }
}

// Ignore trailing difficulty markers and links on headings. A longer query
// with extra keywords should still use the ordinary full-text search.
function numberedHeading(text: string, whole = false) {
  const match = /^(?:(练?习题|exercises?)|答案|解答|(?:answers?|solutions?)(?:\s+to\s+exercises?)?)\s*(\d+(?:\.\d+)*)(?!\d|\.\d)/i.exec(text.normalize('NFKC').trim())
  if (!match || (whole && match[0] !== match.input)) return
  return { number: match[2], key: (match[1] ? 'exercise' : 'answer') + match[2] }
}
