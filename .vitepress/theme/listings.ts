import { syncListingLanguage } from '../listing-language.mjs'

function codeText(root:Element) {
  const host=root.querySelector('pre > code')
  if (!host) return ''
  const copy=host.cloneNode(true) as Element
  for(const formula of copy.querySelectorAll<HTMLElement>('[data-tex]')) {
    formula.replaceWith(formula.dataset.tex||formula.textContent||'')
  }
  for(const script of Array.from(copy.querySelectorAll('sub,sup')).reverse()) {
    script.replaceWith((script.tagName==='SUB'?'_':'^')+'{'+script.textContent+'}')
  }
  for(const title of copy.querySelectorAll('.pseudo-signature')) {
    title.textContent=title.textContent?.replace(/\r?\n[ \t]*/g, ' ')||''
  }
  return copy.textContent||''
}

function labels(listing:Element) {
  const en=document.documentElement.lang.startsWith('en')
  const tools=listing.querySelector('.listing-tools')
  if (!tools) return
  tools.setAttribute('aria-label',en?'Code tools':'代码工具')
  const toZh=listing.querySelector('pre')?.lang==='en'
  for (const b of tools.querySelectorAll<HTMLButtonElement>('[data-book-code]')) {
    let label='', title=''
    switch (b.dataset.bookCode) {
      case 'wrap':
        label=en?'Wrap':'换行'
        title=en?'Wrap long lines':'自动换行'
        break
      case 'copy':
        label=en?'Copy':'复制'
        title=en?'Copy code':'复制代码'
        break
      case 'comments':
        label=en?(toZh?'Show Chinese comments':'Show English comments'):(toZh?'查看中文注释':'查看英文注释')
        break
      case 'edition':
        label=en?(toZh?'Show Chinese edition':'Show English edition'):(toZh?'查看中文版':'查看英文版')
        break
      default: continue
    }
    if (b.textContent!==label) b.textContent=label
    b.title=title||label
  }
}

export function bindListings(root:HTMLElement) {
  let timer=0
  const html=document.documentElement
  const language=()=>html.dataset.bookLanguage||root.dataset.lang
  const localize=()=>root.querySelectorAll('.book-listing').forEach(labels)
  const refresh=()=>{
    syncListingLanguage(root,language())
    localize()
  }
  refresh()
  const observer=new MutationObserver(records=>{
    for(const record of records) {
      if (record.type==='attributes') {
        if(record.attributeName==='data-book-language' && record.oldValue!==language()) refresh()
        else localize()
        continue
      }
      // Deferred reading sections can arrive after the UI language changes.
      // Skip our own label updates and swaps of highlighted lines.
      if (record.target instanceof Element && record.target.closest('.book-listing')) continue
      for(const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue
        const items=node.matches('.book-listing')?[node]:node.querySelectorAll('.book-listing')
        for(const item of items) {
          syncListingLanguage(item,language())
          labels(item)
        }
      }
    }
  })
  observer.observe(root,{childList:true,subtree:true})
  observer.observe(html,{attributeFilter:['data-book-language','lang'],attributeOldValue:true})
  window.addEventListener('book-ui-change',localize)
  const onClick=async (event:MouseEvent)=>{
    const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>('[data-book-code]'):null
    const listing=button?.closest('.book-listing')
    if (!listing||!button) return
    if (button.dataset.bookCode==='comments'||button.dataset.bookCode==='edition') {
      syncListingLanguage(listing,listing.querySelector('pre')?.lang==='en'?'zh':'en')
      labels(listing)
      return
    }
    if (button.dataset.bookCode==='wrap') {
      const fixed=listing.classList.toggle('fixed-code')
      button.setAttribute('aria-pressed',String(!fixed))
      return
    }
    const text=codeText(listing)
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
      button.textContent=html.lang.startsWith('en')?'Copied':'已复制'
    } catch {
      const pre=listing.querySelector('pre')
      const selection=window.getSelection()
      if (selection && pre) {
        const range=document.createRange()
        range.selectNodeContents(pre)
        selection.removeAllRanges()
        selection.addRange(range)
      }
      button.textContent=html.lang.startsWith('en')?'Copy manually':'请手动复制'
    }
    clearTimeout(timer)
    const reset=()=>html.lang.startsWith('en')?'Copy':'复制'
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-book-code="copy"]')) if (b!==button) b.textContent=reset()
    timer=window.setTimeout(()=>{button.textContent=reset()},1800)
  }
  root.addEventListener('click',onClick)
  return ()=>{
    observer.disconnect()
    window.removeEventListener('book-ui-change',localize)
    root.removeEventListener('click',onClick)
    clearTimeout(timer)
  }
}
