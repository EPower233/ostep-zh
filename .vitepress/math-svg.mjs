// KaTeX 0.19.1 starts the reinforcing stroke in tall floor signs with
// two moveto commands. Browsers ignore the rest of an invalid path.
// Limit the repair to this geometry, leaving the TeX source untouched.
export function normalizeFloorPaths(html) {
  if (!html.includes('MM319')) return html
  return html.replace(/(<path d="M319 602 V0 H403 V602 [^"]*?H319z\s+)MM(?=319 602 V0 H403 V602 )/g, '$1M')
}
