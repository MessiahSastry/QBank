// Run with: node --test tests/english-class10-blueprint.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'exam.builder.ad.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)].map(m => m[1]);
const core = scripts.find(s => s.includes('function nodeErrors('));
assert.ok(core, 'CBSE core script must exist');
// These fixtures contain no images; SVG conversion is outside this test.
const sandbox = { window: { SciMentraSVG: { question: raw => ({ ...raw }) } } };
vm.createContext(sandbox);
vm.runInContext(core, sandbox);
const C = sandbox.window.SciMentraCBSE;
const plain = value => JSON.parse(JSON.stringify(value));
const literature = [
  'Madam Rides the Bus', 'The Sermon at Benares', 'The Proposal', 'Trees',
  'Fog', 'The Tale of Custard the Dragon', 'For Anne Gregory',
  'Footprints Without Feet', 'The Making of a Scientist', 'Bholi',
  'The Book That Saved the Earth'
];
const grammar = [
  'Determiners', 'Tenses', 'Modals',
  'Subject–Verb Concord (Subject–Verb Agreement)',
  'Reported Speech (Direct and Indirect Speech)'
];
const writing = ['Complaint Letters', 'Letters to the Editor', 'Analytical Paragraph'];
const chapters = [...literature, ...writing, ...grammar];
const settings = {
  class: '10th Class', board: 'CBSE', subject: 'English', source: 'AI Generate',
  chapters, strictModels: true, requireCoverage: true
};
const preset = (extra = {}, marks = 80) => C.buildChapterPreset('english', marks, { ...settings, ...extra });
const header = (slot, number = 1) => C.importRecordHeader(slot, {
  number, subject: 'English', class: '10th Class', variant: 'english'
});

test('all inline scripts parse', () => {
  for (const script of scripts) new vm.Script(script);
});

test('the full selected syllabus includes all five grammar and three writing topics', () => {
  const bp = preset();
  assert.deepEqual(plain(bp.englishIssues), []);
  assert.deepEqual(plain(bp.englishTopics.Grammar), grammar);
  assert.deepEqual(plain(bp.englishTopics.Writing), writing);
  assert.deepEqual(plain(bp.englishTopics.Literature), literature);
});

test('Class 10 retains 80 marks, 11 printed groups and 34 import records', () => {
  const bp = preset();
  assert.deepEqual(plain(C.validateBlueprint(bp)), []);
  assert.equal(bp.rows.reduce((sum, r) => sum + r.attempt * r.marks, 0), 80);
  assert.equal(bp.rows.reduce((sum, r) => sum + (r.grouped || r.attempt < r.count ? 1 : r.count), 0), 11);
  assert.equal(C.planSlots(bp).length, 34);
  assert.deepEqual(bp.rows.map(r => r.attempt * r.marks).join(','), '10,10,10,5,5,5,5,12,6,6,6');
  assert.equal(bp.rows[2].count, 12);
  assert.equal(bp.rows[2].attempt, 10);
});

test('Q4 offers only formal letters and Q5 offers only analytical paragraphs', () => {
  const rows = preset().rows.filter(r => r.type === 'Writing');
  assert.deepEqual(plain(rows[0].slotChapters), writing.slice(0, 2));
  assert.deepEqual(plain(rows[1].slotChapters), [writing[2], writing[2]]);
  for (const row of rows) {
    assert.equal(row.marks, 5);
    assert.equal(row.count, 1);
    assert.equal(row.orCount, 1);
    assert.match(row.printInstruction, /100–120/);
    assert.match(row.generationRules, /two independent five-mark/i);
  }
  assert.match(rows[0].title, /^Formal letter/);
  assert.match(rows[1].title, /^Analytical paragraph/);
});

test('AI headers supply exact Topic, Format, Section and Reading Kind metadata', () => {
  const slots = C.planSlots(preset());
  const grammarSlots = slots.filter(s => s.row.type === 'Grammar');
  assert.equal(new Set(grammarSlots.map(s => s.targetChapter)).size, 5);
  for (const slot of grammarSlots) {
    assert.ok(header(slot).includes(`[Topic: ${slot.targetChapter}]`));
    assert.match(header(slot), /\[Section: Grammar\].*\[Exercise: accurate task type\]/);
  }
  for (const slot of slots.filter(s => s.row.type === 'Writing')) {
    assert.ok(header(slot).includes(`[Format: ${slot.targetChapter}]`));
    assert.match(header(slot), /\[Section: Writing\]/);
  }
  for (const slot of slots.filter(s => s.row.type === 'Reading')) {
    assert.match(header(slot), /\[Section: Reading\].*\[Reading Kind: Prose\]/);
  }
});

