import { parseDocument } from 'htmlparser2'
import { pairedListing } from './code-listings.mjs'

// Work with ranges of the original HTML. Anchors, interactive examples and list
// markers must survive exactly once, including in the no-script document.
const blank = n => n.type === 'text' && !n.data.trim()
const classes = el => (el?.attribs?.class || '').split(/\s+/)
const anchor = el => el?.name && !el.children?.length &&
  (classes(el).some(x => ['anchor-block','book-anchor','book-ref-target'].includes(x)) ||
    (el.name==='a' && el.attribs.id && !el.attribs.href))
function decodeSide(html) {
  const root = parseDocument(html,{withStartIndices:true,withEndIndices:true,recognizeSelfClosing:true})
  const nodes = root.children.filter(n=>!blank(n))
  const cut = el => html.slice(el.startIndex,el.endIndex+1)
  const content = nodes.filter(n=>!anchor(n))
  return {html, nodes, cut, content}
}
const panel = el => el?.name === 'blockquote' && !Object.keys(el.attribs).length ||
  el?.name==='div' && classes(el).includes('custom-block') && Object.keys(el.attribs).length===1
function blocks(side,container) {
  const list = (container ? container.children : side.nodes).filter(n=>!blank(n))
  const out=[]
  for(const el of list){
    const tag=el.name, cls=classes(el)
    const isCode=tag==='pre' && cls.includes('book-code') ||
      tag==='div' && cls.some(c=>c.startsWith('language-'))
    if (panel(el) && side.cut(el).includes('<pre')) {
      out.push({el,what:'note',raw:side.cut(el)})
    } else if (isCode || tag==='img' || tag==='figure' || tag==='p' && cls.includes('book-figure') ||
        tag==='div' && cls.includes('domino-eq') ||
        tag==='div' && cls.includes('cluster-overview')) {
      out.push({el,what:isCode?'code':'fig',raw:side.cut(el)})
    }
  }
  return out
}
function sharedExact(l,r) {
  if (l!==r || /\s(?:id|href|aria-labelledby|aria-describedby)=/i.test(l)) return ''
  return l
}
const col=(language,text)=>text.trim()?'<div lang="'+language+'">'+text+'</div>':''
const shared=text=>'<div class="book-both">'+text+'</div>'

// Equal-length lists can still contain different examples. Only regroup
// if every listing-bearing item has a peer and the numbering is identical.
function listWithExamples(l,r,lang,figure) {
  const a=l.content[0],b=r.content[0]
  if (!['ol','ul'].includes(a?.name) || b?.name!==a.name ||
    l.content.length!==1||r.content.length!==1||!l.html.includes('<pre'))return
  const open=(side,el)=>side.html.slice(el.startIndex,side.html.indexOf('>',el.startIndex)+1)
  if(open(l,a)!==open(r,b)||!/^<(?:ul|ol)(?: start="[0-9]+")?>$/.test(open(l,a)))return
  const seq=el=>el.children.filter(n=>!blank(n))
  const z=seq(a),e=seq(b)
  if(z.length!==e.length || !z.length || [...z,...e].some(n=>n.name!=='li'||Object.keys(n.attribs).length))return
  const items=[]
  for (let i=0;i<z.length;i++) {
    const left=l.cut(z[i]).slice(4,-5),right=r.cut(e[i]).slice(4,-5)
    if(!left.trim()||!right.trim()||/<(?:ol|ul)\b/.test(left+right))return
    const paired=parallelParts(left,right,lang,figure)
    if(!paired&&(left.includes('<pre')||right.includes('<pre')))return
    let inner=paired?.inner||(paired?.both?shared(paired.both):'')
    if(!inner)inner=col('zh-CN',left)+col('en',right)
    items.push('<li><div class="book-twin book-interleaved">'+inner+'</div></li>')
  }
  const anchors=(s,n)=>s.html.slice(0,n.startIndex)+s.html.slice(n.endIndex+1)
  return {both:anchors(l,a)+anchors(r,b)+open(l,a)+items.join('')+'</'+a.name+'>'}
}

