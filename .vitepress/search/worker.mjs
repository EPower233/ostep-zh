import { search } from './engine.mjs'

const cache = new Map()
let current

function reader(base, signal) {
  const pending = new Map()
  return function read(path, version) {
    const url = base + path + '.json' + (version ? '?v=' + version : '')
    if (cache.has(url)) return cache.get(url)
    if (pending.has(url)) return pending.get(url)
    const request = fetch(url, { signal, cache: version ? 'default' : 'no-cache' })
      .then(response => {
        if (!response.ok) throw new Error('无法读取搜索数据')
        return response.json()
      }).then(value => {
        if (cache.size >= 48) cache.delete(cache.keys().next().value)
        cache.set(url, value)
        return value
      }).finally(() => pending.delete(url))
    pending.set(url, request)
    return request
  }
}

self.onmessage = async ({ data }) => {
  const { id, type, base, text, group } = data
  if (type !== 'more') {
    current?.controller.abort()
    current = null
    if (type === 'cancel') return
    const controller = new AbortController()
    current = { id, controller, it: search(reader(base, controller.signal), text, group, data.english) }
  }
  if (!current || id !== current.id) return
  const active = current
  try {
    while (active === current) {
      const { value, done } = await active.it.next()
      if (active !== current || done) return
      self.postMessage({ id, ...value })
      if (!value.preview) return
    }
  } catch {
    if (active !== current) return
    active.controller.abort()
    current = null
    self.postMessage({ id, error: true })
  }
}
