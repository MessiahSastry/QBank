const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('exam.builder.ad.html','utf8');
const core = html.slice(html.indexOf('function __scWaitForPaperUser'),html.indexOf('  // Shared Firestore storage for My Papers'));
const modal = html.slice(html.indexOf('async function showMyPapers()'),html.indexOf('  function previewQuestion(question, number)'));
const plain = v => JSON.parse(JSON.stringify(v));
function deferred() {let resolve,reject;let promise=new Promise((res,rej)=>{resolve=res;reject=rej;});return {promise,resolve,reject};}
function fixture({remote=[],local=[],fail=false,currentUser={uid:'admin-1'}}={}) {
  const writes=[],localWrites=[],paths=[];
  const auth={currentUser, onAuthStateChanged(callback,error){this.notify=callback;return ()=>{};}};
  const docs=remote.map(record=>({id:record.id,data:()=>record}));
  const papers={get:async()=>({docs}),doc:id=>({set:async item=>{if(fail)throw Error('offline');writes.push([id,item]);}})};
  const app={auth:()=>auth,firestore:()=>({collection:name=>{paths.push(name);return {doc:uid=>{paths.push(uid);return {collection:name=>{paths.push(name);return papers;}}}}}})};
  const ctx={window:{},firebase:{app:()=>app},setTimeout,clearTimeout,__scLocalPapersGetAll:async()=>local,__scLocalPapersPut:async p=>localWrites.push(p)};
  vm.createContext(ctx);vm.runInContext(core,ctx);return {ctx,auth,writes,localWrites,paths};
}
test('auth restoration is awaited without changing the user-scoped collection',async()=>{
  const f=fixture({currentUser:null});
  const op=f.ctx.store('readonly',s=>s.getAll());
  assert.deepEqual(f.paths,[]);
  f.auth.currentUser={uid:'admin-1'}; f.auth.notify(f.auth.currentUser);
  await op;assert.deepEqual(f.paths,['adminExamPapers','admin-1','papers']);
});
test('old backup badges in cloud documents are not shown as local-only',async()=>{
  const f=fixture({remote:[{id:'p',examName:'Math',__scLocalOnly:true}]});
  const list=plain(await f.ctx.store('readonly',s=>s.getAll()));
  assert.deepEqual(list,[{id:'p',examName:'Math'}]);
  assert.equal(f.writes.length,0);
});
test('successful sync keeps the paper and removes its transient backup badge',async()=>{
  const f=fixture({local:[{id:'p',examName:'Math',subjects:[{subject:'Mathematics'}],__scLocalOnly:true}]});
  const list=plain(await f.ctx.store('readonly',s=>s.getAll()));
  assert.deepEqual(list,[{id:'p',examName:'Math',subjects:[{subject:'Mathematics'}]}]);
  assert.deepEqual(plain(f.writes),[['p',list[0]]]);
});
test('failed sync retains the browser paper with its badge and warning',async()=>{
  const f=fixture({local:[{id:'p',examName:'Math'}],fail:true});
  const list=plain(await f.ctx.store('readonly',s=>s.getAll()));
  assert.equal(list[0].__scLocalOnly,true);assert.match(f.ctx.window.__scPapersWarning,/could not be uploaded/);
});
test('saving a paper never persists the UI-only backup badge',async()=>{
  const f=fixture();
  await f.ctx.store('readwrite',s=>s.put({id:'p',examName:'Math',__scLocalOnly:true}));
  assert.equal(f.writes[0][1].__scLocalOnly,undefined);assert.equal(f.localWrites[0].__scLocalOnly,undefined);
});
test('a cloud response arriving after the 12-second notice replaces local backups without reopening',async()=>{
  const cloud=deferred(), timers=[];
  const list={innerHTML:''},status={textContent:'',classList:{toggle(){}}},input={value:'',addEventListener(){}};
  const dialog={isConnected:true,style:{},addEventListener(){},showModal(){},querySelector(s){return {'.sc-list':list,'.sc-status':status,'.sc-search':input}[s];}};
  const ctx={window:{},document:{querySelector:()=>null,createElement:()=>dialog,body:{appendChild(){}}},esc:x=>String(x),store:()=>cloud.promise,__scLocalPapersGetAll:async()=>[{id:'a',examName:'Browser Math',class:'8th Class'}],setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout(){}};
  vm.createContext(ctx);vm.runInContext(modal,ctx);
  const process=ctx.showMyPapers();await new Promise(resolve=>setImmediate(resolve));
  assert.match(status.textContent,/checking your cloud account/);
  assert.match(list.innerHTML,/Browser backup/);assert.equal(timers[0].ms,12000);
  timers[0].fn();assert.match(status.textContent,/Still checking/);
  cloud.resolve([{id:'a',examName:'Browser Math',class:'8th Class'},{id:'b',examName:'Remote English',class:'8th Class'}]);await process;
  assert.equal(status.textContent,'2 saved papers');assert.match(list.innerHTML,/Remote English/);assert.doesNotMatch(list.innerHTML,/Browser backup/);
});
