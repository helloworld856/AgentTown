import { createHash } from 'node:crypto';
import { open, readdir } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

// Keep only a small, fixed vocabulary. Do not include prompts, arguments, paths,
// generated text, provider IDs or raw events in any public result.
const toolTypes = new Map([
  ['exec_command', 'terminal'], ['shell_command', 'terminal'], ['shell', 'terminal'],
  ['apply_patch', 'edit'], ['web_search', 'search'], ['view_image', 'inspect'],
  ['request_user_input', 'question'], ['request_user_input_async', 'question']
]);
const starts = new Set(['task_started', 'turn_started']);
const ends = new Set(['task_complete', 'turn_complete', 'turn_completed']);
const aborts = new Set(['turn_aborted', 'task_aborted', 'turn_cancelled', 'turn_canceled']);
const failures = new Set(['task_failed', 'turn_failed', 'error']);
const activeTimeout = 15 * 60 * 1000;

// Tool and item events can carry their own status while the turn continues.
// Only a turn-level end event can authorize the ticket interaction.
function turnResult({type, status}) {
  if (aborts.has(type)) return 'interrupted';
  if (failures.has(type)) return 'failed';
  if (!ends.has(type)) return;
  if (['interrupted', 'aborted', 'cancelled', 'canceled'].includes(status)) return 'interrupted';
  if (status === 'failed' || status === 'error') return 'failed';
  if (status == null || ['success', 'succeeded', 'completed'].includes(status)) return 'completed';
}

export class TurnLog {
  #id;
  #seenCalls = new Set();
  #calls = new Map();
  #questionNumber = 0;
  #state = 'idle';
  #start = null;
  #last = null;
  #end = null;
  #turn = 0;
  #history = [];

