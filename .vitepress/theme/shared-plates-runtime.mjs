// Also embedded by book-print.mjs. Keep this function self-contained.
// Both localizations share one image and the standard reader's zoom target.
export function syncSharedPlates(root, language) {
  if (!root) return
  for (const plate of root.querySelectorAll('figure[data-shared-plate]')) {
    const image = plate.querySelector('img[data-shared-art]')
    const button = plate.querySelector('button.plate-language')
    if (!image || !button) continue
    const source = plate.querySelector('picture > source')
    const data = image.dataset
    function show(lang) {
      const english = lang === 'en'
      const [w, h] = data[lang + 'Size'].split(' ')
      const src = data[lang + 'Src']
      if (image.getAttribute('src') !== src) {
        image.width = Number(w)
        image.height = Number(h)
        image.dataset.plate = data[lang + 'Plate']
        const style = data[lang + 'Style']
        if (style) image.setAttribute('style', style)
        if (source) source.setAttribute('srcset', source.dataset[lang + 'Srcset'])
        image.setAttribute('src', src)
      }
      image.lang = english ? 'en' : 'zh-CN'
      image.alt = (english ? data.altEn : data.altZh) || ''
      if (image.getAttribute('role') === 'button' && !image.alt) {
        image.setAttribute('aria-label', english ? 'Enlarge figure' : '放大插图')
      } else image.removeAttribute('aria-label')
      const label = english ? '查看中文图' : 'View English figure'
      if (button.textContent !== label) button.textContent = label
      button.lang = english ? 'zh-CN' : 'en'
      button.hidden = language !== 'bi'
    }
    // A streamed part can trigger another refresh without a language change.
    // Keep each explicit choice while browsing this document in parallel.
    show(language === 'bi' ? plate.dataset.sharedPlate : language === 'en' ? 'en' : 'zh')
    button.onclick = () => {
      if (language !== 'bi') return
      plate.dataset.sharedPlate = plate.dataset.sharedPlate === 'en' ? 'zh' : 'en'
      show(plate.dataset.sharedPlate)
    }
  }
}
