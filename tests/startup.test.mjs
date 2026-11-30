import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(process.env.STOCAT_TEST_DEPS?process.env.STOCAT_TEST_DEPS+'/package.json':import.meta.url);
const {JSDOM,VirtualConsole}=require('jsdom');
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const errors=[];const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',e=>errors.push(e.message));
function storage(draft,{fail=false}={}){
 const data=new Map(draft?[['current',draft]]:[]);let writes=0,opens=0;
 const db={createObjectStore(){},transaction(name,mode){assert.equal(name,'drafts');const tx={objectStore(){return{get(key){const req={};queueMicrotask(()=>{req.result=data.get(key);req.onsuccess?.();});return req;},put(value,key){assert.equal(mode,'readwrite');writes++;data.set(key,JSON.parse(JSON.stringify(value)));queueMicrotask(()=>tx.oncomplete?.());}};}};return tx;}};
 return{data,get writes(){return writes;},get opens(){return opens;},indexedDB:{open(name,version){assert.equal(name,'find-cat-editor');assert.equal(version,1);opens++;const req={};queueMicrotask(()=>{if(fail){req.error=Error('Storage unavailable');req.onerror?.();}else{req.result=db;req.onsuccess?.();}});return req;}}};
}
function editor(store){
 const intervals=[];const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'https://galmizmaria-beep.github.io/stokotov/',virtualConsole,beforeParse(w){Object.defineProperty(w,'indexedDB',{value:store.indexedDB});w.HTMLMediaElement.prototype.play=()=>Promise.resolve();w.HTMLMediaElement.prototype.pause=()=>{};w.matchMedia=()=>({matches:true});w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};w.setInterval=fn=>{intervals.push(fn);return intervals.length;};}});
 const w=dom.window,d=w.document;return{dom,w,d,intervals,run:s=>w.eval(s),settled:()=>new Promise(resolve=>setTimeout(resolve,0))};
}
let sample;
{
 const store=storage(),e=editor(store);assert.ok(e.d.querySelector('#startup-dialog').open);assert.ok(e.d.querySelector('#startup-new').disabled);await e.settled();sample=e.run('clone(project)');
 assert.ok(e.d.querySelector('#startup-restore').disabled);assert.equal(e.d.querySelector('#startup-new').disabled,false);assert.equal(e.d.querySelector('#restore'),null);
 const cancel=new e.w.Event('cancel',{cancelable:true});e.d.querySelector('#startup-dialog').dispatchEvent(cancel);assert.ok(cancel.defaultPrevented);assert.ok(e.d.querySelector('#startup-dialog').open);
 e.d.querySelector('#startup-new').click();assert.equal(e.run('project.characters.length'),0);assert.equal(e.run('project.questions.length'),0);assert.equal(e.run('dirty'),false);assert.equal(store.writes,0);
 e.run('for(const entry of tabs){tab=entry[0];renderPanel();}');await e.run('initStorage()');assert.equal(e.d.querySelector('#startup-dialog').open,false);assert.equal(store.opens,1);e.dom.window.close();
 console.log('✓ Startup appears once; no draft disables recovery; Create opens an empty project');
}
sample.settings.title='Моя сохранённая игра';sample.questions[0].text='Сохранённый вопрос';
{
 const store=storage(sample),e=editor(store);await e.settled();assert.equal(e.d.querySelector('#startup-restore').disabled,false);assert.ok(e.d.querySelector('#startup-message').textContent.includes(sample.settings.title));
 e.run('markChange()');await e.run('autoSave()');assert.equal(store.writes,0);
 e.d.querySelector('#startup-restore').click();assert.equal(e.run('project.settings.title'),sample.settings.title);assert.equal(e.run('project.questions[0].text'),'Сохранённый вопрос');assert.equal(e.run('project.characters.length'),6);assert.equal(e.run('pendingDraft'),null);assert.equal(e.run('dirty'),false);assert.equal(store.writes,0);
 e.run('tab="screens";renderPanel()');const title=e.d.querySelector('[data-path="settings.title"]');title.value='Моя последняя версия';title.dispatchEvent(new e.w.Event('input'));title.dispatchEvent(new e.w.Event('change'));await e.run('autoSave()');assert.equal(store.data.get('current').settings.title,'Моя последняя версия');assert.equal(e.d.querySelector('#startup-dialog').open,false);await e.run('initStorage()');assert.equal(store.opens,1);e.dom.window.close();
 const reopened=editor(store);await reopened.settled();assert.ok(reopened.d.querySelector('#startup-dialog').open);reopened.d.querySelector('#startup-restore').click();assert.equal(reopened.run('project.settings.title'),'Моя последняя версия');reopened.dom.window.close();
 console.log('✓ Restore retains questions, permits autosave and restores the latest edits on reopening');
}
{
 const store=storage(sample),e=editor(store);await e.settled();e.d.querySelector('#startup-new').click();await e.settled();assert.equal(store.writes,0);assert.equal(store.data.get('current').settings.title,sample.settings.title);assert.equal(e.run('project.characters.length'),0);
 e.run('project.settings.title="Новая работа";markChange()');await e.run('autoSave()');assert.equal(store.writes,1);assert.equal(store.data.get('current').settings.title,'Новая работа');assert.equal(e.run('pendingDraft'),null);assert.equal(e.d.querySelector('#startup-dialog').open,false);e.dom.window.close();
 console.log('✓ Create preserves the previous draft until editing, then saves the new work');
}
for(const [label,store]of [['unavailable',storage(null,{fail:true})],['invalid',storage({version:999})]]){
 const e=editor(store);await e.settled();assert.ok(e.d.querySelector('#startup-dialog').open);assert.ok(e.d.querySelector('#startup-restore').disabled);assert.equal(e.d.querySelector('#startup-new').disabled,false);assert.ok(e.d.querySelector('#startup-message').textContent.includes('Не удалось'));
 e.d.querySelector('#startup-new').click();e.run('markChange()');await e.run('autoSave()');assert.equal(store.writes,0);assert.ok(e.d.querySelector('#save-status').textContent.includes('Есть изменения')||e.d.querySelector('#save-status').textContent.includes('недоступно'));e.dom.window.close();
 console.log('✓ '+label+' autosave still permits startup without overwriting saved data');
}
assert.deepEqual(errors,[]);console.log('Startup and autosave checks passed.');
