// The source remains a real pre/code tree. A soft wrap belongs to the screen,
// never to the copied program. Draw numbers on their own source lines.
function tools(name='') {
  return '<div class="listing-tools" role="group" aria-label="代码工具">'+
    '<span class="listing-language">'+name+'</span>'+
    '<button type="button" data-book-code="wrap" aria-pressed="true" title="自动换行">换行</button>'+
    '<button type="button" data-book-code="copy" title="复制代码">复制</button></div>'
}
function listing(source, lang, pre, numbers) {
  const lineNumbers=Array.from((numbers||'').matchAll(/<span class="line-number">([0-9]+)<\/span>/g),m=>m[1])
  let n=0
  const lines=pre.replace(/<span class="line(?: [^"]*)?"(?=[\s>])/g,match=>{
    const label=lineNumbers[n++]
    return label?match+' data-no="'+label+'"':match
  })
  // A preformatted diagram or tabular dump has meaningful column positions.
  const fixed=/^(?:txt|text|plain|plaintext|console|ansi)$/i.test(lang) &&
    /(?:[┌─┬│└╭═╔╚]|[|+][-+=|]{3,}|\S[ \t]{4,}\S.{0,80}[ \t]{4,}\S)/.test(pre.replace(/<[^>]+>/g,''))
  const label=lang==='cpp'?'C++':lang==='riscv'?'RISC-V':lang.toUpperCase()
  return '<div class="book-listing highlighted-code'+(lineNumbers.length?' with-numbers':'')+(fixed?' fixed-code':'')+'">'+tools(label)
    .replace('aria-pressed="true"',fixed?'aria-pressed="false"':'aria-pressed="true"')+lines+'</div>'
}
export function listings(html) {
  if (!html.includes('<pre')) return html
  const value=html.replace(/<div class="language-([a-z\d_+#.-]+)[^"]*">\s*(?:<button\b[^>]*>[\s\S]*?<\/button>)?\s*(?:<span class="lang">[^<]*<\/span>)?\s*(<pre\b[^>]*>[\s\S]*?<\/pre>)\s*(<div class="line-numbers-wrapper"[^>]*>[\s\S]*?<\/div>)?\s*<\/div>/gi,listing)
  return value.replace(/<pre class="book-code"[^>]*>[\s\S]*?<\/pre>/g,pre=>'<div class="book-listing algorithm-code">'+tools()+pre+'</div>')
}
