import test from 'node:test';
import assert from 'node:assert/strict';
import { Neighborhood } from '../public/neighborhood.js';

test('busy courtyards keep each task accessible and membership stays stable across pages', () => {
  const town = new Neighborhood();
  const tasks=Array.from({length:12},(_,i)=>({
    number:i+1,key:'t'+(i+1),state:i===2?'question':i===7?'edit':'completed',
    turn:1,updatedAt:i+1,tools:0
  }));
  const projects=Array.from({length:7},(_,i)=>({key:'p'+(i+1),name:String(i),tasks:i===5?tasks:[]}));
  const data={projects};
  town.update(data,3);
  const front=()=>town.front(town.houses.find(h=>h.name==='5')).map(r=>r.key);
  assert.ok(front().includes('t3'));
  assert.ok(front().includes('t8'));
  for(const resident of tasks){
    assert.ok(town.select(resident.key));
    assert.ok(front().includes(resident.key));
    assert.equal(new Set(front()).size,4);
    assert.ok(town.visible.some(p=>p.key===town.current.house));
  }
  const order=town.houses.map(h=>h.key);
  town.update({...data,projects:[...projects].reverse()},2);
  assert.deepEqual(town.houses.map(h=>h.key),order);
  assert.ok(town.visible.some(p=>p.key===town.current.house));
  assert.equal(town.members.size,12);
  assert.equal(town.pages,4);
});

// Drive the actual browser module with a small DOM, a manual animation clock
// and a simulated local endpoint. No session files, network, or real timers.
let instance = 0;
async function openTown(t, saved = new Map()) {
  const nodes = new Map();
  const doc = {
    getElementById: () => ({querySelector: element}), addEventListener() {},
    createElement: tag=>node(tag), createDocumentFragment:()=>node('fragment')
  };
  function node(key) {
    return {
      key, clientWidth:704, textContent:'', dataset:{}, style:{}, children:[],
      querySelector: element, querySelectorAll:()=>[],
      append(...items){for(const x of items)this.children.push(...(x.key==='fragment'?x.children:[x]));},
      replaceChildren(...items){this.children=[];this.append(...items);},
      showModal(){this.opener=doc.activeElement;this.open=true;},
      close(){this.open=false;this.opener?.focus();},
      focus() { doc.activeElement=this; },
      select() { this.focus(); },
      setAttribute(attr,value){this[attr]=value;},
      addEventListener(type, fn){this[type]=fn;},
      getBoundingClientRect:()=>({width:element('canvas').width,height:272,top:0,left:0}),
      getContext:()=>({
        createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
        putImageData(image){this.frame=image.data;}
      })
    };
  }
  function element(key) {
    if (!nodes.has(key)) nodes.set(key,node(key));
    return nodes.get(key);
  }
  let frame, poll, ms = 0, response = {state:'missing'};
  const win = {
    localStorage: {
      getItem: key => saved.get(key) ?? null,
      setItem: (key,value) => saved.set(key,value),
      removeItem: key => saved.delete(key)
    },
    addEventListener(type, fn) { this[type] = fn; },
    setTimeout(fn) { poll = fn; },
    clearTimeout() {}
  };
  Object.assign(globalThis, {window:win, document:doc, requestAnimationFrame:fn => {frame=fn;}});
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.requestAnimationFrame;
  });
  t.mock.method(globalThis, 'fetch', async () => {
    if (!response) throw new Error('disconnected');
    return {ok:true, json: async () => response};
  });
  await import('../public/town.js?test=' + ++instance);
  const run = frames => { for (let i=0; i<frames; i++) frame(ms += 100); };
  const send = async data => {
    response = data;
    await poll();
    run(2);
  };
  const set = async (state,turn=1) => {
    const task = {key:'t1', number:1, state,turn,tools:2,recent:[],
      startedAt:turn*1000,endedAt:state==='completed'?turn*1000+500:null};
    await send(state ? {...task,scope:'town',projects:[{key:'p1',name:'松林',tasks:[task]}]} : null);
  };
  const key = key => {
    win.keydown({key, preventDefault() {}});
    win.keyup({key});
    run(2);
  };
  return {el:element, win, doc, run, set, send, key};
}