test('the AI Generate request uses the corrected groups and all 34 tagged headers', () => {
  const start = html.indexOf('  function promptText() {');
  const end = html.indexOf('  /* CBSE Word/PDF source selector.', start);
  assert.ok(start > 0 && end > start);
  const context = {
    C,
    window: { SciMentraSVG: { rules: '' } },
    setupSnapshot: () => ({
      class: '10th Class', examName: 'Revision Test', time: 180, date: '',
      subjects: [{ subject: 'English', variant: 'english', marks: 80, chapters, blueprint: preset(), strictModels: true }]
    }),
    __scEnglishResearchRules: () => '',
    __scIsCbseScienceSubject: () => false,
    __scIsSocialSubject: () => false
  };
  vm.createContext(context);
  const request = vm.runInContext(html.slice(start, end) + '\npromptText();', context);
  const headers = request.split('\n').filter(line => /^Q\d+:/.test(line) && line.includes('[Subject: English]'));
  assert.equal(headers.length, 34);
  assert.equal(headers.filter(line => line.includes('[Topic:')).length, 12);
  assert.equal(headers.filter(line => line.includes('[Format:')).length, 4);
  assert.ok(headers[14].includes('[Format: Complaint Letters]'));
  assert.ok(headers[15].includes('[Format: Letters to the Editor]'));
  assert.ok(headers[16].includes('[Format: Analytical Paragraph]'));
  assert.ok(headers[17].includes('[Format: Analytical Paragraph]'));
  assert.match(request, /Formal letter — choose one of two/);
  assert.match(request, /Analytical paragraph — choose one of two/);
  assert.ok(!request.includes('Prefer a Formal Letter and an Informal Letter'));
});

test('concord aliases and dash variants retain the selected label', () => {
  for (const label of ['Subject–Verb Concord (Subject–Verb Agreement)', 'Subject—Verb Agreement', 'Subject-Verb Concord', 'Subject Verb Agreement']) {
    const bp = preset({ chapters: [...literature, ...writing, label] });
    assert.deepEqual(plain(bp.englishTopics.Grammar), [label]);
    assert.equal(C.englishTopicKey(label), 'subject verb agreement');
  }
  assert.equal(C.englishFormatKey('Complaint Letters'), C.englishFormatKey('Complaint Letter'));
});

test('each writing category reports a missing selection or coverage conflict', () => {
  const without = name => chapters.filter(c => c !== name);
  assert.match(preset({ chapters: without('Analytical Paragraph') }).englishIssues.join('\n'), /select at least one analytical paragraph/);
  assert.match(preset({ chapters: [...literature, ...grammar, 'Analytical Paragraph'] }).englishIssues.join('\n'), /select at least one formal letter/);
  const extra = preset({ chapters: [...chapters, 'Formal Letter'] });
  assert.match(extra.englishIssues.join('\n'), /Formal letter: 3 selected topics but only 2 alternatives/);
  const unsupported = preset({ chapters: [...chapters, 'Informal Letter', 'Notice Writing'] });
  assert.match(unsupported.englishIssues.join('\n'), /These selected formats need a Custom Paper: Informal Letter; Notice Writing/);
  assert.deepEqual(plain(unsupported.rows[3].slotChapters), writing.slice(0, 2));
  const one = preset({ chapters: without('Letters to the Editor') });
  assert.deepEqual(plain(one.rows[3].slotChapters), ['Complaint Letters', 'Complaint Letters']);
  const generic = preset({ chapters: [...literature, ...grammar, 'Letter Writing', 'Analytical Paragraph'] });
  assert.deepEqual(plain(generic.englishIssues), []);
});

test('manual areas retain priority and a literary letter is not a writing topic', () => {
  const bp = preset({ chapters: [...chapters, 'A Letter to God', 'Formal Letter'], chapterAreas: { 'Formal Letter': 'Literature' } });
  assert.ok(bp.englishTopics.Literature.includes('A Letter to God'));
  assert.ok(bp.englishTopics.Literature.includes('Formal Letter'));
  assert.ok(!bp.englishTopics.Writing.includes('Formal Letter'));
});