  record(event) {
    const time = Date.parse(event?.timestamp);
    const p = event?.payload;
    if (!Number.isFinite(time) || !p || typeof p.type !== 'string') return;
    if (this.#start !== null && time < this.#start) return;

    if (event.type === 'event_msg' && starts.has(p.type)) {
      if (p.turn_id ? this.#id === p.turn_id : time === this.#start) return;
      this.#id = p.turn_id;
      this.#start = this.#last = time;
      this.#end = null;
      this.#state = 'working';
      this.#seenCalls.clear();
      this.#questionNumber = 0;
      this.#turn++;
      this.#calls.clear();
      return;
    }
    if (this.#state !== 'working' || (this.#id && p.turn_id && p.turn_id !== this.#id)) return;

    // Async prompts get an immediate tool acknowledgement. Only a later user
    // message in this turn answers them. Never inspect the message contents.
    if ((event.type === 'event_msg' && p.type === 'user_message') ||
        (event.type === 'response_item' && p.type === 'message' && p.role === 'user')) {
      for (const [id,call] of this.#calls) {
        if (call.asyncQuestion && call.at <= time) this.#calls.delete(id);
      }
      this.#last = Math.max(time, this.#last);
      return;
    }
    if (event.type === 'event_msg') {
      const result = turnResult(p);
      if (!result && p.type !== 'item_completed' && p.type !== 'token_count') return;
      this.#last = Math.max(time, this.#last);
      if (!result) return;
      this.#state = result;
      this.#end = time;
      this.#calls.clear();
      this.#history.unshift({ turn: this.#turn, state: result, at: time,
        duration: time - this.#start, tools: this.#seenCalls.size });
      this.#history.length = Math.min(3, this.#history.length);
    } else if (event.type === 'response_item') {
      this.#last = Math.max(time, this.#last);
      if (p.type === 'function_call' || p.type === 'custom_tool_call') {
        if (!p.call_id || this.#seenCalls.has(p.call_id)) return;
        this.#seenCalls.add(p.call_id);
        const kind = toolTypes.get(p.name) || 'tool';
        const call = {kind, at:time};
        if (kind === 'question') {
          call.number = ++this.#questionNumber;
          call.asyncQuestion = p.name === 'request_user_input_async';
        }
        this.#calls.set(p.call_id, call);
      } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
        if (!this.#calls.get(p.call_id)?.asyncQuestion) this.#calls.delete(p.call_id);
      }
    }
  }

  snapshot(now = Date.now()) {
    let state = this.#state, questions;
    if (state === 'working') {
      const tasks = Array.from(this.#calls.values());
      questions = tasks.filter(call => call.kind === 'question');
      if (questions.length) state = 'question';
      else if (now - this.#last > activeTimeout) state = 'stale';
      else state = tasks.at(-1)?.kind || 'working';
    }
    return { state, turn: this.#turn, tools: this.#seenCalls.size, startedAt: this.#start,
      // Show the longest wait, but only signal a new *outstanding* question.
      ...(questions?.length && {questionAt:questions[0].at, questionNumber:questions.at(-1).number}),
      updatedAt: this.#last, endedAt: this.#end, recent: this.#history.slice() };
  }
}

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const filename = /^rollout-.*?([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\.jsonl$/i;
const limit = 16 * 1024 * 1024;

function canonical(dir) {
  const path = resolve(dir);
  return process.platform === 'win32' ? path.replace(/^\\\\\?\\/, '').toLowerCase() : path;
}

// Iterate only through sessions/YYYY/MM/DD. Never follow links found in the tree.
async function* files(dir, level = 0) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const item of entries.reverse()) {
    if (level < 3 && item.isDirectory() && (level ? /^\d{2}$/ : /^\d{4}$/).test(item.name)) {
      yield* files(join(dir, item.name), level + 1);
    } else if (item.isFile()) {
      const id = filename.exec(item.name)?.[1];
      if (id) yield { id, path: join(dir, item.name) };
    }
  }
}

async function sessionHeader(path, currentFile) {
  // Only the header of a candidate is needed to compare its working directory.
  const handle = currentFile ?? await open(path, 'r');
  try {
    const buffer = Buffer.allocUnsafe(8192);
    let parts = '';
    const decoder = new TextDecoder();
    for (let n = 0; n < 128; n++) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) return null;
      const chunk = buffer.subarray(0, bytesRead);
      const end = chunk.indexOf(10);
      parts += decoder.decode(end < 0 ? chunk : chunk.subarray(0, end), { stream: end < 0 });
      if (end < 0) continue;
      const header = JSON.parse(parts);
      const meta = header?.payload;
      if (header.type !== 'session_meta' || typeof meta?.cwd !== 'string' || !meta.cwd.trim()) return false;
      return {cwd: meta.cwd, project: canonical(meta.cwd),
        subagent: meta.source === 'subagent' || Boolean(meta.source?.subagent)};
    }
    return false;
  } finally {
    if (!currentFile) await handle.close();
  }
}

export class RolloutReader {
  #file;
  #project;
  #inode;
  #offset = 0;
  #partial = Buffer.alloc(0);
  #skipping = false;
  #log = new TurnLog();

  constructor(file, project) {
    this.#file = file;
    this.#project = project;
  }

  #consume(buf, end) {
    if (this.#partial.length + buf.length > limit) this.#skipping = true;
    if (!this.#skipping) {
      const row = this.#partial.length ? Buffer.concat([this.#partial, buf]) : buf;
      if (!end) this.#partial = Buffer.from(row);
      else if (row.length) {
        try { this.#log.record(JSON.parse(row.toString('utf8'))); }
        catch (error) { if (!(error instanceof SyntaxError)) throw error; }
      }
    }
    if (end || this.#skipping) this.#partial = Buffer.alloc(0);
    if (end) this.#skipping = false;
  }

  async read() {
    const handle = await open(this.#file, 'r');
    try {
      const info = await handle.stat();
      if (info.ino !== this.#inode || info.size < this.#offset) {
        // A replaced or truncated file may no longer belong to the project.
        // Check the very same file handle before consuming any turn events.
        if (this.#project) {
          const info = await sessionHeader(this.#file, handle);
          if (info?.project !== this.#project || info.subagent) return null;
        }
        this.#log = new TurnLog();
        this.#partial = Buffer.alloc(0);
        this.#skipping = false;
        this.#offset = 0;
        this.#inode = info.ino;
      }
      // A writer can be halfway through a multi-byte character or JSON object.
      // Only parse newline-terminated events, and never read beyond this snapshot.
      if (info.size > this.#offset) {
        const buffer = Buffer.allocUnsafe(256 * 1024);
        while (this.#offset < info.size) {
          const size = Math.min(buffer.length, info.size - this.#offset);
          const { bytesRead } = await handle.read(buffer, 0, size, this.#offset);
          if (!bytesRead) break;
          const chunk = buffer.subarray(0, bytesRead);
          let start = 0;
          while (start < chunk.length) {
            const end = chunk.indexOf(10, start);
            if (end < 0) { this.#consume(chunk.subarray(start), false); break; }
            this.#consume(chunk.subarray(start, end), true);
            start = end + 1;
          }
          this.#offset += bytesRead;
        }
      }
      return this.#log.snapshot();
    } finally {
      await handle.close();
    }
  }
}

// Only alias lookup needs a stable key across restarts and different scopes.
// Keep the real session ID private and the map's short keys server-local.
function aliasKey(id) {
  return createHash('sha256').update('AgentTown/alias/v1\0' + id).digest('base64url').slice(0, 22);
}

function shortName(dir) {
  const name = basename(resolve(dir)).split('\\').pop();
  return name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 96) || '根目录';
}

export class CodexFeed {
  #root;
  #filter;
  #pin;
  #preferred;
  #projects = new Map();
  #tasks = new Map();
  #records = new Map();
  #ignored = new Set();
  #discoverAfter = 0;
  #running;
  #partial = false;

  constructor({ home, project, projects = project ? [project] : [], thread, preferredThread }) {
    if (thread && !uuid.test(thread)) throw new Error('会话 ID 格式不正确');
    this.#root = join(home, 'sessions');
    this.#pin = thread?.toLowerCase();
    this.#preferred = this.#pin || preferredThread?.toLowerCase();
    this.#filter = new Set(projects.map(canonical));
    if (!thread) for (const dir of projects) this.#house(dir);
  }

  #house(dir) {
    const path = canonical(dir);
    if (!this.#projects.has(path)) {
      const base = shortName(dir);
      const labels = new Set(Array.from(this.#projects.values(), p => p.name));
      let name = base, n = 1;
      while (labels.has(name)) name = base + ' · ' + (++n);
      this.#projects.set(path, { key: 'p' + (this.#projects.size + 1), name, count: 0 });
    }
    return this.#projects.get(path);
  }

  async #discover() {
    const found = new Set();
    this.#partial = false;
    try {
      for await (const {id: rawId, path} of files(this.#root)) {
        const id = rawId.toLowerCase();
        if (this.#pin && this.#pin !== id || found.has(id) || this.#ignored.has(path)) continue;
        const existing = this.#records.get(id);
        if (existing?.path === path) {
          found.add(id);
          continue;
        }
        try {
          const info = await sessionHeader(path);
          if (info === null) continue; // Header still being written.
          if (info?.subagent || (!this.#pin && (!info || this.#filter.size && !this.#filter.has(info.project)))) {
            this.#ignored.add(path);
            continue;
          }
          const dir = info?.cwd || '指定对话';
          const project = this.#house(dir);
          const identity = project.key + '/' + id;
          if (!this.#tasks.has(identity)) {
            this.#tasks.set(identity, {
              key: 't' + (this.#tasks.size + 1), number: ++project.count, aliasKey: aliasKey(id)
            });
          }
          this.#records.set(id, {id, path, project, task: this.#tasks.get(identity),
            reader: new RolloutReader(path, info?.project)});
          found.add(id);
        } catch (err) {
          if (err.code !== 'ENOENT') this.#partial = true;
        }
      }
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    for (const id of this.#records.keys()) if (!found.has(id)) this.#records.delete(id);
    this.#discoverAfter = Date.now() + 3000;
  }

  async #read() {
    const scope = this.#pin ? 'thread' : this.#filter.size ? 'project' : 'town';
    const groups = new Map();
    const group = project => {
      const {key, name} = project;
      if (!groups.has(key)) groups.set(key, {key, name, tasks: []});
      return groups.get(key);
    };
    if (!this.#pin) for (const dir of this.#filter) group(this.#projects.get(dir));
    const refresh = Date.now() >= this.#discoverAfter;
    if (refresh) {
      try { await this.#discover(); }
      catch { return {scope, state:'unavailable', projects:[]}; }
    }
    let partial = this.#partial;
    let selected, preferred;
    const now = Date.now();
    let indexing = false;
    // Read each file incrementally. Revisit quiet, finished logs on discovery
    // ticks in busy installations; polling should not reparse years of work.
    for (const entry of this.#records.values()) {
      const {id, project, reader, task} = entry;
      let status = entry.status;
      try {
        if (!status && Date.now() - now > 1100 && id !== this.#preferred) {
          indexing = true;
          continue;
        }
        if (!status || refresh || !status.endedAt || id === this.#preferred || this.#records.size < 30) {
          entry.status = status = await reader.read();
        }
      } catch (err) {
        if (err.code !== 'ENOENT') partial = true;
        status = null;
      }
      if (!status) {
        this.#records.delete(id);
        this.#discoverAfter = 0;
        continue;
      }
      const house = group(project);
      if (!status.turn) continue;
      const member = {...task, ...status};
      house.tasks.push(member);
      if (!selected || member.updatedAt > selected.updatedAt) selected = member;
      if (id === this.#preferred) preferred = member;
    }
    const projects = [...groups.values()];
    for (const house of projects) house.tasks.sort((a,b) => a.number - b.number);
    const focus = preferred || selected;
    const state = partial ? 'unavailable' : this.#records.size ? 'idle' : 'missing';
    return {scope, state, ...focus, projects, partial, indexing};
  }

  read() {
    // Two tabs may poll simultaneously. Advance the shared byte cursors once.
    this.#running ??= this.#read().finally(() => { this.#running = null; });
    return this.#running;
  }
}
