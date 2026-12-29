import { presentation } from './codex.js';

const priority = task => task.state === 'question' ? 0 : task.view.busy ? 1 : 2;
const numbered = n => String(n).padStart(2,'0');

// Keep house positions stable when a thread starts a new turn or changes tools.
export class Neighborhood {
  houses = [];
  members = new Map();
  waiting = [];
  selected = null;
  capacity = 3;
  page = 0;
  get pages() { return Math.max(1, Math.ceil(this.houses.length / this.capacity)); }
  get visible() { return this.houses.slice(this.page * this.capacity, (this.page + 1) * this.capacity); }
  get current() { return this.members.get(this.selected); }

  update(data, capacity, aliasFor = () => '') {
    const previous = this.visible[0]?.key;
    const order = new Map(this.houses.map((p,i) => [p.key,i]));
    const members = new Map();
    const houses = (data.projects || []).map(({key,name,tasks}) => {
      const residents = tasks.map(task => {
        const view = presentation(task);
        const title = '任务 ' + numbered(task.number);
        const alias = aliasFor(task.aliasKey);
        const label = alias ? alias + ' · ' + title : title;
        view.bot.name = name + ' · ' + label + ' · 第 ' + task.turn + ' 轮';
        view.fox.name = name + ' · ' + label + ' · 检票员';
        const resident = {...task, title, alias, view, house:key, project:name};
        members.set(task.key,resident);
        return resident;
      });
      return {key,name,residents};
    });
    this.members = members;
    this.waiting = [...members.values()].filter(r => r.state === 'question')
      .sort((a,b) => (a.questionAt ?? a.startedAt) - (b.questionAt ?? b.startedAt));
    if (!this.current) this.selected = members.has(data.key) ? data.key : members.keys().next().value;
    const position = p => order.get(p.key) ?? (!order.size && p.key === this.current?.house ? -1 : order.size);
    this.houses = houses.sort((a,b) => position(a) - position(b));
    const anchor = this.capacity !== capacity && this.visible.some(p => p.key === this.current?.house)
      ? this.current.house : previous;
    this.capacity = capacity;
    const i = this.houses.findIndex(h => h.key === anchor);
    this.page = i === -1 ? Math.min(this.page, this.pages - 1) : Math.floor(i / capacity);
    if (!this.visible.some(p => p.key === this.current?.house)) {
      this.selected = this.visible.find(p=>p.residents.length)?.residents[0].key;
    }
  }

  select(key) {
    const resident = this.members.get(key);
    if (!resident) return false;
    this.selected = key;
    this.page = Math.floor(this.houses.findIndex(p => p.key === resident.house) / this.capacity);
    return true;
  }

  front(house) {
    if (house.residents.length <= 4) return house.residents;
    const ranked = [...house.residents].sort((a,b) => priority(a) - priority(b) || b.updatedAt - a.updatedAt);
    const outside = ranked.slice(0,4);
    if (this.current?.house === house.key && !outside.includes(this.current)) outside[3] = this.current;
    return outside.sort((a,b) => a.number - b.number);
  }

  summary(data) {
    const list = [...this.members.values()];
    const busy = list.filter(t => t.view.busy).length;
    const ask = this.waiting.length;
    const done = list.filter(t => t.view.ready).length;
    const failed = list.filter(t => t.state === 'failed').length;
    const status = data.partial ? '部分未读' : data.indexing ? '载入中' :
      ask ? ask + ' 等回复' : busy ? busy + ' 进行中' : failed ? failed + ' 出错' :
      !list.length ? presentation(data).label : done === list.length ? '已完成' : '暂无活动';
    const tone = data.partial || ask || failed ? 'warn' : busy ? 'busy' :
      done && done === list.length ? 'success' : presentation(data).tone;
    return {status,tone,counts:this.houses.length + ' 项目 · ' + list.length + ' 任务'};
  }
}

const node = (type, style, text) => {
  const element = document.createElement(type);
  element.className = style;
  if (text != null) element.textContent = text;
  return element;
};

