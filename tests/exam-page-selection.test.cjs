const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'exam-preview.html'), 'utf8').replace(/\r\n/g,'\n');

function makeHarness(initialIndex=1, initialScroll=1320, initialCount=4) {
  let count = initialCount, offset = initialScroll, nextTimer=0, rebuilt=0, label='', renders=0;
  const timers = new Map(), handlers={}, scrolled=[];
  let _options = Array.from({length:count},(_,i)=>({value:String(i)}));
  const select = {
    value:String(initialIndex), get options(){return _options;},
    set innerHTML(v){rebuilt++;_options=[...v.matchAll(/value="(\d+)"/g)].map(m=>({value:m[1]}));},
    addEventListener(name,fn){handlers[name]=fn;}
  };
  const page = i => ({getBoundingClientRect(){
    const top=100+1200*i-offset;
    return {top,bottom:top+1122,height:1122};
  }});
  const document = {
    getElementById(id){return id==='page-select'?select:null;},
    querySelector(selector){
      const m=selector.match(/data-page-index="(\d+)"/);
      if(m)return +m[1]<count?page(+m[1]):null;
      return count?page(0):null;
    },
    querySelectorAll(){return Array.from({length:count},(_,i)=>page(i))}
  };
  const window = {
    __examCurrentPageIndex:initialIndex, innerHeight:800,
    get pageYOffset(){return offset;},
    scrollTo(v){offset=v.top;scrolled.push(v);}
  };
  const context={window,document,pageSelect:select,floatingSettingsBtn:{},settingsModal:{style:{}},closeSettingsBtn:{},
    updateSliderUIFromPage(){label='Page '+(window.__examCurrentPageIndex+1);select.value=String(window.__examCurrentPageIndex)},
    getVisibleExamPageIndex(){return 0;},
    setTimeout(fn){const id=++nextTimer;timers.set(id,fn);return id;},clearTimeout(id){timers.delete(id)},
    console, renderPrintPreview:async()=>{renders++;offset=0;},
    waitForPreviewReady:async()=>{}};
  const snippets=[
    html.slice(html.indexOf('function refreshExamPagePicker'),html.indexOf('function createExamPageShell')),
    html.slice(html.indexOf('function selectedExamPageElement'),html.indexOf('function updateGap()')),
    html.slice(html.indexOf('let examRepaginateTimer'),html.indexOf('gapSlider?.addEventListener('))
  ];
  vm.createContext(context);vm.runInContext(snippets.join('\n'),context);
  context.updateSliderUIFromPage();
  return {context,window,select,scrolled,handlers,
    get offset(){return offset},get label(){return label},get rebuilt(){return rebuilt},get renders(){return renders},
    setCount(n){count=n;},setScroll(n){offset=n;},
    enqueue(){context.queueExamRepagination();},
    async fire(){const tasks=[...timers.values()];timers.clear();return Promise.all(tasks.map(fn=>fn()));},
    choose(i){select.value=String(i);handlers.change.call(select)}
  };
}

test('repagination restores selected page and within-page scroll after DOM clears',async()=>{
  const h=makeHarness(1,1440);
  h.enqueue();await h.fire();
  assert.equal(h.window.__examCurrentPageIndex,1);
  assert.equal(h.select.value,'1');
  assert.equal(h.label,'Page 2');
  assert.equal(h.offset,1440);
  assert.equal(h.scrolled[0].behavior,'instant');
  assert.equal(h.rebuilt,0);
});
test('selecting a different page during debounce supersedes the original page',async()=>{
  const h=makeHarness(1,1320);
  h.enqueue();h.choose(2);await h.fire();
  assert.equal(h.window.__examCurrentPageIndex,2);
  assert.equal(h.label,'Page 3');
  assert.equal(h.offset,2410);
});
test('opening settings while pending or rebuilding does not select page 1',async()=>{
  const h=makeHarness(2,2500);
  h.enqueue();
  h.context.floatingSettingsBtn.onclick();
  assert.equal(h.label,'Page 3');
  await h.fire();
  assert.equal(h.label,'Page 3');
});
test('clamp to nearest existing page only if selected page disappeared',async()=>{
  const h=makeHarness(3,3660);
  h.context.renderPrintPreview=async()=>{h.setCount(2);h.setScroll(0);};
  h.enqueue();await h.fire();
  assert.equal(h.window.__examCurrentPageIndex,1);
  assert.equal(h.label,'Page 2');
  assert.equal(h.offset,1210);
  assert.equal(h.rebuilt,1);
});
test('rapid slider changes are debounced and keep target and scroll',async()=>{
  const h=makeHarness(2,2700);
  h.enqueue();h.enqueue();h.enqueue();await h.fire();
  assert.equal(h.renders,1);
  assert.equal(h.window.__examCurrentPageIndex,2);
  assert.equal(h.offset,2700);
});
test('older async render cannot overwrite later page selection or pending pass',async()=>{
  const h=makeHarness(1,1400);
  let finish;
  h.context.renderPrintPreview=()=>new Promise(resolve=>{finish=resolve;});
  h.enqueue();const first=h.fire();
  h.choose(2);h.enqueue();
  finish();await first;
  assert.equal(h.window.__examCurrentPageIndex,2);
  h.context.renderPrintPreview=async()=>{h.setScroll(0);};
  await h.fire();
  assert.equal(h.label,'Page 3');
  assert.equal(h.offset,2410);
});
test('intermediate page-count clamp cannot erase the requested page',async()=>{
  const h=makeHarness(2,2700);
  h.context.renderPrintPreview=async()=>{h.window.__examCurrentPageIndex=0;h.setScroll(0);};
  h.enqueue();await h.fire();
  assert.equal(h.label,'Page 3');
  assert.equal(h.offset,2700);
});
