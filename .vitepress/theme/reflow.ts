// Native modal dialogs make everything behind them inert. Hit-testing the
// document then returns the backdrop. Locate the reading line by geometry.
function at(parent:Element, y:number) {
  const nodes=parent.children
  let lo=0,hi=nodes.length
  while(lo<hi) {
    const mid=(lo+hi)>>>1
    if(nodes[mid].getBoundingClientRect().bottom<=y) lo=mid+1
    else hi=mid
  }
  return nodes[Math.min(lo,nodes.length-1)]
}
// A short monolingual version can force the window to the top or bottom.
// Retain the original target until the user actually scrolls the new layout.
const last = new WeakMap<Element,{row:Element,top:number,fraction:number,y:number,actual:number,width:number}>()
export function saveLine() {
  const root=document.querySelector('.vp-doc .reading-text')
  if (!root) return
  const y=Math.min(innerHeight*.46,168)
  const previous=last.get(root)
  const same=previous && root.contains(previous.row) && previous.width===innerWidth &&
    Math.abs(previous.y-scrollY)<1.5 && Math.abs(previous.row.getBoundingClientRect().top-previous.actual)<2.5
  if (!same && scrollY<2) return
  const part=at(root,y)
  if (!same && (!part || part.classList.contains('book-pending'))) return
  const row=same ? previous.row : at(part,y)
  if (!row) return
  const start=row.getBoundingClientRect()
  if (start.top>innerHeight || start.bottom<=0) return
  const top=same ? previous.top : start.top
  const fraction=same ? previous.fraction :
    start.height>innerHeight && start.top<0 ? (y-start.top)/start.height : 0
  let cancelled=false
  const stop=()=>{cancelled=true}
  const ac=new AbortController()
  for (const t of ['wheel','touchstart','pointerdown','keydown']) window.addEventListener(t,stop,{signal:ac.signal,passive:true})
  return () => {
    const adjust=()=>{
      if(cancelled || !row.isConnected) return
      const rect=row.getBoundingClientRect()
      const target=fraction ? y-fraction*rect.height : Math.max(top,y-rect.height+4)
      if(Math.abs(rect.top-target)>.75) window.scrollBy({top:rect.top-target,behavior:'instant'})
      last.set(root,{row,top,fraction,y:scrollY,actual:row.getBoundingClientRect().top,width:innerWidth})
    }
    adjust()
    requestAnimationFrame(()=>requestAnimationFrame(()=>{adjust();ac.abort()}))
  }
}