// Reuse real robot artwork for the door directory. Long lists scroll inside
// the book, so every resident remains reachable even when the yard is full.
export function directory(town, dialog, portrait, choose, editAlias) {
  let mode = '', signature = '';
  const fields = new Map();
  const title = dialog.querySelector('h2');
  const content = dialog.querySelector('.entries');
  const options = dialog.querySelector('.reply-options');
  const close = dialog.querySelector('.close-book');
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close();
  });
  function render(data) {
    if (!dialog.open) return;
    const all = mode === 'all', mail = mode === 'post', replies = mode === 'replies';
    const houses = all || mail ? town.houses : town.houses.filter(p => p.key === mode);
    const heading = replies ? '回复提醒' : all ? '全镇任务' : mail ? '小镇邮筒 · 最近任务' : houses[0]?.name || '项目已离开';
    options.hidden = !replies;
    if (title.textContent !== heading) title.textContent = heading;
    const elapsed = view => replies ? '已等 ' + view.wait : view.timer;
    const key = JSON.stringify([mode, town.members.size ? null : data.state, data.partial, data.indexing,
      replies ? town.waiting.map(r => [r.key, r.aliasKey, r.project, r.title, r.alias, r.turn, r.questionAt]) :
      houses.map(h => [h.key, h.name, h.residents.map(r =>
        [r.key, r.aliasKey, r.alias, r.turn, r.startedAt, mail ? r.endedAt : null])])]);
    if (key === signature) {
      for (const [id, {timer,label}] of fields) {
        const view = town.members.get(id).view;
        if (timer.textContent !== elapsed(view)) timer.textContent = elapsed(view);
        if (label.textContent !== view.label) {
          label.textContent = view.label;
          label.dataset.tone = view.tone;
        }
      }
      return;
    }
    signature = key;
    fields.clear();
    const scroll = content.scrollTop;
    const focus = document.activeElement?.dataset;
    const rows = document.createDocumentFragment();
    const addTask = (r, recent) => {
      const row = node(recent?'div':'button','resident');
      const pic = node('canvas','portrait');
      portrait(pic,r);
      const description = node('span','identity');
      const state = recent ? presentation({state:recent.state}) : r.view;
      const date = new Date(recent?.at ?? (replies ? r.questionAt : null) ?? r.startedAt);
      const when = date.toDateString() === new Date().toDateString() ? '' :
        (date.getMonth()+1) + '月' + date.getDate() + '日 ';
      const at = when + date.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
      const count = recent?.turn ?? r.turn;
      const main = node('strong','',(recent || replies ? r.project + ' · ' : '') + (r.alias || r.title));
      if (r.alias) main.append(node('span','task-number',r.title));
      const sub = '第 ' + count + ' 轮 · ' + at + (recent?' 结束':replies?' 提问':' 开始');
      description.append(main,node('small','',sub));
      const status = node('span','result');
      const label = node('b','',state.label);
      label.dataset.tone = state.tone;
      const timer = node('time','',recent ? recent.tools+' 次工具调用' : elapsed(state));
      if (!recent) {
        row.type='button';
        fields.set(r.key,{timer,label});
        row.dataset.task = r.key;
        row.addEventListener('click', () => {
          dialog.close();
          choose(r.key);
        });
      }
      status.append(label,timer);
      row.append(pic,description,status);
      if (recent || replies || !r.aliasKey) {
        rows.append(row);
        return;
      }
      const entry = node('div','entry');
      const pencil = node('button','edit-alias');
      pencil.type = 'button';
      pencil.dataset.edit = r.key;
      pencil.title = r.alias ? '修改别名' : '设置别名';
      pencil.setAttribute('aria-label', r.project + ' · ' + r.title + ' · ' + pencil.title);
      pencil.setAttribute('aria-haspopup','dialog');
      pencil.setAttribute('aria-controls','alias-editor');
      pencil.addEventListener('click', () => editAlias(town.members.get(r.key)));
      entry.append(row,pencil);
      rows.append(entry);
    };
    if (data.partial || data.indexing)
      rows.append(node('p','empty',data.partial?'部分会话暂时无法读取，正在重试。':'正在读取其余会话。'));
    if (replies && town.waiting.length) {
      rows.append(node('h3','',town.waiting.length + ' 个任务等你回复'));
      for (const r of town.waiting) addTask(r);
      rows.append(node('p','reply-tip','点任务定位小人，请回到 Codex 回复。'));
    } else if (!town.members.size) rows.append(node('p','empty',presentation(data).bot.say));
    else if (replies) {
      if (!data.indexing && !data.partial) rows.append(node('p','empty','目前没有任务等你回复。'));
    } else if (mail) {
      const recent = [...town.members.values()].flatMap(r => r.recent.map(item => ({r,item})))
        .sort((a,b) => b.item.at - a.item.at).slice(0,12);
      if (!recent.length) rows.append(node('p','empty','第一轮还没有结束。'));
      for (const {r,item} of recent) addTask(r,item);
    } else {
      if (!houses.length) rows.append(node('p','empty','找不到这栋房子的本地会话。'));
      for (const house of houses) {
        if (all) rows.append(node('h3','',house.name + ' · ' + house.residents.length + ' 个任务'));
        if (!house.residents.length) rows.append(node('p','empty','在这个项目中给 Codex 发条消息，小人就会出现。'));
        for (const r of house.residents) addTask(r);
      }
    }
    content.replaceChildren(rows);
    content.scrollTop = scroll;
    if (focus?.task || focus?.edit) {
      const attr = focus.edit ? 'edit' : 'task';
      (content.querySelector('button[data-'+attr+'="'+focus[attr]+'"]') || close).focus({preventScroll:true});
    }
  }
  function open(id,data) {
    mode = id;
    close.setAttribute('aria-label',mode === 'replies' ? '关闭回复提醒' : '关闭任务册');
    signature = '';
    if (!dialog.open) dialog.showModal();
    content.scrollTop = 0;
    render(data);
    close.focus({preventScroll:true});
  }
  return {open,render};
}
