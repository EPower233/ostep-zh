// Optional fallback for otherwise unhandled reader tables. The original table
// is the authority. Only independent lookup fields may be shown in ranges.
type Choice = { axis: number; stride: number; logic?: boolean }
function columnChoice(table: HTMLTableElement): Choice | undefined {
  const rows = [...table.rows]
  if (rows.length < 2 || rows.length > 18 || table.tHead?.rows.length !== 1 ||
      table.tBodies.length !== 1 || table.tFoot ||
      table.querySelector('caption, colgroup, [rowspan], [colspan], [headers], [id], [hidden], [role="grid"], [tabindex], button, input, select, tr[style], th[style*="width"], td[style*="width"]')) return
  const labels = [...rows[0].cells].map(cell => cell.textContent?.replace(/[\u200b\s]+/g,' ').trim() || '')
  const n = labels.length
  if (n < 3 || n > 32 || rows.some(row => row.cells.length !== n)) return
  // Keep each repeated heading and its values together, including the
  // position, tag and validity of each way in a set-associative cache.
  const repeat=(start:number, step:number) => n-start>=2*step && (n-start)%step===0 &&
    labels.slice(start).every((v,i)=>v===labels[start + i%step])
  if (repeat(0,2) && /^(Expression|表达式|Geometry characteristic|构造特性|ASCII value|ASCII 值|Hexadecimal|十六进制)$/i.test(labels[0])) return {axis:0,stride:2}
  if (repeat(0,3) && /^(Element|Number|编号)$/i.test(labels[0])) return {axis:0,stride:3}
  if (repeat(1,3) && /^(Set|组)$/.test(labels[0]) && /^(Tag|标记位)$/.test(labels[1])) return {axis:1,stride:3}
  if (repeat(1,2) && /^(Term|项)$/.test(labels[1])) return {axis:1,stride:2}
  if (labels.join('|')==='Integer operation|Code|fn|Branch|Code|fn|Move|Code|fn') return {axis:0,stride:3}
  // Truth tables: require the full binary Cartesian product. Repeat every
  // input variable before each group of results. No grouping of diagrams.
  for(const names of ['pqr','pq','p','xyz','xy','ABC','AB']){
    if (labels.slice(0,names.length).join('')!==names || rows.length!==1+2**names.length) continue
    const vectors=rows.slice(1).map(row=>[...row.cells].slice(0,names.length).map(c=>c.textContent?.trim()).join(''))
    if (vectors.every(v=>v.length===names.length && /^(?:[01]+|[TF]+)$/.test(v)) &&
      new Set(vectors).size===vectors.length && rows.slice(1).every(row=>[...row.cells].every(c=>/^[TF01]$/.test(c.textContent?.trim()||''))))
      return {axis:names.length,stride:1,logic:true}
  }
  const key = labels[0], head = labels.slice(1)
  if (/^(?:Weight|权)$/.test(key) && n===7 && /^(?:12,345|12 345)/.test(labels[1]))return {axis:1,stride:2}
  if ((key==='Value' && labels[1]==='Format' || key==='数' && labels[1]==='表示') && n===6) return {axis:2,stride:1}
  if (/^(?:v\[i\]|a\[i\]\[j\])$/.test(key) && head.every(v=>/^[ij]\s*=\s*\d+$/.test(v)))return {axis:1,stride:1}
  if (/^(?:指令|Instruction)$/.test(key) && head[0]==='ALUSrc' && head.at(-1)==='ALUOp0')return {axis:1,stride:2}
  if (/^(?:Decimal|十进制)$/.test(key) && head.every(v=>/^\d+$/.test(v)))return {axis:1,stride:1}
  if (/^(?:n|n\\k)$/.test(key) && head.every(v=>/^(?:k=)?\d+$/.test(v)))return {axis:1,stride:1}
  if (/^(?:i|j|n)$/.test(key) && head.at(-1)==='⋯' && head.slice(0,-1).every(v=>/^\d+$/.test(v)))return {axis:1,stride:1}
  if (n===4 && key==='Stage' && labels[1]!=='Computation')return {axis:1,stride:1}
  if (n===4 && /^(?:Stage|阶段)$/.test(key) && /^(?:Computation|计算)$/.test(labels[1]))return {axis:2,stride:1}
  if (head.some(h => !h) || new Set(head).size !== head.length) return
  const axis = rows.slice(1).map(row => row.cells[0].textContent?.trim() || '')
  if (axis.some(h => !h || h.length>55) || new Set(axis).size !== axis.length) return
  if (rows.some(row => row.cells[0].querySelector('a'))) return
  // A series needs an explicit index and nonempty, distinct row keys.
  // Matrices, bit fields, visual traces and assignment grids remain intact.
  const series = /^(?:[niNsjm]|length i|长度 i|顶点|vertex|matrix|矩阵|位置|position|线段|Segment|十六进制数字|Hex digit)$/i.test(key) &&
    (head.every(h => /^\d+$/.test(h)) || head.every(h => /^[a-zA-Z]\d*$/.test(h)))
  const fields = /^(?:参数|特征|技术|类型|度量标准|微处理器|基准测试程序|名称|操作|运算|架构|指令名称|缓存类型|高速缓存类型|格式|字段|描述|设备|配置|线程不安全函数|飞机|语言|处理器|Addressing mode|Airplane|Application|Architecture|Array|Benchmark|Cache type|Class|Condition|Description|Feature|Field|Function|Geometry characteristic|Instruction name|Language|Layer|Metric|Microprocessor|Mode|Name|Operation|Option|Processor|Register specifier|Technology|Thread-unsafe function|Type|Year introduced)$/i.test(key)
  const processors = !key && head.every(h => /^(ARM|MIPS|Power|RV|RISC-|SPARC|microMIPS|Thumb-|Intel |AMD )/i.test(h))
  const times = !key && head.every(h => /^1 (second|minute|hour|day|month|year|century|秒|分钟|小时|天|个月|年|个世纪)$/.test(h))
  const listings = /^(?:Instruction|指令)$/.test(key) && /^(?:Source(?: 1)?|源 1|Effect|Operands?|Synonym)$/.test(labels[1])
  const conversion = /^(?:C expression|C 数据类型|Fractional value|Bits|Expression|表达式|Symbol|符号|Variable instance|Alignment|Device|Segment|Transaction Number|Entry-ID|Logical operations|RISC-V Instruction|Instruction category|Instruction Name\/Function|Page Size \(KiB\)|gcc optimization|After n years|IEEE 802\.11 (?:标准|standard)|SNMPv3 PDU (?:类型|Type)|Negation|Algorithm|node|工艺|模式|操作数大小（位）)$/.test(key)
  const indices=key==='k' && /^(?:>>|Bias|偏量)/.test(labels[1])
  const ordinary = series || fields || processors || times || listings || conversion || indices
  if (!ordinary) return
  if (rows.some(row => [...row.cells].some(c => /(?:↗|↘|⟶|⟵|⟷|━━|_____)/.test(c.textContent || '')))) return
  return {axis:1,stride:1}
}

