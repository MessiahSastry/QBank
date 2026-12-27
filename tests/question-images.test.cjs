// Run with: node --test tests/*.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const diagrams = require('../exam-images.js');
const A = 'data:image/png;base64,aGVhcnQ=';
const B = 'data:image/png;base64,cmVmbGV4';
const common = 'data:image/png;base64,Y29tbW9u';
const stem = '<div><b>(A)</b>Study the heart.<br>(a) Identify B and D.</div>' +
  '<p><b>OR</b></p><div><b>(B)</b>Study the reflex arc.<br>(a) Identify P and Q.</div>';

test('a legacy A image is retained when B is uploaded', () => {
  const question = { image: A, imagePlacement: 'A', imageWidthPercent: 50 };
  diagrams.set(question, 'B', B, 75);
  assert.deepEqual(diagrams.entries(question), {
    A: { src: A, widthPercent: 50 }, B: { src: B, widthPercent: 75 }
  });
});

test('a legacy B image is retained when A is uploaded', () => {
  const question = { image: B, imagePlacement: 'B', imageWidthPercent: 65 };
  diagrams.set(question, 'A', A, 45);
  assert.equal(diagrams.entries(question).B.src, B);
  assert.equal(diagrams.entries(question).A.src, A);
});

test('both images and separate widths survive JSON save/reload', () => {
  const question = {};
  diagrams.set(question, 'A', A, 40);
  diagrams.set(question, 'B', B, 80);
  const reopened = JSON.parse(JSON.stringify(question));
  assert.deepEqual(diagrams.entries(reopened), diagrams.entries(question));
});

test('resizing one alternative preserves the other image and width', () => {
  const question = {};
  diagrams.set(question, 'A', A, 50);
  diagrams.set(question, 'B', B, 75);
  diagrams.resize(question, 'B', 85);
  assert.deepEqual(diagrams.entries(question).A, { src: A, widthPercent: 50 });
  assert.deepEqual(diagrams.entries(question).B, { src: B, widthPercent: 85 });
  diagrams.resize(question, 'A', 1000);
  assert.equal(diagrams.entries(question).A.widthPercent, 100);
});

test('removing A does not remove B or revive the old A compatibility image', () => {
  const question = {};
  diagrams.set(question, 'A', A);
  diagrams.set(question, 'B', B);
  diagrams.set(question, 'A', '');
  assert.deepEqual(Object.keys(diagrams.entries(question)), ['B']);
  assert.equal(question.image, B);
  assert.equal(question.imagePlacement, 'B');
  diagrams.set(question, 'B', '');
  assert.deepEqual(diagrams.entries(question), {});
  assert.equal(question.image, undefined);
});

test('a shared image coexists with both alternative diagrams', () => {
  const question = {};
  diagrams.set(question, 'whole', common, 90);
  diagrams.set(question, 'A', A, 50);
  diagrams.set(question, 'B', B, 65);
  diagrams.set(question, 'whole', '');
  assert.deepEqual(Object.keys(diagrams.entries(question)), ['A', 'B']);
});

test('structured and legacy HTML OR questions expose separate A/B panels', () => {
  assert.deepEqual(diagrams.targets({ alternatives: [{}, {}, {}] }), ['A', 'B', 'C']);
  assert.deepEqual(diagrams.targets({}, stem), ['A', 'B']);
  assert.deepEqual(diagrams.targets({}, '(A) Heart\n(a) Identify chambers\nOR\n(B) Reflex'), ['A', 'B']);
  const controls = diagrams.controls({}, '0|5|0', stem);
  assert.equal((controls.match(/data-image-target="A"/g) || []).length, 1);
  assert.equal((controls.match(/data-image-target="B"/g) || []).length, 1);
  assert.equal((controls.match(/type="file"/g) || []).length, 3); // A, B and optional shared image
  assert.ok(!controls.includes('<select'));
});

test('ordinary questions and MCQs keep one image control', () => {
  const mcq = { options: ['a','b','c','d'] };
  assert.deepEqual(diagrams.targets(mcq, '(A) A value OR (B) B value'), []);
  assert.equal((diagrams.controls({}, '0|0|0', 'An ordinary question').match(/type="file"/g) || []).length, 1);
});

test('OR inside a case subquestion does not replace its shared passage image control', () => {
  const question = { imageChoiceLabels: [] };
  assert.deepEqual(diagrams.targets(question, stem), []);
  assert.equal((diagrams.controls(question, '0|0|0', stem).match(/type="file"/g) || []).length, 1);
});

test('CBSE conversion retains native alternative images and widths', () => {
  const question = { image: common, alternatives: [
    { image: A, imageWidthPercent: 45 }, { image: B, imageWidthPercent: 70 }
  ] };
  assert.deepEqual(diagrams.nativeImages(question), {
    whole: { src: common, widthPercent: 60 },
    A: { src: A, widthPercent: 45 }, B: { src: B, widthPercent: 70 }
  });
});

test('print markup includes both owners and widths without a compatibility duplicate', () => {
  const question = {};
  diagrams.set(question, 'A', A, 45);
  diagrams.set(question, 'B', B, 80);
  const html = diagrams.render(question);
  assert.equal((html.match(/class="question-img"/g) || []).length, 2);
  assert.match(html, /data-image-placement="A"/);
  assert.match(html, /data-image-placement="B"/);
  assert.match(html, /width:45%/);
  assert.match(html, /width:80%/);
});

test('unsafe sources are rejected and remote image attributes are escaped', () => {
  const question = {};
  diagrams.set(question, 'A', 'javascript:alert(1)');
  assert.deepEqual(diagrams.entries(question), {});
  diagrams.set(question, 'A', 'https://example.test/image.png?label="test"');
  assert.ok(diagrams.render(question).includes('&quot;test&quot;'));
});

test('all changed scripts parse and both pages load the shared image module', () => {
  for (const name of ['exam-review.html', 'exam-preview.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
    assert.match(html, /<script src="exam-images\.js\?v=20261226-choices"><\/script>/);
    for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
      new vm.Script(match[1], { filename: name });
    }
  }
});
