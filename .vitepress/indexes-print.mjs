import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// aliases.mjs owns the source records and compatibility URLs. Add a language
// choice to its generated indexes without rewriting record bodies or JSON.
const names = {
  全书目录: 'Contents', 版本说明与校对记录: 'Edition and proofreading notes',
  原书校注: 'Notes on the source text', 版本参校: 'Edition comparisons',
  待核空缺: 'Unresolved gaps', 有据校补与确认留空: 'Restored text and confirmed blanks',
  保留英文原文: 'Passages retained in English', 版本对应: 'Edition concordance',
  缺文和校补范围: 'Missing text and editorial restorations',
  其他底本问题和页码: 'Other source issues and page numbers',
  上一页: 'Previous', 下一页: 'Next', 全部分类: 'All categories',
  按页查阅: 'Go to page', 对照全文: 'Full text'
}

function summary(text) {
  let m
  if ((m = text.match(/^英文版为底本，中文第 (\d+) 版用于参校。/)))
    return 'The English edition is the base text. We consulted edition ' + m[1] +
      ' of the Chinese translation. Page numbers start at 1 in each document. The concordance matches topics across editions. Chapters, exercise numbers and pages may differ.'
  if ((m = text.match(/^共 (\d+) 节，收录 (\d+) 个编号索引条目。/)))
    return 'This edition contains ' + m[1] + ' sections and ' + m[2] +
      ' numbered index entries. Passages retained in English are listed separately. Shared formulas, figures, tables, code and references appear in the text. Some translations and derivations remain unchecked.'
  if ((m = text.match(/^原稿止于第 (\d+) 页的 IPsec 实验。共 (\d+) 处空缺，其中 (\d+) 处.*?，(\d+) 处确认留空，(\d+) 处仍/)))
    return 'The source ends with the IPsec lab on page ' + m[1] + '. Of ' + m[2] + ' gaps, ' + m[3] +
      ' were filled using other passages in the same volume or the Chinese edition, ' + m[4] +
      ' were confirmed blank, and ' + m[5] + ' remain marked […]. Restored wording may differ from the English print edition.'
  if (text.startsWith('下列内容在目录中列出'))
    return 'The source lists these items in its contents but provides no separate text for them. Numbers in parentheses refer to the contents pages.'
  if ((m = text.match(/^中英对照全文 · (\d+) 节$/))) return 'Full text in Chinese and English · ' + m[1] + ' sections'
}

export function localizeIndexes(dist, catalog, {head, controls, pair, escape, titleEn, bookEn, labels}) {
  const proof = join(dist,'proof')
  if (!existsSync(proof)) return
  const pages = new Map(catalog.pages.map(p => [p.id,p]))
  const groups = new Map(catalog.pages.map(p => [escape(p.group),[p.group,labels[p.group] || p.eg]]))
  function label(tag, attrs, text) {
    if (text === escape(catalog.title)) return pair(catalog.title,bookEn)
    if (text === '对照全文') return pair(text,names[text])
    const id = attrs.match(/\/read\/([\w-]+)\.html/)?.[1]
    if (id && pages.has(id)) {
      const page = pages.get(id)
      return pair(page.title,titleEn(page))
    }
    if (tag === 'h2' && groups.has(text)) return pair(...groups.get(text))
    const count = text.match(/^(.+)（(\d+)）$/)
    if (count && names[count[1]]) return pair(text,names[count[1]] + ' (' + count[2] + ')')
    const page = text.match(/^第 (\d+) \/ (\d+) 页$/)
    if (page) return pair(text,'Page ' + page[1] + ' of ' + page[2])
    if (names[text]) return pair(text,names[text])
    return text
  }
  const toc = join(dist,'书库','静态','index.html')
  const files = readdirSync(proof).filter(f => f.endsWith('.html')).map(f => join(proof,f))
  if (existsSync(toc)) files.push(toc)
  for (const file of files) {
    let html = readFileSync(file,'utf8')
    const title = file === toc ? catalog.title : html.match(/<h1>([^<]+)<\/h1>/)?.[1]
    if (file !== toc && !names[title]) throw Error('Missing index title for ' + file)
    const zh = file === toc ? title : title + ' · ' + catalog.title
    const en = file === toc ? bookEn : names[title] + ' · ' + bookEn
    html = html.replace(/<(a|h1|h2|summary|span)\b([^>]*)>([^<]+)<\/\1>/g, (_,tag,attrs,text) =>
      '<' + tag + attrs + '>' + label(tag,attrs,text) + '</' + tag + '>')
    if (file === toc || file === join(proof,'index.html')) {
      html = html.replace(/<p([^>]*)>([^<]+)<\/p>/g, (all,attrs,text) => {
        if (text === escape(catalog.subtitle)) return '<p class="paper-zh" lang="en">' + text + '</p>'
        const en = text === escape(catalog.title) ? bookEn : summary(text)
        return en ? '<p' + attrs + '>' + pair(text,en) + '</p>' : all
      })
    }
    html = html.replace('</a><a ', '</a>' + controls + '<a ')
      .replace(/<title>[^<]+<\/title>/, () => head(zh,en))
    writeFileSync(file,html)
  }
}