// Minimize the number of continuations first, then balance the usable space.
// The entries are actual measured column widths, with complete atom groups.
function balance(widths: number[], room: number, { axis, stride }:Choice) {
  if ((widths.length-axis)%stride !== 0 || widths.length<=axis+stride) return
  const available = room - widths.slice(0,axis).reduce((a,b)=>a+b,0) - 2
  const best = new Map<number,{cost:number; ends:number[]}>()
  best.set(widths.length,{cost:0,ends:[]})
  for (let i = widths.length - stride; i >= axis; i -= stride) {
    let left = available
    for (let j = i + stride; j <= widths.length; j += stride) {
      for (let k = j - stride; k < j; ++k) left -= widths[k]
      if (left < 0) break
      const tail = best.get(j)
      if (!tail || tail.ends.length >= 3) continue
      const cost = tail.cost + left * left
      const prev = best.get(i)
      if (!prev || tail.ends.length + 1 < prev.ends.length || (tail.ends.length + 1 === prev.ends.length && cost < prev.cost))
        best.set(i,{cost,ends:[j,...tail.ends]})
    }
  }
  return best.get(axis)?.ends
}

export function readableTable(frame:HTMLElement,table:HTMLTableElement) {
  if (table.parentElement !== frame || frame.querySelectorAll(':scope > table').length!==1 || !frame.closest('.book-row') ||
      frame.closest('.source-tableau-group, .clrs-trace, .book-table-dialog') ||
      frame.matches('.book-table--board,.book-table--paired,.book-table--matrix') ||
      table.matches('[style],[class],[id]') ||
      table.querySelector('table,svg,img,picture,canvas,pre,video,[contenteditable],.book-table')) return
  let stamp = ''
  let applied = ''
  let natural = 0
  let room = 0
  let restore: (() => void) | undefined
  function needed(overflow:boolean) {
    room = frame.clientWidth
    if (!room || (!overflow && !restore)) return false
    const style = getComputedStyle(frame)
    const size = parseFloat(style.fontSize)
    stamp = [room,size,style.fontFamily,innerWidth <= 480,innerWidth <= 767].join('/')
    if (!restore) {
      if (!overflow) return false
      natural = frame.scrollWidth / size
      return true
    }
    return room < natural * size - 1
  }
  function reset() {
    if (!restore && !applied) return
    restore?.()
    restore = undefined
    delete frame.dataset.tableFit
    delete frame.dataset.logicInputs
    delete frame.dataset.panelStride
    delete frame.dataset.numericGroups
    frame.classList.remove('is-folded')
    applied = ''
  }
  function fold(on:boolean) {
    if (!on) {reset();return}
    if (applied === stamp) return
    reset()
    applied = stamp
    if (!room || room>620 || frame.scrollWidth<=room+1) return
    // First spend lateral gutters, without changing the font or breaking digits.
    const oldHeight=table.offsetHeight
    frame.dataset.tableFit='space'
    if (frame.scrollWidth<=room+1 && table.offsetHeight <= oldHeight*1.75) {
      frame.classList.add('is-folded')
      restore=()=>{}
      return
    }
    // Only split regular rectangular tables with a recognized column schema.
    // Use the original text nodes for every value. Row labels are the only copies.
    const choice=columnChoice(table)
    const rows=[...table.rows]
    const safe=choice && !rows.some(row=>[...row.cells].slice(0,choice.axis).some(c=>c.querySelector('a, [data-mark]')))
    const ends=safe && balance([...rows[0].cells].map(cell=>cell.getBoundingClientRect().width),room,choice)
    if (!choice || !ends || ends.length<2 || (rows.length>12 && ends.length>2 && choice.axis!==0)) {
      delete frame.dataset.tableFit
      return
    }
    const cells=rows.map(r=>[...r.cells])
    const contents=rows.map(r=>[...r.childNodes])
    const parts:HTMLTableElement[]=[]
    frame.dataset.tableFit='groups'
    if (choice.logic) frame.dataset.logicInputs=String(choice.axis)
    else if (choice.axis===0 && choice.stride>1) frame.dataset.panelStride=String(choice.stride)
    else if (choice.axis===1 && cells.slice(1).every(row=>row.slice(1).every(cell=>
      /^[\s0-9.,:+…/%−±-]*$/.test(cell.textContent||'')))) frame.dataset.numericGroups=''
    frame.classList.add('is-folded')
    for(let p=1;p<ends.length;p++){
      const part=document.createElement('table')
      const english = !!frame.closest('[lang="en"]')
      const range = (ends[p-1]+1) + '–' + ends[p]
      part.setAttribute('aria-label',english
        ? 'Continued, columns '+range+' (group '+(p+1)+' of '+ends.length+')'
        : '续表，第 '+range+' 列（第 '+(p+1)+' 组，共 '+ends.length+' 组）')
      const head=part.createTHead(),body=part.createTBody()
      rows.forEach((row,i)=>{
        const next=row.cloneNode(false) as HTMLTableRowElement
        for(const label of cells[i].slice(0,choice.axis))next.append(label.cloneNode(true))
        next.append(...cells[i].slice(ends[p-1],ends[p]))
        const target = i ? body : head
        target.append(next)
      })
      parts.push(part)
      frame.append(part)
    }
    // Restore even the whitespace between cells so the original table and
    // selection order survive dialog open/close, resizing and unmount.
    restore=()=>{
      rows.forEach((row,i)=>row.replaceChildren(...contents[i]))
      for(const part of parts)part.remove()
    }
    if(frame.scrollWidth>room+1) {
      reset()
      // Skip repeating the same failed trial on the next resize notification.
      applied = stamp
    }
  }
  return {needed,fold}
}
