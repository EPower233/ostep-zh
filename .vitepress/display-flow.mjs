import { alignedMath as nativeAligned } from './aligned-math.mts'
import { DomUtils, parseDocument } from 'htmlparser2'
import { branchFlow } from './branch-flow.mjs'

// Positive row spacing in the outer environment only. TeX's 10pt text
// em scales with the chosen reading size. Unsupported lengths, negative
// adjustments, manual rules and nested arrays keep KaTeX's own layout.
function spacedRows(tex, html, macros) {
  const outer = tex.match(/^(\\begin\{(aligned|align\*|gathered)\})([\s\S]+)(\\end\{\2\}\s*(?:\\tag\{[^{}]*\})?)$/)
  if (!outer || !/\\\\\s*\[/.test(outer[3]) || /\\(?:begin|end|hline|cr)\b|%/.test(outer[3])) return html
  const gaps = []
  let depth = 0, last = 0, body = ''
  for (const m of outer[3].matchAll(/\\(?:\\|[{}])|[{}]/g)) {
    if (m[0] === '{') depth++
    else if (m[0] === '}') depth--
    else if (m[0] === '\\\\' && !depth) {
      const boundary = m.index + 2
      const next = outer[3].slice(boundary)
      const length = next.match(/^\s*\[\s*(\d+(?:\.\d+)?|\.\d+)\s*(pt|em|ex)\s*\]/)
      if (!length && /^\s*\[/.test(next)) return html
      const value = length ? Number(length[1]) / (length[2] === 'pt' ? 10 : 1) : 0
      if (value > 3) return html
      gaps.push(value ? value + (length[2] === 'ex' ? 'ex' : 'em') : '')
      body += outer[3].slice(last,boundary)
      last = boundary + (length?.[0].length || 0)
    }
  }
  if (depth || !gaps.some(Boolean)) return html
  const cleaned = outer[1] + body + outer[3].slice(last) + outer[4]
  // The original table is passed intact. nativeAligned verifies the glyphs
  // of every reconstructed cell against it before accepting a reflow.
  const result = nativeAligned(cleaned,html,macros)
  if (!result.includes('class="math-lines ') || result.includes('math-multi')) return html
  let index = 0
  const spaced = result.replace(/<span class="math-row">/g, row => {
    const gap = gaps[index++ - 1]
    return gap ? '<span class="math-row" style="--row-skip:'+gap+'">' : row
  })
  return index === gaps.length+1 ? spaced : html
}

// A single column without a vertical fence, a rule or an explicit column
// separator is often a chain of equations set as an array. Keep each row
// and its original text style. Do not touch tabulations and matrices.
function simpleArray(tex,html,macros) {
  const m = tex.match(/^\\begin\s*\{array\}\s*\{\s*([lrc])\s*\}([\s\S]+)\\end\s*\{array\}(\s*(?:\\tag\{[^{}]*\})?)$/)
  if (!m || /[&%]|\\(?:begin|end|hline|cline|cr|vphantom|phantom|underbrace|overbrace)\b|\\\\\s*\[/.test(m[2])) return html
  const rows = m[2].split('\\\\')
  if (!rows.at(-1)?.trim()) rows.pop()
  if (!rows.length || rows.some(r=>!r.trim()) || !rows.some(r=>r.length>26 && /=.*=/.test(r))) return html
  const src = '\\begin{gathered}'+rows.map(t=>'\\textstyle '+t.trim()).join('\\\\')+'\\end{gathered}'+m[3]
  const aligned = nativeAligned(src,html,macros)
  return aligned.replace('class="math-lines math-center"', 'class="math-lines math-array-'+m[1]+'"')
}

const clean = text => text.replace(/[\s\u200b]/g,'')
const tags = el => el.children.filter(child=>child.type==='tag')
const has = (el,name) => el.attribs?.class?.split(/\s+/).includes(name)
const glyphs = el => clean(DomUtils.textContent(el))

// Expose word boundaries in top-level prose only. A text label inside a
// fraction, radical, matrix, script, operator or function stays untouched.
function opportunities(html) {
  if (!html.includes('class="mord text"') && !html.includes('class="math-lines math-align"') &&
      !html.includes('class="mord"><span class="mrel"')) return html
  const tree = parseDocument(html,{withStartIndices:true,withEndIndices:true})
  const changes = []
  const edit = (i,j,text) => changes.push([i,j,text])
  // Reserve the loss of a shared equality column for an unusually wide
  // term. A short system stays on its original grid even on phones.
  for (const lines of DomUtils.findAll(el=>has(el,'math-align')&&!has(el,'math-long-left'),tree.children)) {
    let lhs=0, rhs=0
    for (const row of tags(lines)) {
      const [left,right]=tags(row)
      if (!left || !right) continue
      lhs=Math.max(lhs,glyphs(left).length)
      const units=DomUtils.findAll(el=>has(el,'katex-base'),right.children)
      for (const u of units) {
        const chars=glyphs(u).replace(/\p{Script=Han}/gu,'xx').length
        const tall=DomUtils.findOne(el=>has(el,'mtable')||has(el,'sqrt'),u.children)
        rhs=Math.max(rhs,chars+(tall?5:0))
      }
    }
    if (rhs>=12 && lhs+rhs>=18) {
      const j=html.indexOf('>',lines.startIndex)+1
      edit(lines.startIndex,j,html.slice(lines.startIndex,j).replace('math-align','math-align math-tight-pair'))
    }
  }
  for (const base of DomUtils.findAll(el=>has(el,'katex-base'), tree.children)) {
    const units = tags(base)
    if (!units.length || !has(units[0],'katex-strut')) continue
    const strut = units.shift()
    const n = glyphs(base).length
    if (n < 13) continue
    const notes = units.filter(u=>has(u,'text') && /[a-zA-Z]{2}[\s\u00a0]+[a-zA-Z]{2}/.test(DomUtils.textContent(u)))
    if (notes.length && n>=19 && !units.some(u=>has(u,'minner'))) {
      const at = base.startIndex
      const end = html.indexOf('>',at)+1
      edit(at,end,html.slice(at,end).replace('class="katex-base','class="katex-base math-prose'))
      let start=null, last=null
      for (const unit of [...units,null]) {
        if (unit && !has(unit,'text')) {
          start ??= unit.startIndex
          last=unit.endIndex+1
        } else if (start!=null) {
          edit(start,start,'<span class="math-prose-fragment">')
          edit(last,last,'</span>')
          start=null
        }
      }
      for (const note of notes) {
        for (const child of tags(note)) {
          if (!has(child,'mord') || child.children.some(c=>c.type!=='text')) continue
          const raw=html.slice(child.startIndex,child.endIndex+1)
          const words=raw.replace(/([A-Za-z,.;:)])(\u00a0|&nbsp;|&#160;)(?=[A-Za-z(])/g,'$1$2<wbr>')
          if (words!==raw)edit(child.startIndex,child.endIndex+1,words)
        }
      }
      continue
    }
    // Adjacent TeX groups beginning with an explicit relation are complete
    // clauses. Split *between* those groups, preserving their struts, signs,
    // spacing and every child. Ignore all nested groups.
    if (n<24 || units.length<2) continue
    let length=0, previous='', depth=0
    for (const unit of units) {
      const text = glyphs(unit)
      if (!text) continue
      const first = has(unit,'mord') && tags(unit)[0]
      if (!depth && length>=4 && first && (has(first,'mrel') && /^[=≤≥≡≈]$/.test(glyphs(first)) ||
          has(first,'mord') && /^[+−]$/.test(glyphs(first))) && !/[=+−(]$/.test(previous)) {
        edit(unit.startIndex,unit.startIndex,'</span>'+html.slice(base.startIndex,strut.endIndex+1))
        length=0
      }
      previous=text
      length+=text.length
      for(const c of text) {
        if ('([{'.includes(c))depth++
        if (')]}'.includes(c))depth--
      }
    }
  }
  if (!changes.length) return html
  let out='',last=0
  for (const [i,j,s] of changes.sort((a,b)=>a[0]-b[0])) {
    if (i<last) return html
    out+=html.slice(last,i)+s
    last=j
  }
  return out+html.slice(last)
}

// Use in place of the alignedMath import in the two display renderers.
// Input is the original mathReader result, before stripping its temporary p.
export function alignedMath(tex,html,macros={}) {
  let result=nativeAligned(tex,html,macros)
  if (result===html && html.includes('class="mtable"')) {
    result=spacedRows(tex,html,macros)
    if(result===html)result=simpleArray(tex,html,macros)
  }
  return branchFlow(tex,opportunities(result))
}
