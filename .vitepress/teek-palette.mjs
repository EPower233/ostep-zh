export function readerPalette(source) {
  // VueUse applies html.dark in a post watcher. Teek caches the previous
  // CSS brand, so refresh it before deriving the spread colors.
  const old = 'watch(isDark, updateThemeColor);'
  if (!source.includes(old)) throw Error('Unrecognized Teek color watcher')
  const spread = 'watch(isSpread, updateSpread,'
  if (!source.includes(spread)) throw Error('Unrecognized Teek spread watcher')
  return source.replace(spread, `watch(isSpread, value => {
      if (isClient) document.documentElement.toggleAttribute('data-reader-spread', !!value);
      updateSpread(value);
    },`).replace(old, `watch(isDark, () => {
      if (themeColorList.includes(themeColorName.value)) {
        const brand = getComputedStyle(document.documentElement).getPropertyValue(varNameList.vpBrand1);
        if (brand && brand !== primaryColor.value) {
          primaryColor.value = brand;
          return;
        }
      }
      updateThemeColor();
    }, { flush: "post" });`)
}
