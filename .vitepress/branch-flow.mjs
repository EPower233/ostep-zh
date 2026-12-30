import { DomUtils, parseDocument } from 'htmlparser2'

const cls = (el, name) => el?.attribs?.class?.split(/\s+/).includes(name)
const tags = el => el?.children?.filter(c=>c.type==='tag') || []
const child = (el,name) => tags(el).find(c=>cls(c,name))
const visible = el => DomUtils.textContent(el).replace(/[\s\u200b]/g,'')

// Only an isolated two-column piecewise function. Annotate the *original*
// KaTeX elements. There is no re-typesetting, cloned text or substitute
// bracket. Nested arrays, continuation rows and unequal columns stay native.
export function branchFlow(tex,html) {
  if(!/\\begin\{cases\}/.test(tex) || (tex.match(/\\begin\b/g)||[]).length!==1 ||
      /\\(?:hline|cline|cr)\b|\\\\\s*\[/.test(tex) || !/\\end\{cases\}\s*(?:\\tag\{[^{}]*\})?\s*$/.test(tex)) return html
  const doc=parseDocument(html,{withStartIndices:true,withEndIndices:true})
  const table=DomUtils.findOne(n=>cls(n,'mtable'),doc.children)
  const group=table?.parent?.parent
  const base=group?.parent
  if(!cls(group,'minner')||!cls(base,'katex-base')||tags(base).length!==2 ||
     !cls(tags(group)[0],'mopen')||!cls(tags(group).at(-1),'nulldelimiter'))return html
  const strut=child(base,'katex-strut')
  const height=/height:(\d+(?:\.\d+)?)em/.exec(strut?.attribs.style||'')?.[1]
  if(!height || Number(height)<2 || Number(height)>12)return html
  const cols=tags(table).filter(n=>cls(n,'col-align-l'))
  if(cols.length!==2||tags(table).length!==3)return html
  const [values,conditions]=cols.map(col=>tags(child(child(child(col,'vlist-t'),'vlist-r'),'vlist')))
  if(values.length<2 || values.length!==conditions.length || values.length>6 ||
     [...values,...conditions].some(c=>!visible(c)||!child(c,'pstrut')||!child(c,'mord')))return html
  const length = nodes=>Math.max(...nodes.map(c=>visible(c).replace(/\p{Script=Han}/gu,'xx').length))
  const width=length(values)+length(conditions)
  if(width<16)return html
  const size=width>39?'wide':width>27?'medium':'short'
  const edits=[]
  function mark(el,name,style='') {
    const i=el.startIndex, j=html.indexOf('>',i)+1
    let tag=html.slice(i,j)
    tag=tag.includes('class="')?tag.replace('class="','class="'+name+' '):tag.replace('<span','<span class="'+name+'"')
    if(style) tag=tag.includes('style="')?tag.replace('style="','style="'+style+';'):tag.replace('>',' style="'+style+'">')
    edits.push([i,j,tag])
  }
  mark(base,'math-branches branch-'+size,'--branch-height:'+height+'em')
  for(let i=0;i<values.length;i++) {
    mark(values[i],'branch-value','--branch-order:'+(i*2))
    mark(conditions[i],'branch-test','--branch-order:'+(i*2+1))
    for(const atom of [values[i],conditions[i]]) {
     const test=child(atom,'mord')
     const joins=atom===conditions[i]?tags(test).filter((label,k)=>k>0&&cls(label,'text')&&/^(?:or|and|且|或|并且|以及|且有)$/.test(visible(label))):[]
     if (joins.length) {
       const start=tags(test)[0].startIndex
       const end=tags(test).at(-1).endIndex+1
       edits.push([start,start,'<span class="branch-clause">'])
       for(const label of joins) edits.push([label.startIndex,label.startIndex,'</span><wbr class="branch-opportunity"><span class="branch-clause">'])
       edits.push([end,end,'</span>'])
     }
     for(const label of tags(test).filter(node=>cls(node,'text'))) {
      for(const word of tags(label)) {
        if(!cls(word,'mord')||tags(word).length)continue
        const raw=html.slice(word.startIndex,word.endIndex+1)
        const wrapped=raw.replace(/([a-zA-Z,.;:)])(\u00a0|&nbsp;|&#160;)(?=[a-zA-Z(])/g,'$1$2<wbr class="branch-opportunity">')
        if(wrapped!==raw)edits.push([word.startIndex,word.endIndex+1,wrapped])
      }
     }
    }
  }
  let last=0, out=''
  for(const [i,j,s] of edits.sort((a,b)=>a[0]-b[0])){
    if(i<last)return html
    out+=html.slice(last,i)+s
    last=j
  }
  return out+html.slice(last)
}
