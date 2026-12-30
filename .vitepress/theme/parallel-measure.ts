// A pair normally shares a baseline in two columns. If a formula or native
// table would pan, first give both versions the full measure, in reading order.
// No content is cloned and no code here handles a wheel or scroll event.
export function parallelMeasure(root:HTMLElement,signal:AbortSignal) {
  const candidates = new Map<HTMLElement,HTMLElement[]>()
  const stacked = new Set<HTMLElement>()
  const inParallel = () => document.documentElement.dataset.bookLanguage==='bi' &&
    root.clientWidth > parseFloat(getComputedStyle(root).fontSize)*42
  const wideSelectors = '.katex-display,.math-unit>.katex-base,.book-table,.book-inference,.book-math-display,.book-listing.fixed-code pre'
  const assess = (rows:Map<HTMLElement,HTMLElement[]>) => {
    if (!rows.size || !inParallel() || !root.isConnected) return
    const expand:HTMLElement[]=[]
    for(const [row,boxes] of rows) {
      for(const box of boxes) {
        const room=box.clientWidth
        if (room>0 && box.scrollWidth>room+2) {
          expand.push(row)
          break
        }
      }
    }
    for(const row of expand) {
      row.classList.add('book-span')
      stacked.add(row)
    }
  }
  let next=0
  function recheck() {
    if (next || signal.aborted) return
    next=requestAnimationFrame(()=>{
      next=0
      if (signal.aborted) return
      for (const row of stacked) row.classList.remove('book-span')
      stacked.clear()
      assess(candidates)
    })
  }
  function add(part:HTMLElement) {
    if(root.dataset.parallel!=='1')return
    const fresh=new Map<HTMLElement,HTMLElement[]>()
    for(const row of part.querySelectorAll<HTMLElement>('.book-twin')) {
      const list=Array.from(row.querySelectorAll<HTMLElement>(wideSelectors))
      if (!list.length) continue
      fresh.set(row,list)
      candidates.set(row,list)
    }
    assess(fresh)
  }
  // The chapter observer notifies us of changes in column measure. The
  // language and font can change even if the measure happens to stay equal.
  if (root.dataset.parallel==='1') {
    const language = new MutationObserver(recheck)
    language.observe(document.documentElement,{attributes:true,attributeFilter:['data-book-language']})
    root.addEventListener('toggle', recheck, {signal,capture:true})
    document.fonts?.addEventListener('loadingdone',recheck,{signal})
    signal.addEventListener('abort',()=>{
      language.disconnect()
      cancelAnimationFrame(next)
      candidates.clear()
      stacked.clear()
    },{once:true})
    add(root)
  }
  return {add,recheck}
}
