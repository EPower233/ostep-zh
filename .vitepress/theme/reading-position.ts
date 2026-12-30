// A long page changes height as sections arrive. Save an actual text block
// and its position in the viewport rather than relying on an absolute Y.
type Spot = {
  page: string
  hash: string
  y: number
  piece: number
  file?: string
  child: number
  top: number
}

// VitePress deliberately replaces history.state with { scrollPosition }
// when following a cross-page link. Keep a small matching set of spots.
const recent = new Map<string, Spot>()
const key = (page: string, y: number) => page + ':' + y
export function positions(root: HTMLElement, signal: AbortSignal, moving: () => boolean) {
  const page = root.dataset.reading!
  const pathname = location.pathname
  const here = () => !signal.aborted && root.isConnected && pathname === location.pathname
  let timer: number | undefined

  function save() {
    if (!here() || moving()) return
    const y = Math.round(scrollY)
    const area = root.getBoundingClientRect()
    const line = Math.min(innerHeight * 0.46, 168)
    const el = document.elementFromPoint(area.x + area.width / 2, line)
    const piece = el?.closest<HTMLElement>('.book-part:not(.book-pending)')
    if (!piece || !root.contains(piece)) return
    const nodes = Array.from(piece.children)
    let child = nodes.findIndex((e) => e.getBoundingClientRect().bottom > line)
    if (child < 0) child = nodes.length - 1
    if (child < 0) return
    const spot: Spot = {
      page,
      hash: location.hash,
      y,
      piece: Number(piece.dataset.piece),
      file: piece.dataset.bookFile,
      child,
      top: nodes[child].getBoundingClientRect().top,
    }
    if (recent.size >= 32) recent.delete(recent.keys().next().value!)
    recent.set(key(page, y), spot)
    try {
      history.replaceState({ ...history.state, scrollPosition: y, bookSpot: spot }, '')
    } catch {
      /* Some embedded browsers disallow replacing history. */
    }
  }
  function later() {
    clearTimeout(timer)
    timer = window.setTimeout(save, 180)
  }
  window.addEventListener('scroll', later, { passive: true, signal })
  window.addEventListener('pagehide', save, { signal })
  window.addEventListener(
    'pointerdown',
    (event) => {
      if (event.target instanceof Element && event.target.closest('a,button')) save()
    },
    { capture: true, signal }
  )
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter') save()
    },
    { capture: true, signal }
  )
  signal.addEventListener('abort', () => clearTimeout(timer))

  return () => {
    if (!here()) return
    const y = history.state?.scrollPosition
    if (!(y > 0)) return
    const spot: Spot | undefined = history.state?.bookSpot || recent.get(key(page, Math.round(y)))
    if (spot?.page !== page || spot.hash !== location.hash || !Number.isInteger(spot.piece)) return
    const element = root.querySelector<HTMLElement>(`[data-piece="${spot.piece}"]`)
    if (!element) return
    const file = element.dataset.bookFile || JSON.parse(element.dataset.bookPart || '[]')[1]
    if (spot.file === file) return { spot, element }
  }
}
