/* Keep one session copy of an exam. Old papers with finalExamData still open. */
(function (root) {
  'use strict';
  const KEY = 'examPaper';
  const LEGACY = 'finalExamData';

  // JSON.stringify replacers see their containing question via this.
  function compact(paper) {
    return JSON.stringify(paper, function (key, value) {
      if (key !== 'images' || !value || typeof value !== 'object' || Array.isArray(value) || !this.image) return value;
      const owner = /^[A-Z]$/.test(String(this.imagePlacement || '')) ? this.imagePlacement : 'whole';
      const diagram = value[owner];
      const src = typeof diagram === 'string' ? diagram : diagram?.src;
      const width = v => Math.min(100, Math.max(25, Number(v) || 60));
      if (src !== this.image || width(diagram?.widthPercent) !== width(this.imageWidthPercent)) return value;
      const rest = { ...value };
      delete rest[owner];
      return rest;
    });
  }

  function read(preferPreview = false, storage = root.sessionStorage) {
    const keys = preferPreview ? [LEGACY, KEY] : [KEY, LEGACY];
    for (const key of keys) {
      const value = storage.getItem(key);
      if (!value) continue;
      try {
        const paper = JSON.parse(value);
        if (paper && typeof paper === 'object' && !Array.isArray(paper)) return paper;
      } catch (_) { /* Try the other legacy key if needed. */ }
    }
    return null;
  }

  function write(paper, storage = root.sessionStorage) {
    const serialized = compact(paper);
    const oldPreview = storage.getItem(LEGACY);
    // Remove only the obsolete preview copy, not the last saved review.
    // If the new write fails, restore the old preview where possible.
    if (oldPreview !== null) storage.removeItem(LEGACY);
    try {
      storage.setItem(KEY, serialized);
    } catch (error) {
      if (oldPreview !== null) {
        try { storage.setItem(LEGACY, oldPreview); } catch (_) {}
      }
      if (error && (error.name === 'QuotaExceededError' || error.code === 22)) {
        throw new Error('Not enough browser storage to save this paper. Keep this tab open and use smaller image files. Your previous saved paper has been retained.');
      }
      throw error;
    }
  }

  const api = { read, write, compact };
  root.SciMentraExamSession = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window === 'object' ? window : globalThis);
