// Index and worker must agree even when the browser and Node use different ICU dictionaries.
export const normalize = text => text.normalize('NFKC').toLowerCase()
export const words = text => normalize(text).match(
  /c\+\+|\p{Script=Han}+|\d+(?:\.\d+)+|[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{M}\d_]+/gu
) ?? []

const han = /^\p{Script=Han}/u
const number = /^\d+(?:\.\d+)*$/

// Adjacent pairs allow Chinese phrases and names of arbitrary length. Latin trigrams
// also cover word prefixes. Verify the complete query in the returned passages.
export function* keys(word, indexing = false) {
  if (number.test(word)) {
    yield word
    return
  }
  const chinese = han.test(word)
  const chars = Array.from(word)
  const width = chinese ? 2 : 3
  if (indexing && chinese && chars.length > 1) yield* chars
  if (chars.length <= width) yield word
  else for (let i = 0; i <= chars.length - width; i++) yield chars.slice(i, i + width).join('')
  if (indexing && !chinese && chars.length > 2) yield word.slice(0, 2)
}

export function shard(key) {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193)
  return (h ^ (h >>> 16)) & 1023
}
