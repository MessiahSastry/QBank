const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const session = require('../exam-session.js');
const diagrams = require('../exam-images.js');
function quotaStorage(limit = 5*1024*1024) {
  const data = new Map();
  return { getItem: k => data.get(k) ?? null, removeItem: k => data.delete(k),
    setItem(k,v) {
      const copy = new Map(data);copy.set(k,String(v));
      const used = [...copy].reduce((n,[k,v])=>n+k.length+v.length,0);
      if(used>limit) { const e=new Error('Quota exceeded');e.name='QuotaExceededError';throw e; }
      data.set(k,String(v));
    }
  };
}
function samplePaper() {
  const questions = Array.from({length:43}, (_,i)=>({number:i+1,text:'Practice question '+(i+1),answer:'A',marks:1,options:['A','B','C','D']}));
  // Typical clipboard PNG (~570 KB raw, 760 KB Base64), not a screen image.
  for(const [n,ch] of [[2,'a'],[10,'b'],[21,'c']]) diagrams.set(questions[n],'whole','data:image/png;base64,'+ch.repeat(760000),60);
  return {schoolName:'Test', subjects:[{subject:'Social Science',sections:[{questions}]}]};
}
test('previous double-copy storage runs out of quota with three clipboard-sized figures',()=>{
  const s=quotaStorage(), p=samplePaper(), serialized=JSON.stringify(p);
  s.setItem('examPaper',serialized);
  assert.throws(()=>s.setItem('finalExamData',serialized),{name:'QuotaExceededError'});
});
test('new single-copy storage keeps all 43 records and all three figures',()=>{
  const s=quotaStorage(), p=samplePaper();
  session.write(p,s);
  const parsed=session.read(true,s);
  assert.equal(s.getItem('finalExamData'),null);
  assert.ok(s.getItem('examPaper').length<2500000);
  assert.equal(parsed.subjects[0].sections[0].questions.length,43);
  for(const index of [2,10,21]){
    const original=p.subjects[0].sections[0].questions[index];
    const saved=parsed.subjects[0].sections[0].questions[index];
    assert.deepEqual(diagrams.entries(saved),diagrams.entries(original));
    assert.equal(saved.image,original.image);
  }
});
test('independent OR pictures and widths survive compact storage; removing each works',()=>{
  const q={};diagrams.set(q,'A','data:image/png;base64,aA==',40);
  diagrams.set(q,'B','data:image/png;base64,eA==',80);
  const s=quotaStorage();session.write({questions:[q]},s);
  const saved=session.read(false,s).questions[0];
  assert.deepEqual(diagrams.entries(saved),diagrams.entries(q));
  diagrams.set(saved,'A','');
  session.write({questions:[saved]},s);
  assert.deepEqual(Object.keys(diagrams.entries(session.read(false,s).questions[0])),['B']);
});
test('legacy preview and review remain readable until next successful save',()=>{
  const s=quotaStorage();s.setItem('finalExamData','{"schoolName":"Original"}');
  assert.equal(session.read(false,s).schoolName,'Original');
  session.write({schoolName:'Updated'},s);
  assert.equal(session.read(true,s).schoolName,'Updated');
  assert.equal(s.getItem('finalExamData'),null);
});
test('quota failure retains previously saved paper and legacy preview',()=>{
  const s=quotaStorage(1000);
  s.setItem('examPaper','{"schoolName":"Review"}');
  s.setItem('finalExamData','{"schoolName":"Preview"}');
  assert.throws(()=>session.write({data:'x'.repeat(2000)},s),/Not enough browser storage/);
  assert.equal(session.read(false,s).schoolName,'Review');
  assert.equal(session.read(true,s).schoolName,'Preview');
});
test('all four entry points use shared storage and do not duplicate the exam',()=>{
  for(const file of ['exam-review.html','exam-preview.html','exam.builder.ad.html','exam-builder.html']){
    const html=fs.readFileSync(require('node:path').join(__dirname,'..',file),'utf8');
    assert.match(html,/<script src="exam-session\.js\?v=/);
    assert.doesNotMatch(html,/sessionStorage\.setItem\(\s*['"](?:examPaper|finalExamData)['"]/);
    for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
      if(/\bsrc\s*=|\btype\s*=\s*["'](?:module|application\/json)/i.test(m[1]))continue;
      // The template's escaped </script> inside strings is handled in other existing tests.
      if(m[2].trim() && !m[2].includes("'ipt>")) new vm.Script(m[2],{filename:file});
    }
  }
});
test('Save and Preview cannot continue silently after quota failure',()=>{
  const html=fs.readFileSync(require('node:path').join(__dirname,'..','exam-review.html'),'utf8');
  const fn=html.slice(html.indexOf('function saveEdits(showAlert'),html.indexOf('// Strip obsolete verdicts'));
  const s=quotaStorage(1500),alerts=[];
  session.write({subjects:[]},s);
  const ctx={getExamPaper:()=>({subjects:[],data:'x'.repeat(2000)}),setExamPaper:p=>session.write(p,s),document:{querySelectorAll:()=>[]},alert:x=>alerts.push(x),console:{error(){}}};
  vm.runInNewContext(fn,ctx);
  assert.equal(ctx.saveEdits(true),false);
  assert.match(alerts[0],/Could not save changes/);
  assert.deepEqual(session.read(false,s),{subjects:[]});
  assert.match(html,/preview-btn'\)\.onclick = async function\(\) \{\s*if \(!saveEdits\(false\)\) return;/);
});
