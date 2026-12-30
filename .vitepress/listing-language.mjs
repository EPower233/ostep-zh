// Also embedded verbatim in the stand-alone print view. Keep this self-contained.
// An inert template holds the alternate lines, never a second live pre/code.
export function syncListingLanguage(root, language) {
  const lang = language === 'en' ? 'en' : 'zh-CN'
  const listings = root.matches?.('[data-listing-pair]') ? [root] : root.querySelectorAll('[data-listing-pair]')
  for (const item of listings) {
    const pre = item.querySelector('pre')
    const code = pre?.querySelector('code')
    const alt = item.querySelector('template[data-listing-alt]')?.content
    if (!code || !alt || pre.lang === lang) continue
    const previous = document.createDocumentFragment()
    const left = pre.scrollLeft
    while (code.firstChild) previous.append(code.firstChild)
    code.append(alt)
    alt.append(previous)
    pre.lang = lang
    pre.scrollLeft = left
  }
}
