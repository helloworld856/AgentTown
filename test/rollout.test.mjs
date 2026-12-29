import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFile, copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CodexFeed, RolloutReader, TurnLog } from '../lib/rollout.mjs';
import { townServer } from '../server.mjs';
import { presentation } from '../public/codex.js';

const at = Date.now() - 30_000;
const event = (n, type, fields = {}, category = 'event_msg') => ({
  timestamp: new Date(at + n * 1000).toISOString(),
  type: category, payload: { type, ...fields }
});
const item = (n, type, fields) => event(n, type, fields, 'response_item');
const started = event(0, 'task_started', { turn_id: 'private-id' });
const completed = event(9, 'task_complete', { turn_id: 'private-id', last_agent_message: 'private-message' });
const call = item(2, 'custom_tool_call', { name: 'apply_patch', call_id: 'private-call', input: 'private-input' });
const output = item(5, 'custom_tool_call_output', { call_id: 'private-call', output: 'private-output' });
const row = obj => JSON.stringify(obj) + '\n';
const id = '11111111-2222-3333-4444-555555555555';

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'leafpost-test-'));
  t.after(async () => {
    assert.ok(home.startsWith(join(tmpdir(), 'leafpost-test-')));
    await rm(home, { recursive: true, force: true });
  });
  const sessions = join(home, 'sessions', '2026', '01', '02');
  await mkdir(sessions, { recursive: true });
  return { home, project: join(home, '青芽 镇'), file: join(sessions, 'rollout-test-' + id + '.jsonl') };
}

test('track tools by call ID without exposing private data', () => {
  const log = new TurnLog();
  log.record(started);
  log.record(started);
  assert.equal(log.snapshot().turn, 1);
  log.record(call);
  log.record(item(3, 'function_call', { call_id: 'private-run', name: 'exec_command', arguments: 'private-args' }));
  assert.equal(log.snapshot().state, 'terminal');
  log.record(item(4, 'function_call_output', {call_id: 'private-run'}));
  assert.equal(log.snapshot().state, 'edit');
  log.record(output);
  assert.equal(log.snapshot().state, 'working');
  log.record(event(6, 'task_complete', { turn_id: 'other' }));
  assert.equal(log.snapshot().state, 'working');
  log.record(completed);
  log.record(completed);
  const status = log.snapshot();
  assert.equal(status.state, 'completed');
  assert.equal(status.tools, 2);
  assert.equal(status.recent.length, 1);
  assert.equal(status.recent[0].duration, 9000);
  assert.doesNotMatch(JSON.stringify(status), /private/);
});

test('tool failures do not close the turn while Codex is still working', () => {
  const log = new TurnLog();
  log.record(started);
  log.record(call);
  log.record(event(3, 'exec_command_end', {status:'failed'}));
  log.record(event(4, 'item_completed', {status:'interrupted'}));
  log.record(output);
  assert.equal(log.snapshot().state, 'working');
  assert.deepEqual(log.snapshot().recent, []);
  log.record(completed);
  assert.equal(presentation(log.snapshot()).ready, true);
  assert.equal(log.snapshot().recent.length, 1);
});

test('a non-successful turn-end status never unlocks the bus', () => {
  for (const [status, expected] of [['failed','failed'], ['cancelled','interrupted'],
    ['interrupted','interrupted'], ['aborted','interrupted'], ['unknown','working']]) {
    const log = new TurnLog();
    log.record(started);
    log.record(event(2, 'turn_completed', {status}));
    assert.equal(log.snapshot().state, expected);
    assert.equal(presentation(log.snapshot()).ready, false);
  }
});

test('late and duplicate calls and turn starts do not change current progress', () => {
  const log = new TurnLog();
  for (const entry of [started, call, output, call]) log.record(entry);
  assert.equal(log.snapshot().tools, 1);
  assert.equal(log.snapshot().state, 'working');
  log.record(completed);
  log.record(event(11,'task_started',{turn_id:'second'}));
  log.record(item(12,'function_call',{call_id:'active',name:'exec_command'}));
  log.record(started);
  log.record(completed);
  log.record(item(13,'function_call_output',{turn_id:'private-id',call_id:'active'}));
  assert.equal(log.snapshot().turn, 2);
  assert.equal(log.snapshot().state, 'terminal');
  assert.equal(log.snapshot().recent.length, 1);
});

