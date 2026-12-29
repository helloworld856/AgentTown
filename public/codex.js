const names = {
  connecting: '正在连接', offline: '连接断开', missing: '暂无会话', unavailable: '无法读取',
  idle: '待命中', working: '工作中', terminal: '执行命令', edit: '修改文件', tool: '调用工具',
  inspect: '查看图片', search: '查找资料', question: '等你回复', stale: '暂无更新',
  completed: '已完成', interrupted: '已中断', failed: '出错了'
};

const running = new Set(['working', 'terminal', 'edit', 'tool', 'inspect', 'search']);
const warnings = new Set(['failed', 'question', 'interrupted', 'offline', 'unavailable', 'stale']);
const pad = n => String(n).padStart(2, '0');

function duration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
}

function clock(ms) {
  const date = new Date(ms);
  return pad(date.getHours()) + ':' + pad(date.getMinutes());
}

// Both the HUD and the character use the same snapshot. Only an explicit end
// event opens the stamp interaction. A quiet or disconnected feed never does.
export function presentation(data, now = Date.now()) {
  const state = Object.hasOwn(names, data.state) ? data.state : 'unavailable';
  const busy = running.has(state);
  const ready = state === 'completed';
  const tone = ready ? 'success' : busy ? 'busy' : warnings.has(state) ? 'warn' : 'quiet';
  const label = names[state];
  const scope = data.scope === 'thread' ? '当前对话' : '当前项目';
  const clockEnd = data.endedAt || (state === 'stale' ? data.updatedAt : now);
  const timer = data.startedAt && clockEnd ? duration(clockEnd - data.startedAt) : '';
  const wait = state === 'question' ? duration(now - (data.questionAt ?? data.startedAt ?? now)) : '';
  const hint = {
    connecting: '正在连接本机的 Codex。',
    missing: data.scope === 'thread' ? '还没找到这条对话的本地记录。请核对会话 ID，我会继续查找。' :
      '在本机的 Codex 里发一条消息，小镇就会自动建好房子，迎来第一个小人。',
    unavailable: '暂时读不到本地会话记录，正在重试。',
    offline: '与本地服务断开了。请检查青芽镇是否在运行，页面会自动重连。',
    idle: '已找到会话，等你在 Codex 里开始下一轮。',
    question: '有问题需要你回答，请回到 Codex 查看。',
    stale: '已超过 15 分钟没有新事件，请回到 Codex 确认进度。',
    failed: '任务出现错误，请回到 Codex 查看。',
    interrupted: '这一轮中断了，我先在店里等你。'
  }[state];
  const details = hint || (label + ' · ' + (ready ? '用时 ' : '已用时 ') + timer +
    ' · 调用工具 ' + data.tools + ' 次');
  const records = (data.recent || []).map(item =>
    clock(item.at) + '　' + names[item.state] + '　' + duration(item.duration) + '　' + item.tools + ' 次工具调用'
  );
  return {
    state, label, tone, timer, wait, busy, ready, start: data.startedAt || null,
    bot: {
      name: 'Codex · ' + scope + (data.turn ? ' · 第 ' + data.turn + ' 轮' : '') + ' · 只读',
      say: details
    },
    fox: {
      name: '青芽镇 · 检票员',
      say: ready ? '这一轮完成了！票根盖哪枚章？' :
        busy ? 'Codex 还在忙。等它收工，就来找我盖章吧。' : '任务完成后，我会在这里给你的车票盖章。'
    },
    post: {
      name: '小镇邮筒 · 最近任务',
      say: records.join('\n') || (data.turn ? '这一轮还没有结束。' : '暂时没有收到任务记录。')
    }
  };
}

export function watchCodex(setStatus) {
  let polling = false, next;
  async function poll() {
    if (polling) return;
    polling = true;
    window.clearTimeout(next);
    let data;
    try {
      const result = await fetch('/api/status', {
        headers: { 'X-Agent-Town': '1' }, cache: 'no-store', signal: AbortSignal.timeout(4500)
      });
      if (!result.ok) throw new Error();
      data = await result.json();
    } catch {
      data = { state: 'offline' };
    } finally {
      polling = false;
      next = window.setTimeout(poll, document.hidden ? 6000 : 1000);
    }
    setStatus(data);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  window.addEventListener('pageshow', poll);
  poll();
}
