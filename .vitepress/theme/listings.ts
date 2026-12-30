function codeText(root:Element) {
  const host=root.querySelector('pre > code')
  if (!host) return ''
  const copy=host.cloneNode(true) as Element
  for(const formula of copy.querySelectorAll<HTMLElement>('[data-tex]')) {
    formula.replaceWith(formula.dataset.tex||formula.textContent||'')
  }
  return copy.textContent||''
}

export function bindListings(root:HTMLElement) {
  let timer=0
  const onClick=async (event:MouseEvent)=>{
    const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>('[data-book-code]'):null
    const listing=button?.closest('.book-listing')
    if (!listing||!button) return
    if (button.dataset.bookCode==='wrap') {
      const fixed=listing.classList.toggle('fixed-code')
      button.setAttribute('aria-pressed',String(!fixed))
      return
    }
    const text=codeText(listing)
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      button.textContent='已复制'
    } catch {
      const pre=listing.querySelector('pre')
      const selection=window.getSelection()
      if (selection && pre) {
        const range=document.createRange()
        range.selectNodeContents(pre)
        selection.removeAllRanges()
        selection.addRange(range)
      }
      button.textContent='请手动复制'
    }
    clearTimeout(timer)
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-book-code="copy"]')) if (b!==button) b.textContent='复制'
    timer=window.setTimeout(()=>{button.textContent='复制'},1800)
  }
  root.addEventListener('click',onClick)
  return ()=>{root.removeEventListener('click',onClick);clearTimeout(timer)}
}
