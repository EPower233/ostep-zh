import { parallelParts } from './parallel-parts.mjs'
import { sharedPlates } from './shared-plates.mjs'
import { Parser } from 'htmlparser2'
import { join, posix, resolve, dirname } from 'node:path'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { questionsFor } from './md-questions.mjs'
import { pairedListing } from './code-listings.mjs'
import { pairedFigure, alignFigurePairs } from './paired-figure.mjs'
import { match } from './match.mjs'
import { loadBlocks } from './block-data.mjs'

const read = file => readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file))
const attr = s => String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const decode = s => { try { return decodeURIComponent(s) } catch { return s } }
const endpoint = name => name.endsWith('/') ? name + 'index.md' : name.replace(/\.(?:html|md)$/i, '') + '.md'

// Retain complete source ranges so code, formulae and artwork can't be split.
export function units(html) {
  const parts = []
  let depth = 0, unit, skip = 0
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (!depth) {
        unit = { tag, at: parser.startIndex, text:'', ids:[] }
        parts.push(unit)
      }
      ++depth
      if (attrs.id) unit.ids.push(attrs.id)
      if (!skip && /(?:^|\s)(?:header-anchor|line-numbers-wrapper|footnote-backref)(?:\s|$)/.test(attrs.class || '')) skip = depth
    },
    ontext(t) {
      if (depth && !skip) unit.text += t
      else if (!depth && t.trim()) {
        unit = { tag:'text', at: parser.startIndex, text:t, ids:[] }
        parts.push(unit)
      }
    },
    onclosetag() {
      if (skip === depth) skip = 0
      depth--
    }
  },{decodeEntities:true,recognizeSelfClosing:true})
  parser.end(html)
  if (depth) throw Error('Unbalanced chapter')
  if (!parts.length) return html.trim() ? [{tag:'text',text:'',ids:[],html}] : []
  parts[0].at = 0
  const result = []
  let prefix = '', ids = []
  for (let i=0; i<parts.length; ++i) {
    const part = parts[i], raw = html.slice(part.at,parts[i+1]?.at ?? html.length)
    if (i+1 < parts.length && !part.text.trim() && (part.tag==='a' || /^\s*<(?:p|div)\b[^>]*class="(?:book-anchor|anchor-block)"/.test(raw))) {
      prefix += raw
      ids.push(...part.ids)
      continue
    }
    result.push({tag:part.tag, text:part.text.trim(), html:prefix + raw, ids:ids.concat(part.ids)})
    prefix = ''; ids = []
  }
  if (result.map(x=>x.html).join('') !== html) throw Error('Chapter segmentation changed content')
  return result
}
function row(id,kind,z,e,both='',before='',after='',language='zh-CN', options) {
  if (kind==='code' && z && e && !both) {
    both = pairedListing(z,e,options.pageLang)
    if (both) z=e=''
  }
  let mixed, sharedOnly
  if(z && e && !both && (z.includes('<pre') && e.includes('<pre') || z.includes('<img') && e.includes('<img'))) {
    const plate=(l,r)=>pairedFigure(l,r,options) || sharedPlates(l,r,options)
    const parts=parallelParts(z,e,options.pageLang,plate)
    both=parts?.both || (!parts && z.includes('<img') ? sharedPlates(z,e,options) : '')
    if (both) z=e=''
    mixed=parts?.inner
    sharedOnly=parts?.sharedOnly
  }
  const twin = !!(z && e)
  // Both languages participate in the page's single reading order.
  const column = (lang,raw) => raw ? `<div lang="${lang}">${raw}</div>` : ''
  const body = mixed || column(language,z) + column('en',e) + (both ? `<div class="book-both">${both}</div>` : '')
  return `<div class="book-row${sharedOnly?' book-interleaved':mixed?' book-twin book-interleaved':twin?' book-twin':''}" id="${attr(id)}" data-kind="${attr(kind)}">${before}${body}${after}</div>\n`
}
function assets(html, base) {
  return html.replace(/(<img\b[^>]*?\bsrc=["'])([^"']+)(["'])/gi, (_,start,src,end) => {
    if (src.startsWith(base)) src=src.slice(base.length-1)
    return start + src.replace(/^(\.\.?\/)+(?:public\/)?(?=figures\/)/,'/') + end
  })
}
export function prepare(root, base, render, typeset, out) {
  const vp=join(root,'.vitepress')
  const book=json(join(vp,'book-catalog.json'))
  const anchors=json(join(vp,'parallels.json'))
  const allQuestions=json(join(vp,'question-index.json'))
  const pages=new Map(book.pages.map(p=>[p.path,p]))
  const formatBlocks=loadBlocks(book,vp,base)
  const cache=new Map()
  function links(html, path, secondary) {
    const here = posix.dirname(path)
    const key = secondary ? 'pair-' : ''
    const link = target => {
      if (!target || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(target)) return target
      if (target.startsWith('#')) return target==='#' ? target : '#'+key+target.slice(1)
      const [,raw,rest] = target.match(/^([^?#]*)(.*)$/)
      const sub = raw.startsWith(base) ? raw.slice(base.length-1) : raw
      let rel = decode(posix.resolve('/',here,sub)).slice(1)
      if (rel && (sub.endsWith('/') || !pages.has(endpoint(rel)) && pages.has(rel+'/index.md'))) rel+='/'
      if (!pages.has(endpoint(rel))) {
        if (!rel || /^index\.(?:html|md)$/.test(rel)) return base + rest
        return target
      }
      const page = endpoint(rel)
      const slug=page.replace(/(^|\/)index\.md$/,'$1').replace(/\.md$/,'.html')
      return base + slug.split('/').map(x=>encodeURIComponent(x).replaceAll('%2B','+')).join('/') + rest
    }
    return html.replace(/<([a-zA-Z][\w:-]*)\b[^>]*>/g, (tag,name)=>{
      if (secondary && /\s(?:id|for|aria-labelledby|aria-describedby)=/.test(tag)) {
        tag=tag.replace(/(\s(?:id|for|aria-labelledby|aria-describedby)=["'])([^"']+)/g,(_,a,b)=>a+b.replace(/\S+/g,t=>key+t))
      }
      if (secondary && tag.includes('url(#')) tag=tag.replace(/url\(#([^)]+)\)/g,'url(#'+key+'$1)')
      if (name==='a') tag = tag.replace(/(\shref=)(["'])(.*?)\2/g,(_,p,quote,t)=>p+quote+link(t)+quote)
      return tag
    })
  }

  function rendered(page,raw,env) {
    if (out && cache.has(page.path)) {
      const saved=cache.get(page.path)
      cache.delete(page.path)
      return saved
    }
    if (raw===undefined) {
      const path=resolve(root,page.path)
      raw=render(read(path),{path,relativePath:page.path,realPath:path,cleanUrls:env.cleanUrls,includes:[],localeIndex:env.localeIndex})
    }
    const html=typeset(assets(raw,base))
    const result=units(html)
    if (out && page.pair && cache.size<48) cache.set(page.path,result)
    return result
  }
  return (rel,raw,env)=>{
    const page=pages.get(rel)
    if (!page) throw Error('Missing chapter metadata: '+rel)
    env.title = page.title
    const options={root,path:rel,slug:book.slug,base,pageLang:page.lang}
    if (page.lang==='bi') {
      const {rows:blocks,quiz}=formatBlocks(page)
      const source=blocks.map(({id,kind,z,e,both,before,after})=>row(id,kind,z,e,both,before,after,'zh-CN',options)).join('')
      return {source,page,quiz,isDual:blocks.some(b=>b.z && b.e)}
    }
    const other=pages.get(page.pair)
    const main=rendered(page,raw,env), alt=other ? rendered(other,undefined,env) : []
    const enFirst=page.lang==='en'
    const zh=(enFirst ? alt : main).slice(), en=enFirst ? main : alt
    const path=enFirst ? page.pair : rel, enPath=enFirst ? rel : page.pair
    const pairs = other ? alignFigurePairs(match(zh,en,{slug:book.slug,path,enPath,...anchors[path]}),zh,en,{root,slug:book.slug,path})
      : main.map(()=>({z:+!enFirst,e:+enFirst}))
    let zi=0,ei=0
    const audit=[]
    const rows=pairs.map(({z,e,shared},idx)=>{
      if (!Number.isInteger(z)||!Number.isInteger(e)||z<0||e<0||!z&&!e) throw Error('Invalid alignment: '+rel)
      const a=zh.slice(zi,zi+z),b=en.slice(ei,ei+e)
      zi+=z;ei+=e
      const h=a[0]?.tag || b[0]?.tag
      if (h==='h1' && a[1]?.tag==='p' && b[0]?.tag==='h1' && a[1].text && b[0].text.includes(a[1].text)) a[1]={...a[1],html:a[1].html.replace('<p>', '<p class="chapter-subtitle">')}
      const zhHtml=a.map(x=>x.html).join(''), enHtml=b.map(x=>x.html).join('')
      const same=shared===true
      const left=same?'':links(zhHtml,path||rel,enFirst)
      const right=same?'':links(enHtml,enPath||rel,!enFirst)
      const sharedHTML=same?zhHtml:pairedListing(left,right,page.lang) || pairedFigure(left,right,{root,path:rel,slug:book.slug})
      audit.push([z,e,sharedHTML?1:0])
      return {id:'b'+idx,kind:h,z:sharedHTML?'':left,e:sharedHTML?'':right,both:sharedHTML}
    })
    const quiz = questionsFor(page,rows,allQuestions,base)
    const present = ({id,kind,z,e,both,before,after}) =>
      row(id,kind,z,e,both,before,after,page.lang==='und'?'und':'zh-CN',options)
    // A multi-block passage used to have one address. Preserve that address
    // and the numbering of all following paragraphs after aligning its parts.
    const passage = {
      'threads-bugs': [122,51,2], 'threads-events': [80,50,2],
      'threads-sema': [123,39,6], 'threads-locks': [154,76,4],
      'file-intro': [207,17,2], 'vm-segmentation': [89,10,6],
      'vm-complete': [128,20,6]
    }[rel.split('/').at(-2)]
    if (passage) {
      const [length,start,count]=passage
      if(rows.length!==length)throw Error('Review legacy paragraph positions in '+rel)
      const units=rows.slice(start,start+count)
      const parts=units.map(unit=>{
        const text=present(unit)
        if(!text.startsWith('<div class="book-row')||!text.endsWith('</div>\n'))throw Error(rel)
        return text.slice(text.indexOf('>')+1,-7)
      })
      const group='<div class="book-twin book-interleaved">'+parts.join('')+'</div>'
      rows.splice(start,count,{id:'b'+start,kind:units[0].kind,z:'',e:'',both:group})
      rows.forEach((unit,i)=>{ unit.id='b'+i })
    }
    const source=rows.map(present).join('')
    if (zi!==zh.length || ei!==en.length) throw Error('Lost blocks in '+rel)
    if (out) {
      const file=join(out,'alignment',rel+'.json')
      mkdirSync(dirname(file),{recursive:true})
      writeFileSync(file,JSON.stringify({rel,zh:zi,en:ei,audit}))
    }
    return { source,page,quiz,isDual:!!other }
  }
}