test('only a completed turn unlocks the bus, even after a quiet period', () => {
  for (const [kind, expected] of [['turn_aborted', 'interrupted'], ['task_failed', 'failed'], ['task_complete', 'completed']]) {
    const log = new TurnLog();
    log.record(started);
    assert.equal(log.snapshot(at + 16 * 60_000).state, 'stale');
    log.record(event(7, kind));
    assert.equal(log.snapshot().state, expected);
    assert.equal(presentation(log.snapshot()).ready, kind === 'task_complete');
    log.record(event(10, 'task_started', {turn_id:'new'}));
    assert.equal(log.snapshot().tools, 0);
    assert.equal(presentation(log.snapshot()).ready, false);
  }
  for (const state of ['missing', 'offline', 'unavailable', 'idle', 'unknown']) {
    assert.equal(presentation({ state }).ready, false);
  }
});

test('a pending user question clears on its matching reply', () => {
  const log = new TurnLog();
  log.record(started);
  log.record(item(2, 'function_call', {call_id:'ask', name:'request_user_input'}));
  assert.equal(log.snapshot().state, 'question');
  log.record(item(3, 'function_call_output', {call_id:'ask'}));
  assert.equal(log.snapshot().state, 'working');
});

test('question time and sequence identify new requests without exposing their contents', () => {
  const log = new TurnLog();
  const ask = (n,id) => item(n,'function_call',{call_id:id,name:'request_user_input',arguments:'private-question'});
  const answer = (n,id) => item(n,'function_call_output',{call_id:id,output:'private-answer'});
  log.record(started);
  log.record(ask(1,'private-1'));
  log.record(ask(2,'private-1'));
  log.record(call);
  log.record(event(3,'token_count'));
  assert.equal(log.snapshot().questionAt,at+1000);
  assert.equal(log.snapshot().questionNumber,1);
  assert.doesNotMatch(JSON.stringify(log.snapshot()),/private/);
  log.record(ask(4,'private-2'));
  assert.equal(log.snapshot().questionNumber,2);
  log.record(answer(5,'private-1'));
  assert.equal(log.snapshot().questionAt,at+4000);
  assert.equal(log.snapshot().questionNumber,2);
  log.record(answer(6,'private-2'));
  assert.equal(log.snapshot().state,'edit');
  assert.equal(log.snapshot().questionAt,undefined);
  log.record(ask(7,'private-3'));
  assert.equal(log.snapshot().questionNumber,3);
  log.record(completed);
  assert.equal(log.snapshot().questionNumber,undefined);
  log.record(event(10,'task_started',{turn_id:'next'}));
  log.record(ask(11,'private-4'));
  assert.equal(log.snapshot().questionNumber,1);
  log.record(event(12,'turn_aborted'));
  assert.equal(log.snapshot().questionAt,undefined);
});

test('an async question waits for a later user message, not the immediate tool acknowledgement', () => {
  for (const reply of [item(6,'message',{role:'user'}),event(6,'user_message')]) {
    const log = new TurnLog();
    log.record(started);
    log.record(item(1,'function_call',{call_id:'q',name:'request_user_input_async'}));
    log.record(item(2,'function_call_output',{call_id:'q'}));
    log.record(item(3,'message',{role:'assistant'}));
    log.record(event(4,'user_message',{turn_id:'old'}));
    assert.equal(log.snapshot().state,'question');
    assert.equal(log.snapshot().questionAt,at+1000);
    log.record(reply);
    assert.equal(log.snapshot().state,'working');
    log.record(item(7,'function_call',{call_id:'other',name:'request_user_input'}));
    log.record(event(8,'user_message'));
    assert.equal(log.snapshot().state,'question');
  }
});

