// Called on language switches and again when streamed chapters insert plates.
// The static fallback includes both descriptions, including in the print view.
export function syncFigureAlt(root: HTMLElement | null, language: string) {
  root?.querySelectorAll<HTMLImageElement>('img[data-alt-zh][data-alt-en]:not([data-shared-art])').forEach(image => {
    // One DOM image, even when the source labels are translated. Keep
    // intrinsic dimensions, zoom geometry and responsive sizing in sync.
    const english = language === 'en'
    const src = english ? image.dataset.enSrc : image.dataset.zhSrc
    const size = english ? image.dataset.enSize : image.dataset.zhSize
    if (src && size && image.getAttribute('src') !== src) {
      const [width, height] = size.split(' ').map(Number)
      image.width = width
      image.height = height
      image.dataset.plate = height / width > 1.27 ? 'tall' : width >= 510 ? 'wide' : 'normal'
      image.style.setProperty('--plate-em', (width / 17).toFixed(3) + 'em')
      image.style.setProperty('--plate-fit', Math.min(100, width / 6.65).toFixed(3) + '%')
      image.setAttribute('src', src)
    }
    const zh = image.dataset.altZh || ''
    const en = image.dataset.altEn || ''
    const both = zh === en ? zh : [zh, en].filter(Boolean).join(' / ')
    const text = language === 'zh' ? zh : language === 'en' ? en : both
    if (image.alt !== text) image.alt = text
    if (image.getAttribute('role') === 'button') {
      if (!text) image.setAttribute('aria-label', language === 'zh' ? '放大插图' :
        language === 'en' ? 'Enlarge illustration' : '放大插图 / Enlarge illustration')
      else image.removeAttribute('aria-label')
    }
    image.lang = language === 'en' ? 'en' : 'zh-CN'
  })
}
