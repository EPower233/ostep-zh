import { build } from 'vitepress'
import { existsSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { buildSearch } from './search/build.mjs'
import { paperTables } from './paper-tables.mjs'
import { printEdition } from './book-print.mjs'

const root = process.cwd()
const workers = process.env.BOOK_BUILD_WORKERS
  ? Number(process.env.BOOK_BUILD_WORKERS)
  : process.platform === 'win32'
    ? 1
    : 2
if (!Number.isInteger(workers) || workers < 1) {
  throw new Error('BOOK_BUILD_WORKERS must be a positive integer.')
}

// The reader and its print view share the rendered Markdown and the exact
// same stylesheets. The complete document works without scripting if the
// browser cannot load a later block. It is never prefetched by the reader.
function fullPage(stage, dist, base, page, fonts, edition) {
  const shell = readFileSync(join(dist, page), 'utf8')
  const html = readFileSync(join(stage, 'full', page), 'utf8')
  const styles = shell.match(/<link\b[^>]+rel="[^"]*stylesheet"[^>]*>/g)
  if (!styles?.length) throw new Error('Missing page stylesheet in ' + page)
  const content = paperTables(html.slice(html.indexOf('<main>'), html.lastIndexOf('</body>')))
    .replaceAll(' loading="lazy"', '')
    .replace(/ tabindex="0"(?: role="button")? aria-haspopup="dialog"/g, '')
  const canonical = base + page.replace(/(^|\/)index\.html$/, '$1')
  // Fetch the two common math faces alongside the CSS for formula-heavy
  // openings. Waiting for a layout pass first can reflow a whole paragraph.
  if (shell.includes('class="katex"')) {
    const links = fonts
      .filter((name) => !name.includes('Math-Italic') || shell.includes('mathnormal'))
      .map(
        (name) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="${base}assets/${name}">`
      )
    writeFileSync(join(dist, page), shell.replace('</title>', '</title>\n    ' + links.join('\n    ')))
  }
  const { language, head, header } = edition.chapter(page, canonical, content)
  const body = `<!doctype html>
<html lang="${language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${head}
${shell.match(/<link\b[^>]*rel="icon"[^>]*>/)?.[0] || ''}
<link rel="canonical" href="${canonical}">
${styles.join('\n')}
</head>
<body class="book-print">
${header}
${content}
</body></html>`
  const target = join(dist, 'print', page)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, body)
}

// Keep the temporary directory outside VitePress's watched source tree.
// Vite empties the output folder while building. Only publish a complete set.
const stage = mkdtempSync(join(tmpdir(), 'taocp-build-'))
process.env.TAOCP_BUILD_STAGE = stage
try {
  let config
  await build(root, {
    outDir: process.argv[2],
    onAfterConfigResolve(resolved) {
      config = resolved
      config.buildConcurrency = workers
    },
  })
  const dist = resolve(config.outDir)
  // Teek's private module path can change on an upgrade. Avoid silently
  // shipping a build where hover highlights the entire chapter again.
  const assets = join(dist, 'assets')
  const reader = readdirSync(assets, { recursive: true })
    .some(file => file.endsWith('.js') && !file.includes('.md.') &&
      readFileSync(join(assets, file), 'utf8').includes('data-reader-spotlight'))
  if (!reader) throw new Error('Missing reader spotlight. Check the Teek plugin in site-shared.mts.')
  const fonts = readdirSync(assets).filter((name) =>
    /^KaTeX_(?:Main-Regular|Math-Italic)\..+\.woff2$/.test(name)
  )
  const files = readdirSync(join(stage, 'checks'), { recursive: true }).filter((f) => f.endsWith('.json'))
  const catalog=JSON.parse(readFileSync(join(root,'.vitepress/book-catalog.json'),'utf8'))
  const settings=JSON.parse(readFileSync(join(root,'.vitepress/book-settings.json'),'utf8'))
  const edition = printEdition(root, catalog, settings, config.site.base)
  const expected = catalog.pages
  if (!files.length || files.length !== expected.length)
    throw new Error(`Rendered ${files.length} of ${expected.length} book pages`)
  let count = 0,
    largest = 0
  for (const file of files) {
    const { page, parts } = JSON.parse(readFileSync(join(stage, 'checks', file), 'utf8'))
    count += parts.length - 1
    largest = Math.max(largest, parts[0][0])
    fullPage(stage, dist, config.site.base, page, fonts, edition)
  }
  if (count) cpSync(join(stage, 'parts'), join(dist, 'reading'), { recursive: true })
  console.log(`Reader: ${files.length} pages, ${count} deferred blocks, largest opening ${largest} bytes.`)
  await buildSearch(root, join(stage, 'full'), { outputDir: join(dist, 'book-search') })
  if (settings.downloads) for (const page of catalog.pages) {
    if (page.lang==='bi' || !Array.isArray(settings.markdownDownloads) || !settings.markdownDownloads.includes(page.path)) continue
    const file = join(dist,'manuscript',page.path)
    mkdirSync(dirname(file),{recursive:true})
    cpSync(join(root,page.path),file)
  }
  if (catalog.pages.some(p=>p.path==='en/TOC.md') && !existsSync(join(dist,'en/index.html'))) {
    writeFileSync(join(dist,'en/index.html'),'<!doctype html><html lang="en"><meta charset="utf-8"><title>Contents</title><meta http-equiv="refresh" content="0;url=TOC.html"><a href="TOC.html">Table of contents</a></html>')
  }
  if (existsSync(join(root,'.vitepress/aliases.mjs'))) {
    const {aliases}=await import('./aliases.mjs')
    aliases(root,dist,config.site.base)
    edition.indexes(dist)
  }
  if (process.env.EDITION_LOG) {
    const dest = process.env.EDITION_LOG
    mkdirSync(dest,{recursive:true})
    for (const sub of ['checks','alignment']) {
      if (existsSync(join(stage,sub))) cpSync(join(stage,sub),join(dest,sub),{recursive:true})
    }
  }
  console.log(`Peak Node RSS: ${Math.ceil(process.resourceUsage().maxRSS / 1024)} MiB.`)
} finally {
  delete process.env.TAOCP_BUILD_STAGE
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 })
}