test('a second question answered between polls leaves the older reminder unchanged', () => {
  const log = new TurnLog();
  log.record(started);
  log.record(item(1,'function_call',{call_id:'first',name:'request_user_input'}));
  const first=log.snapshot();
  log.record(item(2,'custom_tool_call',{call_id:'short',name:'request_user_input'}));
  assert.equal(log.snapshot().questionNumber,2);
  log.record(item(3,'custom_tool_call_output',{call_id:'short'}));
  assert.equal(log.snapshot().questionNumber,first.questionNumber);
  assert.equal(log.snapshot().questionAt,first.questionAt);
});

test('incremental reads handle split UTF-8, damaged records and truncation', async t => {
  const {file} = await fixture(t);
  const reader = new RolloutReader(file);
  const bytes = Buffer.from(row(item(5, 'custom_tool_call_output', {call_id:'private-call', output:'松树'})));
  const cut = bytes.indexOf('树') + 1;
  await writeFile(file, row(started) + row(call));
  await appendFile(file, bytes.subarray(0, cut));
  assert.equal((await reader.read()).state, 'edit');
  assert.equal((await reader.read()).tools, 1);
  await appendFile(file, bytes.subarray(cut));
  assert.equal((await reader.read()).state, 'working');
  await appendFile(file, 'bad-line\n' + row(completed));
  assert.equal((await reader.read()).state, 'completed');
  await writeFile(file, row(started));
  assert.equal((await reader.read()).tools, 0);
  assert.deepEqual((await reader.read()).recent, []);
});

test('project discovery ignores other workspaces and supports non-ASCII paths', async t => {
  const {home, project, file} = await fixture(t);
  const meta = cwd => row({ type: 'session_meta', payload: { cwd } });
  await writeFile(file, meta(project) + row(started));
  await writeFile(file.replace(id, id.replace('1111', 'ffff')), meta(home) + row(started) + row(completed));
  const feed = new CodexFeed({ home, project });
  const [first, second] = await Promise.all([feed.read(), feed.read()]);
  assert.equal(first.state, 'working');
  assert.equal(first.turn, 1);
  assert.deepEqual(first, second);
  assert.equal((await new CodexFeed({ home, project: join(project, 'absent') }).read()).state, 'missing');
  await appendFile(file, row(completed));
  assert.equal((await feed.read()).state, 'completed');
});

