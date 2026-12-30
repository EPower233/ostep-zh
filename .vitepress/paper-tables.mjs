// The two wide data tables have fixed, known schemas. On paper repeat the
// row labels with each set of columns. Never split a 0/1 fault pair, a merged
// parameter cell, or the bounds that belong to the last five μ columns.
export function paperTables(source) {
  return source.replace(
    /<table (?:class="spectral-table"|id="sat-stuck-faults")>[\s\S]*?<\/table>/g,
    (table) => {
      const faults = table.startsWith('<table id=')
      const count = faults ? 5 : 3
      const width = faults ? 20 : 5
      const fixed = faults ? 2 : 3
      const firstRow = faults ? 2 : 1
      const groups = Array.from({ length: count }, () => [])
      const rows = [...table.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)]
      if (rows.length !== (faults ? 52 : 31)) throw Error('Unexpected reference table height')
      rows.forEach(([row], index) => {
        const cells = [...row.matchAll(/<t[hd]\b[^>]*>[\s\S]*?<\/t[hd]>/g)]
        const bounds = !faults && index === rows.length - 1
        let column = faults && index === 1 ? 2 : 0
        const prefix = []
        const columns = groups.map(() => [])
        for (const [cell] of cells) {
          const span = Number(cell.match(/\bcolspan="(\d+)"/)?.[1] || 1)
          if (column < fixed) prefix.push(bounds ? cell.replace('colspan="13"', 'colspan="3"') : cell)
          else {
            const group = Math.floor((column - fixed) / width)
            if (!columns[group] || column + span > fixed + width * (group + 1)) {
              throw Error('Unexpected reference table span')
            }
            columns[group].push(cell)
          }
          column += span
        }
        if (column !== fixed + width * count) throw Error('Unexpected reference table width')
        groups.forEach((group, i) => {
          if (bounds && i !== groups.length - 1) return
          group.push('<tr>' + prefix.join('') + columns[i].join('') + '</tr>')
        })
      })
      return groups
        .map((group, i) => {
          const id = faults && i === 0 ? ' id="sat-stuck-faults"' : ''
          const label = i === 0 ? '' : '<caption>续表 · ' + (i + 1) + ' / ' + count + '</caption>'
          return (
            '<table' +
            id +
            ' class="book-paper-grid' +
            (faults ? ' paper-pairs' : '') +
            '">' +
            label +
            '<thead>' +
            group.slice(0, firstRow).join('') +
            '</thead><tbody>' +
            group.slice(firstRow).join('') +
            '</tbody></table>'
          )
        })
        .join('\n')
    }
  )
}
