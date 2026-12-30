// Called on language switches and again when streamed chapters insert plates.
// The static fallback includes both descriptions, including in the print view.
export function syncFigureAlt(root: HTMLElement | null, language: string) {
  root?.querySelectorAll<HTMLImageElement>('img[data-alt-zh][data-alt-en]').forEach(image => {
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
