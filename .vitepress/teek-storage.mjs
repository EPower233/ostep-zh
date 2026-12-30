// Teek 1.6.3 reads storage during setup. Keep fallback values local to
// its composable so the reader can still detect unsaved bookmarks/notes.
export function safeTeekStorage(source) {
  const binding = 'const storage = storageType === "localStorage" ? localStorage : sessionStorage;'
  if (!source.includes(binding)) throw new Error('Unrecognized Teek storage binding')
  // Cache serialized values, not component refs. Even if writes fail, the
  // next read and Teek's same-page StorageEvent need the latest oldValue
  // when switching back to a previously persisted layout or spotlight.
  const guarded = `
    let storage = null;
    try { storage = window[storageType] ?? null; } catch {}
    const current = key => {
      const id = storageType + ":" + key;
      if (volatileSettings.has(id)) return volatileSettings.get(id);
      try { return storage?.getItem(key) ?? null; } catch { return null; }
    };
    const save = (key, value = null) => {
      const id = storageType + ":" + key;
      if (storage) {
        try {
          if (value === null) storage.removeItem(key);
          else storage.setItem(key, value);
          volatileSettings.delete(id);
          return;
        } catch {}
      }
      volatileSettings.set(id, value);
    };`
  return 'const volatileSettings = new Map();\n' + source
    .replaceAll('storage.getItem(', 'current(')
    .replaceAll('storage.setItem(', 'save(')
    .replaceAll('storage.removeItem(', 'save(')
    .replace(binding, guarded)
}