test('40-mark poetry, smaller papers and Class XI adaptations keep their own rules', () => {
  const forty = preset({ englishReadingKind: 'Poetry' }, 40);
  assert.deepEqual(plain(C.validateBlueprint(forty)), []);
  assert.match(header(C.planSlots(forty)[0]), /\[Reading Kind: Poetry\]/);
  const twenty = preset({}, 20);
  assert.deepEqual(plain(C.validateBlueprint(twenty)), []);
  assert.ok(!twenty.rows.some(r => /^Formal letter —/.test(r.title)));
  const eleven = preset({ class: '11th Class', chapters: [...chapters, 'Note-making', 'Summarising'] });
  assert.deepEqual(plain(C.validateBlueprint(eleven)), []);
  assert.ok(eleven.rows.some(r => r.title === 'Note-making'));
  assert.ok(eleven.rows.some(r => r.title === 'Snapshots extract'));
});

test('bank headers keep literature Chapter separate from Topic and Format', () => {
  const groups = { Grammar: grammar, Writing: writing, Reading: [], Prose: literature, Poetry: [], Drama: [], Supplementary: [], Literature: [] };
  const bp = preset({ source: 'Question Bank', chapters: literature, englishBank: { groups, counts: {} } });
  const slots = C.planSlots(bp);
  for (const type of ['Grammar', 'Writing']) {
    const slot = slots.find(s => s.row.type === type);
    const text = header(slot);
    assert.equal(slot.targetChapter, '');
    assert.match(text, /\[Chapter: choose exactly from selected chapters\]/);
    assert.ok(text.includes(`[${type === 'Grammar' ? 'Topic' : 'Format'}: choose from `));
    assert.ok(!text.includes('[Topic: Madam Rides the Bus]'));
  }
});

function importFixture(bp) {
  let literatureIndex = 0;
  return C.planSlots(bp).map((slot, i) => {
    const r = slot.row;
    const chapter = slot.targetChapter || literature[(literatureIndex++) % literature.length];
    const meta = header(slot, i + 1)
      .replace('choose exactly from selected chapters', chapter)
      .replace('choose an accurate model', 'Interpretation')
      .replace(/\[Area: choose from ([^\]]+)\]/, (_, choices) => `[Area: ${choices.split('|')[0]}]`)
      .replace('accurate cognitive skill', 'Interpretation')
      .replace('Yes or No', 'No');
    const body = r.pattern
      ? `Passage: Complete synthetic stimulus ${i + 1}.\n` + r.pattern.map((p, j) => `Sub-question ${j + 1} (${p.marks} Marks): Interpret detail ${j + 1} in stimulus ${i + 1}.\nAnswer: Supported response ${j + 1}.\nExplanation: Evidence from stimulus ${i + 1}.`).join('\n')
      : `Complete synthetic task ${i + 1}.\nAnswer: Complete model response ${i + 1}.\nExplanation: Supported marking guidance ${i + 1}.`;
    return `${meta}\n${body}`;
  }).join('\n\n');
}

test('a complete set built from generated headers passes the actual parser and assembler', () => {
  const bp = preset();
  const parsed = C.parseImport(importFixture(bp), settings);
  assert.equal(parsed.length, 34);
  const result = C.assembleFinalSet(bp, parsed, settings);
  assert.deepEqual(plain(result.errors), []);
  assert.equal(result.rows.length, 11);
});

test('import validation still rejects missing tags and a letter in the paragraph group', () => {
  const bp = preset();
  const parsed = C.parseImport(importFixture(bp), settings);
  const grammarItem = parsed.find(q => q.englishSection === 'Grammar');
  grammarItem.grammarTopic = '';
  assert.match(C.assembleFinalSet(bp, parsed, settings).errors.join('\n'), /Grammar needs its Topic tag/);
  grammarItem.grammarTopic = grammarItem.chapter;
  const paragraph = parsed.find(q => q.chapter === 'Analytical Paragraph');
  paragraph.writingFormat = '';
  assert.match(C.assembleFinalSet(bp, parsed, settings).errors.join('\n'), /Writing needs its Format tag/);
  paragraph.writingFormat = 'Complaint Letters';
  assert.match(C.assembleFinalSet(bp, parsed, settings).errors.join('\n'), /writing Format is outside/);
});