test('multiple houses, independent characters, ticket lifecycle and reconnection', async t => {
  const {el,win,run,set,send,key,doc} = await openTown(t);
  const map=el('.world'), hud=el('#signal'), book=el('#book'), entries=el('.entries');
  const talk=el('.talk'), command=el('.command'), paw=el('.paw');
  const visitFox=()=>{
    map.click({detail:1,clientX:132,clientY:232});
    run(30);
    assert.equal(talk.hidden,false);
    assert.equal(paw.hidden,false);
  };
  const resident=(id,state='working')=>({key:'t'+id,number:id,aliasKey:'stable-'+id,state,tools:2,turn:1,
    startedAt:1000*id,recent:[],endedAt:state==='completed'?id*1000+700:null});
  const projects=[
    {key:'p1',name:'松林',tasks:[resident(1),resident(2,'completed')]},
    {key:'p2',name:'海岸',tasks:[resident(3,'question')]},
    {key:'p3',name:'雨天',tasks:[resident(4,'edit')]},
    {key:'p4',name:'城堡',tasks:[resident(5,'terminal')]}
  ];
  const many={scope:'town',key:'t1',state:'working',projects};
  await send(many);
  assert.equal(el('#counts').textContent,'4 项目 · 5 任务');
  assert.equal(el('#state').textContent,'1 等回复');
  const signs=el('.nameplates');
  assert.equal(signs.children.length,3);
  assert.equal(signs.children[0].children[1].textContent,'2');
  assert.equal(el('.page').textContent,'1 / 2');
  hud.click();
  assert.equal(book.open,true);
  const inBook=()=>entries.children.filter(e=>e.className==='entry').map(e=>e.children[0]);
  assert.equal(inBook().length,5);
  const original=inBook()[0];
  projects[0].tasks[0].state='tool';
  await send(many);
  assert.equal(inBook()[0],original);
  assert.equal(original.children[2].children[0].textContent,'调用工具');
  assert.equal(new Set(inBook().map(row=>row.dataset.task)).size,5);
  inBook().at(-1).click();
  assert.equal(el('.page').textContent,'2 / 2');
  assert.match(el('.speaker').textContent,/城堡/);
  assert.equal(book.open,false);
  key('Escape');
  el('.prev').click();
  signs.children[0].click();
  assert.equal(inBook().length,2);
  inBook()[1].click();
  assert.match(el('.speaker').textContent,/松林 · 任务 02/);
  assert.equal(el('.ticket').hidden,false);
  projects[0].tasks[0]=resident(1,'terminal');
  await send(many);
  assert.match(el('.line').textContent,/已完成/);
  assert.equal(el('.ticket').hidden,false);
  el('.ticket').click();
  projects[0].tasks[1]=resident(2,'working');
  projects[1].tasks[0]=resident(3,'completed');
  await send(many);
  run(26);
  assert.equal(talk.hidden,true);
  projects[0].tasks[1]=resident(2,'completed');
  await send(many);
  signs.children[0].click();
  inBook()[1].click();
  el('.ticket').click();
  run(28);
  assert.equal(paw.hidden,false);
  paw.click();
  await send(many);
  run(64);
  assert.equal(command.textContent,'发车');
  projects[0].tasks[1]=resident(2,'working');
  await send(many);
  assert.equal(command.hidden,true);
  map.clientWidth=360;
  win.resize();
  assert.equal(signs.children.length,2);
  assert.equal(el('canvas').width,352);
  map.clientWidth=704;
  win.resize();

  await set('working');
  key('ArrowLeft');
  assert.equal(doc.activeElement,map);
  map.click({detail:0});
  run(26);
  assert.equal(talk.hidden,false);
  assert.match(el('.line').textContent,/工作中/);
  await set('question');
  assert.match(el('.line').textContent,/回到 Codex/);
  assert.equal(paw.hidden,true);
  key('Escape');

  await set('completed');
  visitFox();
  await set('working',2);
  assert.equal(talk.hidden,true);
  assert.equal(doc.activeElement,map);
  await set('completed',2);
  visitFox();
  paw.click();
  run(64);
  assert.equal(command.textContent,'发车');
  await set('working',3);
  assert.equal(command.hidden,true);
  await set('completed',3);
  visitFox();
  el('.moon').click();
  run(64);
  command.click();
  run(8);
  await set('working',4);
  run(40);
  assert.equal(command.hidden,true);

  await set('completed',4);
  visitFox();
  paw.click();
  run(64);
  command.click();
  run(40);
  assert.equal(command.textContent,'再逛一圈');
  command.click();
  await set(null);
  assert.equal(el('#state').textContent,'连接断开');
  await set('working',5);
  assert.equal(el('#state').textContent,'1 进行中');
  assert.equal(command.hidden,true);
});

const taskFor = (n, aliasKey) => ({
  key:'t'+n, number:n, aliasKey, state:'completed', turn:1, tools:2, startedAt:1000, endedAt:2000,
  recent:[{turn:1,state:'completed',at:2000,duration:1000,tools:2}]
});
const townWith = (...tasks) => ({key:'t1',projects:[{key:'p1', name:'松林', tasks}]});

