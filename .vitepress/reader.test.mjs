import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {partsOf} from './reading-build.mjs'
import {units} from './manuscript.mjs'
import {match} from './match.mjs'

test('every route has a unique, local manuscript and reciprocal companion, if any',()=>{
  const {pages}=JSON.parse(readFileSync('.vitepress/book-catalog.json','utf8'))
  const records=new Map(pages.map(p=>[p.path,p]))
  assert.ok(records.size>0)
  assert.equal(records.size,pages.length)
  for (const p of pages) {
    assert.ok(['zh','en','bi','und'].includes(p.lang))
    assert.ok(!p.path.startsWith('/') && !p.path.split('/').some(x=>x.startsWith('.')) && p.path.endsWith('.md'))
    assert.ok(existsSync(p.path),p.path)
    if (p.pair) {
      assert.equal(records.get(p.pair)?.pair,p.path)
      assert.notEqual(records.get(p.pair).lang,p.lang)
    }
  }
})
test('long chapters only break between rows and retain every target',()=>{
  const html=Array.from({length:60},(_,i)=>'<div class="book-row" id="b'+i+'"><p>'+('正文'.repeat(820))+'</p><table><tr><td>1</td></tr></table></div>\n').join('')
  const split=partsOf(html,true)
  assert.ok(split.slices.length>1)
  assert.equal(split.slices.map(x=>x.content).join(''),html)
  assert.equal(split.slices.flatMap(x=>x.ids).length,60)
  for(const part of split.slices) assert.equal(units(part.content).length,part.ids.length)
})
test('different paragraph counts never drop a paragraph or emit a blank pair',()=>{
  const zh=units('<h1>第一章</h1><p>一</p><p>二</p>')
  const en=units('<h1>Chapter 1</h1><p>One and two.</p>')
  const rows=match(zh,en)
  assert.ok(rows.every(row=>row.z+row.e>0))
  assert.deepEqual(rows.reduce(([z,e],row)=>[z+row.z,e+row.e],[0,0]),[3,2])
})
test('the article owns no second vertical reading surface',()=>{
  const css=readFileSync('.vitepress/theme/edition.css','utf8')
  assert.match(css,/\.book-twin[^{}]*\{[^}]*display:\s*grid/)
  assert.doesNotMatch(css,/\.book-twin[^{}]*\{[^}]*(?:max-height:\s*\d|overflow-y:\s*(?:auto|scroll))/)
  const main=readFileSync('.vitepress/theme/ReaderLayout.vue','utf8')
  assert.doesNotMatch(main,/BilingualLayout|syncScroll|<iframe\b/)
})

import { parallelParts } from './parallel-parts.mjs'
import { compareListings } from './listing-match.mjs'
import { pairedListing, listings } from './code-listings.mjs'
const cSample = body => '<div class="language-c"><pre class="shiki"><code>'+body+'</code></pre></div>'
test('keep both paragraph anchors and both descriptions around a single program',()=>{
  const z='<p>例。</p><div id="program" class="anchor-block"></div>'+cSample('int x; // 项')+'<p>解释</p>'
  const e='<p>Example.</p><div id="pair-program" class="anchor-block"></div>'+cSample('int x; // item')+'<p>Note</p>'
  const out=listings(parallelParts(z,e,'zh').inner)
  assert.equal((out.match(/<pre/g)||[]).length,1)
  assert.match(out,/data-listing-pair="comments"/)
  const pos=['例。','Example.','id="program"','id="pair-program"','<pre','解释','Note'].map(k=>out.indexOf(k))
  assert.ok(pos.every((v,i)=>v>=0&&(!i||pos[i-1]<v)))
})
test('keep question markup while sharing nested listings and their translations',()=>{
  const wrap=(title,note)=>'<div class="tip custom-block github-alert"><p class="custom-block-title">'+title+'</p>'+cSample('x++; // '+note)+'</div>'
  const out=parallelParts(wrap('题','递增'),wrap('Exercise','increment'),'en').both
  assert.match(out,/book-interleaved/)
  assert.equal((out.match(/<pre/g)||[]).length,1)
  assert.match(out,/<pre lang="en"/)
  assert.match(out,/data-listing-alt/)
})
test('never conflate unequal code, quoted comments, incompatible lists or mismatched group lengths',()=>{
  const a=cSample('f("a // hello");'),b=cSample('f("b // hello");')
  assert.ok(!parallelParts(a,b,'en'))
  assert.ok(!parallelParts(a+a,a,'en'))
  const ol=(item,start='')=>'<ol'+start+'><li>'+item+'</li></ol>'
  const shared=parallelParts(ol(a),ol(a),'en').both
  assert.match(shared,/<ol><li>/)
  assert.equal((shared.match(/<pre/g)||[]).length,1)
  assert.ok(!parallelParts(ol(a),ol(b),'en'))
  assert.ok(!parallelParts(ol(a),ol(a,' start="2"'),'en'))
  assert.ok(!parallelParts(ol(a),ol(a+'</li><li>more'),'en'))
  assert.ok(!parallelParts(ol(ol(a)),ol(ol(a)),'en'))
  assert.ok(!compareListings('python','print("# 你好")','print("# hi")'))
  assert.ok(!compareListings('asm','add #1','add #2'))
  assert.ok(!compareListings('verilog','always #1','always #2'))
  assert.ok(!compareListings('algorithm','x {i, j}','x {i, k}'))
})
test('preserve distinct bilingual pairs in order and do not strip pseudo instructions',()=>{
  assert.equal(compareListings('asm','mov %rdi, %rax  # 传参','mov %rdi, %rax # argument'),'comments')
  assert.equal(compareListings('algorithm','<span class="comment">{注}</span> x','<span class="comment">{note}</span> x'),'comments')
  assert.ok(!compareListings('algorithm','<span class="comment">{注}</span> x','<span class="comment">{note}</span> y'))
  const sample=cSample('int i;')+cSample('int j;')
  assert.equal((parallelParts(sample,sample,'zh').inner.match(/class="book-both"/g)||[]).length,2)
})

test('pair prose when a plate floats to opposite sides in the two editions',()=>{
  const img='<img src="queue.svg" alt="Queue">'
  const z='<p>说明</p>'+img+'<p class="figure-caption" id="fig-1">图一</p>'
  const e=img+'<p class="figure-caption" id="pair-fig-1">Figure 1</p><p>Description</p>'
  const out=parallelParts(z,e,'en').inner
  const pos=['说明','Description','<img','id="fig-1"','id="pair-fig-1"'].map(k=>out.indexOf(k))
  assert.ok(pos.every((v,i)=>v>=0&&(!i||pos[i-1]<v)))
  assert.equal((out.match(/<img/g)||[]).length,1)
  assert.equal((parallelParts(img+img,img+img,'en').inner.match(/<img/g)||[]).length,2)
})