test('a running town picks up new project sessions and recovers after a file disappears', async t => {
  const {home, project, file} = await fixture(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const feed = new CodexFeed({home, project});
  const meta = row({type:'session_meta', payload:{cwd:project}});
  assert.equal((await feed.read()).state, 'missing');
  await writeFile(file, meta + row(started));
  now += 5000;
  assert.equal((await feed.read()).state, 'working');
  await rm(file);
  assert.equal((await feed.read()).state, 'missing');
  await writeFile(file, row({type:'session_meta', payload:{cwd:home}}) + row(started));
  assert.equal((await feed.read()).state, 'missing');
  const newFile = file.replace(id, id.replace('1111', 'ffff'));
  await writeFile(newFile, meta + row(started) + row(completed));
  now += 5000;
  assert.equal((await feed.read()).state, 'completed');
  await writeFile(newFile, row({type:'session_meta', payload:{cwd:home}}) + row(started));
  assert.equal((await feed.read()).state, 'missing');
});

test('Windows launcher keeps one or more dropped project paths separate', {
  skip: process.platform !== 'win32'
}, async t => {
  const {home, project} = await fixture(t);
  await mkdir(project);
  await copyFile(new URL('../Start-Town.cmd', import.meta.url), join(home,'Start-Town.cmd'));
  // Replace only the temporary copy's server entry point, so no GUI is opened.
  await writeFile(join(home,'server.mjs'), 'console.log(JSON.stringify(process.argv.slice(2)))');
  const args = command => {
    const result = spawnSync(process.env.ComSpec, ['/d','/c',command], {
      cwd: home, encoding:'utf8', windowsHide:true, timeout:5000, windowsVerbatimArguments:true,
      env:{...process.env, TOWN_TEST_PROJECT:project}
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    return JSON.parse(result.stdout.trim());
  };
  assert.deepEqual(args('Start-Town.cmd'), ['--open']);
  const dropped = args('Start-Town.cmd "%TOWN_TEST_PROJECT%"');
  assert.deepEqual(dropped.slice(0,2), ['--open','--project']);
  assert.equal(dropped.length, 3);
  assert.equal(resolve(dropped[2]).toLowerCase(), project.toLowerCase());
  const multiple=args('Start-Town.cmd "%TOWN_TEST_PROJECT%" "%TOWN_TEST_PROJECT%\\.."');
  assert.deepEqual(multiple.slice(0,2),['--open','--']);
  assert.equal(multiple.length,4);
  assert.deepEqual(multiple.slice(2).map(dir=>resolve(dir).toLowerCase()),
    [project.toLowerCase(),home.toLowerCase()]);
});

test('pinning a conversation never falls back to another thread', async t => {
  const {home, project, file} = await fixture(t);
  await writeFile(file, row(started) + row(completed));
  const pinned = new CodexFeed({home, project, thread:id});
  assert.equal((await pinned.read()).state, 'completed');
  const absent = new CodexFeed({home, project, thread:id.replace('1111', 'ffff')});
  assert.equal((await absent.read()).state, 'missing');
  await rm(file);
  assert.equal((await pinned.read()).state, 'missing');
  await writeFile(file, row(started));
  assert.equal((await pinned.read()).state, 'working');
  assert.deepEqual((await pinned.read()).recent, []);
});

test('the mailbox shows at most three turns, most recent first', () => {
  const log = new TurnLog();
  for (let i = 1; i <= 6; i++) {
    log.record(event(i, 'task_started', { turn_id: String(i) }));
    log.record(event(i + 1, 'task_complete'));
  }
  const status = log.snapshot();
  assert.deepEqual(status.recent.map(r=>r.turn), [6, 5, 4]);
  assert.equal(presentation(status).timer, '00:01');
  assert.equal(presentation(status).post.say.split('\n').length, 3);
});

test('local-only HTTP handler rejects foreign origins, writes and non-public paths', async () => {
  const server = townServer({read: async () => ({state:'idle'})});
  const request = (url, headers={}, method='GET') => new Promise(resolve => {
    server.emit('request', {
      url, method, headers: {host:'127.0.0.1:43177', ...headers}, socket: {localPort:43177}
    }, {
      setHeader() {}, writeHead(status) { this.status = status; return this; },
      end(body) { resolve({status:this.status, body}); }
    });
  });
  const api = '/api/status';
  const guard = {'x-agent-town':'1'};
  assert.equal((await request(api)).status, 403);
  assert.equal((await request(api, {...guard, host:'example.org'})).status, 403);
  assert.equal((await request(api, {...guard, origin:'https://example.org'})).status, 403);
  assert.equal((await request(api, guard, 'POST')).status, 405);
  assert.equal((await request('/../lib/rollout.mjs')).status, 404);
  assert.deepEqual(JSON.parse((await request(api, guard)).body), {state:'idle'});
  for (const file of ['/', '/town.css', '/town.js', '/codex.js', '/neighborhood.js', '/aliases.js', '/reminders.js', '/pencil.svg', '/leaf.svg']) {
    assert.equal((await request(file)).status, 200);
  }
});

test('alias keys follow a conversation across turns, renumbering and scope changes', async t => {
  const {home, project, file} = await fixture(t);
  const meta = row({type:'session_meta', payload:{cwd:project}});
  await writeFile(file, meta + row(started) + row(completed));
  const feed = new CodexFeed({home, project});
  const original = (await feed.read()).projects[0].tasks[0];
  assert.match(original.aliasKey, /^[A-Za-z0-9_-]{22}$/);
  await appendFile(file, row(event(12, 'task_started', {turn_id:'next'})));
  const resumed = (await feed.read()).projects[0].tasks[0];
  assert.equal(resumed.turn, 2);
  assert.equal(resumed.aliasKey, original.aliasKey);

  // A newer file sorts first, taking the original task's old number and key.
  const other = id.replace('1111', 'ffff');
  await writeFile(file.replace(id,other), meta + row(started));
  const result = await new CodexFeed({home}).read();
  const [newer, older] = result.projects[0].tasks;
  assert.equal(newer.key, original.key);
  assert.equal(newer.number, original.number);
  assert.notEqual(newer.aliasKey, original.aliasKey);
  assert.equal(older.aliasKey, original.aliasKey);
  const pinned = await new CodexFeed({home, thread:id}).read();
  assert.equal(pinned.projects[0].tasks[0].aliasKey, original.aliasKey);
  for (const secret of [id, other, 'leafpost-test-', 'private-']) {
    assert.ok(!JSON.stringify(result).includes(secret));
  }
});

test('one directory has one house; concurrent main threads have independent turns', async t => {
  const {home,project,file}=await fixture(t);
  const other=join(home,'sibling','青芽 镇');
  const pathFor=n=>file.replace(id,id.replace('1111',String(n).repeat(4)));
  const meta=(cwd,source)=>row({type:'session_meta',payload:{cwd,source,id}});
  await writeFile(pathFor(1),meta(project)+row(started)+row(call));
  await writeFile(pathFor(2),meta(project)+row(started)+row(completed));
  await writeFile(pathFor(3),meta(other)+row(started));
  await writeFile(pathFor(4),meta(project,{subagent:{other:'helper'}})+row(started));
  const feed=new CodexFeed({home,preferredThread:id});
  const result=await feed.read();
  assert.equal(result.scope,'town');
  assert.equal(result.projects.length,2);
  assert.equal(new Set(result.projects.map(h=>h.name)).size,2);
  assert.equal(result.projects.flatMap(p=>p.tasks).length,3);
  assert.equal(result.state,'edit');
  const house=result.projects.find(p=>p.tasks.length===2);
  const active=house.tasks.find(task=>task.key===result.key);
  const done=house.tasks.find(task=>task.key!==result.key);
  assert.notEqual(active.number,done.number);
  assert.equal(done.state,'completed');
  assert.equal(active.tools,1);
  const serialized=JSON.stringify(result);
  for(const s of [id, 'sibling', 'leafpost-test-', 'private-', 'helper', '.jsonl']) {
    assert.ok(!serialized.includes(s));
  }
  await appendFile(pathFor(2),row(event(11,'task_started',{turn_id:'follow-up'})));
  await appendFile(pathFor(1),row(output)+row(event(12,'turn_aborted')));
  const same=(await feed.read()).projects.find(p=>p.key===house.key);
  const resumed=same.tasks.find(task=>task.key===done.key);
  assert.equal(resumed.number,done.number);
  assert.equal(resumed.turn,2);
  assert.equal(resumed.state,'working');
  assert.equal(same.tasks.find(task=>task.key===active.key).state,'interrupted');
  assert.equal(same.tasks.length,2);
});

test('new projects appear without renumbering tasks and scoped discovery stays isolated', async t => {
  const {home,project,file}=await fixture(t);
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const other=join(home,'other');
  const vacant=join(home,'waiting');
  const write=(n,cwd)=>writeFile(file.replace(id,id.replace('1111',n.repeat(4))),
    row({type:'session_meta',payload:{cwd}})+row(started));
  await write('1',project);
  const feed=new CodexFeed({home});
  const [first]=(await feed.read()).projects;
  await write('2',other);
  await write('3',project);
  now+=4000;
  const changed=await feed.read();
  assert.equal(changed.projects.length,2);
  const house=changed.projects.find(p=>p.key===first.key);
  assert.equal(house.tasks.length,2);
  assert.deepEqual(house.tasks[0],first.tasks[0]);
  const only=await new CodexFeed({home,projects:[project,project,vacant]}).read();
  assert.equal(only.projects.length,2);
  assert.equal(only.projects[1].tasks.length,0);
  assert.equal(only.projects[0].tasks.length,2);
  assert.ok(!only.projects.some(h=>h.name==='other'));
  const fixed=await new CodexFeed({home,thread:id}).read();
  assert.equal(fixed.scope,'thread');
  assert.equal(fixed.projects.length,1);
  assert.equal(fixed.projects[0].tasks.length,1);
  await rm(file);
  assert.equal((await feed.read()).projects.flatMap(h=>h.tasks).length,2);
});