test('aliases update the book, house, mailbox and dialogue without changing the ticket', async t => {
  const saved = new Map();
  const {el,send,run,key} = await openTown(t,saved);
  const data = townWith(taskFor(1,'first'),taskFor(2,'second'));
  const entries = () => el('.entries').children.filter(e=>e.className==='entry');
  const title = i => entries()[i].children[0].children[1].children[0];
  const input = el('input'), editor = el('#alias-editor');
  await send(data);
  el('#signal').click();
  entries()[1].children[1].click();
  assert.equal(editor.open,true);
  assert.equal(el('.alias-task').textContent,'松林 · 任务 02');
  input.value = '  修复\u202e地图 🌱  ';
  input.input();
  await send(data);
  assert.equal(input.value,'  修复\u202e地图 🌱  ');
  el('form').submit({preventDefault(){}});
  assert.equal(editor.open,false);
  assert.equal(el('#book').open,true);
  assert.equal(saved.size,1);
  assert.equal(title(0).textContent,'任务 01');
  assert.equal(title(1).textContent,'修复地图 🌱');
  assert.equal(title(1).children[0].textContent,'任务 02');
  entries()[1].children[0].click();
  assert.match(el('.speaker').textContent,/松林 · 修复地图 🌱 · 任务 02/);
  assert.equal(el('.rename').textContent,'修改别名');
  el('.rename').click();
  assert.equal(input.value,'修复地图 🌱');
  input.value = '<重绘>';
  key('Escape');
  assert.equal(el('.talk').hidden,false);
  el('.cancel-alias').click();
  el('.rename').click();
  assert.equal(input.value,'修复地图 🌱');
  input.value = '<重绘>';
  el('form').submit({preventDefault(){}});
  assert.match(el('.speaker').textContent,/<重绘> · 任务 02/);
  assert.equal(el('.ticket').hidden,false);
  el('.ticket').click();
  run(30);
  assert.equal(el('.paw').hidden,false);
  assert.match(el('.speaker').textContent,/<重绘> · 任务 02 · 检票员/);
  el('.mail').click();
  const recent = el('.entries').children;
  assert.equal(recent[1].children[1].children[0].textContent,'松林 · <重绘>');
  assert.equal(recent[1].children.length,3);
  el('.close-book').click();
  el('.nameplates').children[0].click();
  assert.equal(title(1).textContent,'<重绘>');
  entries()[1].children[1].click();
  el('.reset-alias').click();
  assert.equal(title(1).textContent,'任务 02');
  assert.equal(saved.size,0);
});

test('alias editing targets the original conversation even when the server reuses a key', async t => {
  const saved = new Map([['agenttown.alias.v1.first','修桥']]);
  const {el,send,win} = await openTown(t,saved);
  const entries = () => el('.entries').children.filter(e=>e.className==='entry');
  const title = i => entries()[i].children[0].children[1].children[0].textContent;
  await send(townWith(taskFor(1,'first')));
  el('#signal').click();
  assert.equal(title(0),'修桥');
  entries()[0].children[1].click();
  el('input').value = '造船';
  await send(null);
  await send(townWith(taskFor(1,'second'),taskFor(2,'first')));
  el('form').submit({preventDefault(){}});
  assert.equal(title(0),'任务 01');
  assert.equal(title(1),'造船');
  const key = 'agenttown.alias.v1.second';
  saved.set(key,'造船');
  win.storage({key});
  assert.equal(title(0),'造船');
  assert.equal(title(1),'造船');
  entries()[0].children[1].click();
  el('input').value = '  ';
  el('form').submit({preventDefault(){}});
  assert.equal(title(0),'任务 01');
  assert.equal(title(1),'造船');
  saved.clear();
  win.storage({key:null});
  assert.equal(title(1),'任务 02');
});

test('alias validation and storage failures preserve the draft and existing name', async t => {
  const saved = new Map([['agenttown.alias.v1.first','修桥']]);
  const {el,send,win} = await openTown(t,saved);
  const data = townWith(taskFor(1,'first'));
  await send(data);
  el('.nameplates').children[0].click();
  el('.entries').children[0].children[0].click();
  el('.rename').click();
  const input = el('input'), submit = () => el('form').submit({preventDefault(){}});
  input.value = '🌱'.repeat(21);
  submit();
  assert.equal(el('#alias-editor').open,true);
  assert.match(el('.alias-error').textContent,/20/);
  input.value = '🌱'.repeat(20);
  input.input();
  assert.equal(el('.alias-error').textContent,'');
  Object.defineProperty(win,'localStorage',{get(){throw new Error('disabled');}});
  submit();
  assert.match(el('.alias-error').textContent,/保存失败/);
  assert.equal(el('#alias-editor').open,true);
  assert.equal(input.value,'🌱'.repeat(20));
  assert.equal(saved.get('agenttown.alias.v1.first'),'修桥');
  el('.cancel-alias').click();
  await send(data);
  assert.match(el('.speaker').textContent,/修桥/);
  win.storage({key:null});
  assert.match(el('.speaker').textContent,/松林 · 任务 01/);
});
