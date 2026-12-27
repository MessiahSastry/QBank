/* Uploaded question diagrams, including independent OR alternatives. */
(function (root) {
  'use strict';

  const DEFAULT_WIDTH = 60;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const width = value => Math.min(100, Math.max(25, Number(value) || DEFAULT_WIDTH));
  const target = value => /^[A-Z]$/.test(String(value)) ? String(value) : 'whole';
  const imageURL = value => /^(?:data:image\/(?:png|jpe?g|webp|gif|svg\+xml);base64,|https?:\/\/)/i
    .test(String(value || '')) ? String(value) : '';

  function entries(question = {}) {
    const result = {};
    for (const [key, value] of Object.entries(question.images || {})) {
      if (key !== 'whole' && !/^[A-Z]$/.test(key)) continue;
      const src = imageURL(typeof value === 'string' ? value : value?.src);
      if (src) result[key] = { src, widthPercent: width(value?.widthPercent) };
    }
    // Read existing papers without moving or discarding their uploaded image.
    const legacy = imageURL(question.image);
    const owner = target(question.imagePlacement);
    if (legacy && !result[owner]) {
      result[owner] = { src: legacy, widthPercent: width(question.imageWidthPercent) };
    }
    return result;
  }

  function nativeImages(question = {}) {
    const result = entries(question);
    (question.alternatives || []).forEach((alternative, index) => {
      if (index > 25) return;
      const own = entries(alternative);
      const diagram = own.whole || Object.values(own)[0];
      const letter = String.fromCharCode(65 + index);
      if (diagram && !result[letter]) result[letter] = diagram;
    });
    return result;
  }

  function targets(question = {}, raw = '') {
    let letters = [];
    const knownChoices = Array.isArray(question.imageChoiceLabels);
    if (Array.isArray(question.alternatives) && question.alternatives.length > 1) {
      letters = question.alternatives.slice(0, 26).map((_, i) => String.fromCharCode(65 + i));
    } else if (Array.isArray(question.imageChoiceLabels)) {
      letters = question.imageChoiceLabels.filter(value => /^[A-Z]$/.test(value));
    }
    if (!letters.length && !knownChoices && !(question.options?.length === 4) && /\bOR\b/.test(raw)) {
      const pattern = /(?:^|[\r\n]|<br\s*\/?>|<\/?(?:p|div)\b[^>]*>)\s*(?:<(?:b|strong|span)\b[^>]*>\s*)?\(\s*([A-Z])\s*\)/g;
      const found = [...String(raw).matchAll(pattern)].map(match => match[1]);
      if (found.includes('A') && found.includes('B')) letters = found;
    }
    // Keep a legacy diagram accessible even if its question text was edited.
    letters.push(...Object.keys(entries(question)).filter(key => key !== 'whole'));
    return [...new Set(letters)].sort();
  }

  function store(question, diagrams) {
    question.images = diagrams;
    // Keep one compatibility image for older consumers of stored papers.
    // Updated renderers use the complete map, avoiding duplicate figures.
    const first = diagrams.whole ? 'whole' : Object.keys(diagrams).sort()[0];
    if (first) {
      question.image = diagrams[first].src;
      question.imageWidthPercent = diagrams[first].widthPercent;
      question.imagePlacement = first;
    } else {
      delete question.image;
      delete question.imageWidthPercent;
      delete question.imagePlacement;
    }
  }

  function set(question, owner, src, percent = DEFAULT_WIDTH) {
    const diagrams = entries(question);
    const key = target(owner);
    const safe = imageURL(src);
    if (safe) diagrams[key] = { src: safe, widthPercent: width(percent) };
    else delete diagrams[key];
    store(question, diagrams);
  }

  function resize(question, owner, percent) {
    const key = target(owner);
    const diagram = entries(question)[key];
    if (diagram) set(question, key, diagram.src, percent);
  }

  function render(question = {}) {
    return Object.entries(entries(question)).map(([owner, diagram]) => `
      <div class="question-img-block" data-image-placement="${owner}">
        <img class="question-img" src="${escape(diagram.src)}"
          alt="${owner === 'whole' ? 'Question diagram' : `Diagram for alternative (${owner})` }"
          data-image-percent="${diagram.widthPercent}"
          style="width:${diagram.widthPercent}%;max-width:100%;height:auto">
      </div>`).join('');
  }

  function controls(question, qkey, raw = '') {
    const diagrams = entries(question);
    const letters = targets(question, raw);
    const panel = (owner, title) => {
      const diagram = diagrams[owner];
      const percent = diagram?.widthPercent || DEFAULT_WIDTH;
      return `
        <div class="q-imgwrap" data-qkey="${escape(qkey)}" data-image-target="${owner}">
          <div class="q-imgtitle" style="font-weight:700;color:#17518a;margin:8px 0 5px">${title}</div>
          <div class="q-imgbar">
            <button type="button" data-act="pick">Upload</button>
            <button type="button" data-act="fit">Fit</button>
            <button type="button" data-act="zout" aria-label="Reduce ${escape(title)} width">−</button>
            <span data-image-percent style="min-width:42px;text-align:center;font-weight:700;color:#17518a">${percent}%</span>
            <button type="button" data-act="zin" aria-label="Increase ${escape(title)} width">+</button>
            <button type="button" data-act="reset">Reset</button>
            <button type="button" data-act="remove">Remove</button>
            <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload ${escape(title)}" hidden>
          </div>
          <div class="q-imgbox ${diagram ? '' : 'empty'}" tabindex="0" role="group" aria-label="Paste or drop ${escape(title)}">
            ${diagram ? `<img src="${escape(diagram.src)}" alt="${escape(title)}">` : ''}
          </div>
          <div class="q-imghint">Click this box, then Ctrl/Cmd+V to paste, or drag and drop an image. Fit or Reset restores 60%.</div>
        </div>`;
    };
    if (!letters.length) return panel('whole', 'Question diagram');
    return letters.map(letter => panel(letter, `Alternative (${letter}) diagram`)).join('') + `
      <details class="q-shared-image" ${diagrams.whole ? 'open' : ''}>
        <summary style="cursor:pointer;margin-top:8px">Shared diagram (optional)</summary>
        ${panel('whole', 'Shared question diagram')}
      </details>`;
  }

  const api = { entries, nativeImages, targets, set, resize, render, controls };
  root.SciMentraQuestionImages = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window === 'object' ? window : globalThis);
