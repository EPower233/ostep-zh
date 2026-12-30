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
