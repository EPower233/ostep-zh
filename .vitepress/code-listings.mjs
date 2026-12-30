import { compareListings } from './listing-match.mjs'
export { syncListingLanguage } from './listing-language.mjs'

// The source remains a real pre/code tree. A soft wrap belongs to the screen,
// never to the copied program. Draw numbers on their own source lines.
function tools(name='', pair='') {
  return '<div class="listing-tools" role="group" aria-label="代码工具">'+
    '<span class="listing-language">'+name+'</span>'+
    (pair==='comments'||pair==='edition'?'<button type="button" data-book-code="'+pair+'">'+(pair==='comments'?'切换注释':'切换版本')+'</button>':'')+
    '<button type="button" data-book-code="wrap" aria-pressed="true" title="自动换行">换行</button>'+
    '<button type="button" data-book-code="copy" title="复制代码">复制</button></div>'
}
function numbered(pre, numbers) {
  const lineNumbers=Array.from((numbers||'').matchAll(/<span class="line-number">([0-9]+)<\/span>/g),m=>m[1])
  let n=0
  const lines=pre.replace(/<span class="line(?: [^"]*)?"(?=[\s>])/g,match=>{
    const label=lineNumbers[n++]
    return label?match+' data-no="'+label+'"':match
  })
  // Mark only highlighted trailing // comments and their deeply indented
  // continuation lines. Keep every character, even the alignment padding.
  const aligned=lines.replace(/<span (style="--shiki-light:#6A737D;--shiki-dark:#6A737D")>([ \t]+)(\/\/[^<\n]+)<\/span>(?=<\/span>(?:\n|<\/code>))/g,
    (match,style,pad,note,at)=>{
      const before=lines.slice(lines.lastIndexOf('\n',at)+1,at)
      if(!before.endsWith('</span>') && pad.length<10) return match
      return '<span class="line-note" '+style+'><span class="alignment-space">'+pad+'</span>'+note+'</span>'
    })
  return {lines:aligned, numbered:!!lineNumbers.length}
}
function listing(source, lang, pre, numbers) {
  const {lines, numbered:withNumbers}=numbered(pre,numbers)
  // A preformatted diagram or tabular dump has meaningful column positions.
  const fixed=/^(?:txt|text|plain|plaintext|console|ansi)$/i.test(lang) &&
    /(?:[┌─┬│└╭═╔╚]|[|+][-+=|]{3,}|\S[ \t]{4,}\S.{0,80}[ \t]{4,}\S)/.test(pre.replace(/<[^>]+>/g,''))
  const label=lang==='cpp'?'C++':lang==='riscv'?'RISC-V':lang.toUpperCase()
  return '<div class="book-listing highlighted-code'+(withNumbers?' with-numbers':'')+(fixed?' fixed-code':'')+'">'+tools(label)
    .replace('aria-pressed="true"',fixed?'aria-pressed="false"':'aria-pressed="true"')+lines+'</div>'
}
const highlighted=/<div class="language-([a-z\d_+#.-]+)[^"]*">\s*(?:<button\b[^>]*>[\s\S]*?<\/button>)?\s*(?:<span class="lang">[^<]*<\/span>)?\s*(<pre\b[^>]*>[\s\S]*?<\/pre>)\s*(<div class="line-numbers-wrapper"[^>]*>[\s\S]*?<\/div>)?\s*<\/div>/gi

function sample(raw) {
  const html=raw.trim()
  if (/\s(?:id|href|src|name|for|aria-labelledby|aria-describedby)=/i.test(html)) return
  const match=html.matchAll(highlighted).next().value
  const algorithm=html.startsWith('<pre class="book-code"')
  if (!algorithm && match?.[0]!==html) return
  const lang=algorithm?'algorithm':match[1]
  const {lines,numbered:hasNumbers}=numbered(algorithm?html:match[2],match?.[3])
  const body=lines.match(/^(<pre\b[^>]*><code>)([\s\S]*)<\/code><\/pre>$/)
  if (!body || /<\/?(?:pre|code)\b/.test(body[2])) return
  return {lang, open:body[1], content:body[2], hasNumbers}
}

// Match only an entire aligned row. Never detach a listing from an anchor,
// adjacent caption, nested list, or a genuinely different example.
export function pairedListing(left, right, pageLang) {
  if (!left?.includes('<pre') || !right?.includes('<pre')) return ''
  const z=sample(left), e=sample(right)
  if (!z || !e || z.lang!==e.lang || z.open!==e.open || z.hasNumbers!==e.hasNumbers) return ''
  const pair=compareListings(z.lang,z.content,e.content)
  if (!pair) return ''
  if (pair==='same') return left
  const algorithm=z.lang==='algorithm', en=pageLang==='en'
  const label=algorithm?'':z.lang==='cpp'?'C++':z.lang==='riscv'?'RISC-V':z.lang.toUpperCase()
  const classes=(algorithm?'algorithm-code':'highlighted-code')+(z.hasNumbers?' with-numbers':'')
  const alt='<template data-listing-alt>'+(en?z:e).content+'</template>'
  const pre=z.open.replace('<pre ','<pre lang="'+(en?'en':'zh-CN')+'" ')+(en?e:z).content+'</code></pre>'
  // Preserve z, e order for the per-language source audit even on English URLs.
  return '<div class="book-listing '+classes+'" data-listing-pair="'+pair+'">'+tools(label,pair)+(en?alt+pre:pre+alt)+'</div>'
}

export function listings(html) {
  if (!html.includes('<pre')) return html
  const value=html.replace(highlighted,listing)
  return value.replace(/<pre class="book-code"[^>]*>[\s\S]*?<\/pre>/g,pre=>'<div class="book-listing algorithm-code">'+tools()+pre+'</div>')
}