// A floated plate may precede a passage in one edition and follow it in
// the other. Pair the prose first, keeping every caption with its plate.
// Ordinary aligned runs and code sequences without plates retain source order.
function alignFloats(groups) {
  const leading=groups[0], trailing=groups.at(-1)
  const solitary=g=>!!g.z.trim()!==!!g.e.trim()
  if (!groups.some(solitary) || groups.length<2) return
  // The Chinese illustration precedes the explanation. Retain the extra
  // English caption directly under it and align both prose columns below.
  if(groups.length===2 && trailing.type==='fig' && !leading.z.trim() &&
      leading.e.trim() && trailing.z.trim() && !trailing.z.includes('figure-caption') &&
      /^\s*<p [^>]*id="(?:pair-)?fig-17-8"/.test(trailing.e)){
    const caption=trailing.e
    trailing.e=leading.e
    leading.e=''
    groups.splice(1,1,{object:trailing.object,z:'',e:caption},{z:trailing.z,e:trailing.e})
    return
  }
  if (groups.slice(1).some(g=>g.type!=='fig') &&
      !(groups.length===2 && trailing.type==='code' && /figure-caption/.test(trailing.z+trailing.e))) return
  const prose={z:[],e:[]}, tails=[]
  for (let i=0;i<groups.length;i++) {
    const g=groups[i], tail={}
    for(const k of ['z','e']){
      const raw=g[k]
      let end=0
      if(i && raw.includes('figure-caption')){
        const {nodes}=decodeSide(raw)
        for(const el of nodes){
          if(!classes(el).includes('figure-caption'))break
          end=el.endIndex+1
        }
      }
      tail[k]=raw.slice(0,end)
      const text=raw.slice(end)
      if(text.trim())prose[k].push(text)
    }
    tails.push(tail)
  }
  if(!prose.z.length||!prose.e.length)return
  // Never merge distinct groupings if either side has orphaned captions.
  if(tails.some(solitary))return
  if([...prose.z,...prose.e].some(x=>/<(?:pre|figure|img|table)\b|figure-caption/.test(x)))return
  for(let i=1;i<groups.length;i++)Object.assign(groups[i],tails[i])
  leading.z=prose.z.join('')
  leading.e=prose.e.join('')
}

// Rebuild a series of bilingual passages around their common exhibits. Only
// align one-to-one sequences. Unmatched samples stay with their explanations.
export function parallelParts(zh,en,lang,figure) {
  if (!zh || !en || !(/<(?:pre|img)\b/.test(zh)&&/<(?:pre|img)\b/.test(en))) return
  const l=decodeSide(zh), r=decodeSide(en)
  const a=l.content[0], b=r.content[0]
  if (a?.name==='ol'||a?.name==='ul') {
    const list=listWithExamples(l,r,lang,figure)
    if(list)return list
  }
  const nested=l.content.length===1 && r.content.length===1 && panel(a) && panel(b) &&
    a.name===b.name && a.attribs.class===b.attribs.class
  const left=blocks(l,nested&&a), right=blocks(r,nested&&b)
  if (!left.length || left.length!==right.length || left.some((x,i)=>x.what!==right[i].what)) return
  function bounds(s,el){
    if (!nested) return [0,s.html.length]
    const start=s.html.indexOf('>',el.startIndex)+1,end=s.html.lastIndexOf('</',el.endIndex)
    return [start,end]
  }
  let [zl,zr]=bounds(l,a), [el,er]=bounds(r,b)
  let hit=0, zcols=0, ecols=0
  const parts=[],objects=[],groups=[{}]
  const addText=(z,e)=>{
    if (z.trim()) zcols++
    if (e.trim()) ecols++
    Object.assign(groups.at(-1),{z,e})
  }
  for(let i=0;i<left.length;i++) {
    const x=left[i], y=right[i]
    const result=x.what==='code'?pairedListing(x.raw,y.raw,lang)
      :x.what==='note'?(x.el.name===y.el.name && x.el.attribs.class===y.el.attribs.class && parallelParts(x.raw,y.raw,lang,figure)?.both)
      :sharedExact(x.raw,y.raw) || figure?.(x.raw,y.raw)
    if(!result)continue
    // Stand-alone reference targets must not be hidden in a language column.
    const prefix=(side,el,start)=>{
      const t=side.html.slice(start,el.startIndex)
      const match=t.match(/(?:\s*<(?:div|span|a)\b(?=[^>]*\bid="[^"]+")[^>]*><\/(?:div|span|a)>)+\s*$/)
      return match ? [t.slice(0,match.index),match[0]] : [t,'']
    }
    const [z,za]=prefix(l,x.el,zl), [e,ea]=prefix(r,y.el,el)
    addText(z,e)
    objects.push(za+ea+result)
    groups.push({object:shared(za+ea+result), type:x.what})
    zl=x.el.endIndex+1
    el=y.el.endIndex+1
    hit++
  }
  if (!hit) return
  addText(zh.slice(zl,zr),en.slice(el,er))
  if (!zcols&&!ecols&&!nested) {
    // Only anchors and complete, shared plates/listings.
    return objects.length===1 ? {both:objects[0]} : {inner:groups.slice(1).map(g=>g.object).join(''),sharedOnly:true}
  }
  if (!zcols || !ecols) return
  alignFloats(groups)
  for(const g of groups)parts.push((g.object||'')+col('zh-CN',g.z)+col('en',g.e))
  const inner=parts.join('')
  if(!nested)return {inner}
  const outside=(side,el)=>side.html.slice(0,el.startIndex)+side.html.slice(el.endIndex+1)
  const cl=(a.attribs.class||'')+' book-twin book-interleaved'
  return {both:outside(l,a)+outside(r,b)+'<'+a.name+' class="'+cl.trim()+'">'+inner+'</'+a.name+'>'}
}