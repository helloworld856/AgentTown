const preference = 'agenttown.replies.desktop.v1';

// Stable across polling, tool activity, alias edits and server renumbering.
// Two questions can arrive in the same turn, even between consecutive polls.
function requestMarker(task) {
  const turn = [task.aliasKey || task.key, task.startedAt, task.turn].join('/');
  return [turn, task.questionNumber ?? task.questionAt ?? 1];
}

export function replyReminders(root, openList) {
  const bell = root.querySelector('#reply-bell');
  const badge = root.querySelector('#reply-count');
  const toggle = root.querySelector('#notify-toggle');
  const hint = root.querySelector('#reply-hint');
  const seen = new Map();
  let ready = false, enabled = false, requesting = false, feedback = '';
  let notification, displayed = '';
  let channel;
  try {
    enabled = window.localStorage.getItem(preference) === 'on';
  } catch { /* Allow an in-memory preference when storage is disabled. */ }
  // If the newest of several pending questions is answered first, the
  // remaining older one is still visible but must not trigger another alert.
  function remember(marker) {
    if (!Array.isArray(marker)) return false;
    const [turn, number] = marker;
    if (typeof turn !== 'string' || !Number.isFinite(number) || seen.get(turn) >= number) return false;
    seen.set(turn, number);
    return true;
  }
  // Share only opaque request markers between tabs, never persist a history.
  try {
    if (window.BroadcastChannel) {
      channel = new window.BroadcastChannel('agenttown.replies.v1');
      channel.onmessage = event => {
        if (Array.isArray(event.data)) event.data.forEach(remember);
      };
    }
  } catch { /* The notification tag also coalesces simultaneous alerts. */ }

  function closeNotification() {
    const previous = notification;
    notification = undefined;
    previous?.close();
  }

  function renderOptions() {
    const permission = window.Notification?.permission;
    const active = enabled && permission === 'granted';
    const blocked = permission === 'denied';
    const supported = typeof window.Notification === 'function' && !!window.Notification.requestPermission;
    const label = !supported ? '不支持' : blocked ? '已阻止' : requesting ? '等待授权' : active ? '关闭' : '开启';
    const text = !supported ? '此浏览器不支持桌面通知，仍可在小镇里查看提醒。' :
      blocked ? '浏览器已阻止通知。可在网站设置中允许，镇内提醒仍然可用。' :
      requesting ? '请在浏览器中选择是否允许通知。' :
      feedback || (active ? '已开启。请保持小镇页面打开，通知只显示待回复数量。' :
        '小镇在后台时，有新提问就提醒你。通知只显示待回复数量。');
    toggle.disabled = !supported || blocked || requesting;
    toggle.dataset.enabled = String(active);
    if (toggle.textContent !== label) {
      toggle.textContent = label;
      toggle.setAttribute('aria-label', label + '桌面通知');
    }
    if (hint.textContent !== text) hint.textContent = text;
    if (!active) closeNotification();
    return active && supported;
  }

  function setEnabled(value) {
    enabled = value;
    try {
      if (value) window.localStorage.setItem(preference, 'on');
      else window.localStorage.removeItem(preference);
    } catch {
      feedback = '浏览器无法保存设置，本次更改仅对当前页面生效。';
    }
    renderOptions();
  }

  bell.addEventListener('click', () => {
    renderOptions();
    closeNotification();
    openList();
  });
  toggle.addEventListener('click', async () => {
    if (toggle.disabled) return;
    feedback = '';
    if (enabled && window.Notification.permission === 'granted') return setEnabled(false);
    requesting = true;
    renderOptions();
    try {
      const permission = window.Notification.permission === 'granted' ? 'granted' :
        await window.Notification.requestPermission();
      if (permission === 'granted') setEnabled(true);
      else feedback = '未开启桌面通知，仍可在小镇里查看提醒。';
    } catch {
      feedback = '无法申请桌面通知，请检查浏览器设置。';
    } finally {
      requesting = false;
      renderOptions();
    }
  });
  window.addEventListener('storage', event => {
    if (event.key !== preference && event.key !== null) return;
    enabled = event.newValue === 'on';
    feedback = '';
    renderOptions();
  });
  window.addEventListener('pagehide', closeNotification);

  function notify(count) {
    function failed() {
      feedback = '桌面通知发送失败，请检查浏览器和系统设置。镇内提醒仍然可用。';
      setEnabled(false);
    }
    try {
      const notice = new window.Notification('青芽镇 · 回复提醒', {
        body: count + ' 个任务等你回复，点击查看。', tag:'agenttown-replies', icon:'/leaf.svg'
      });
      notification = notice;
      notice.onclick = () => {
        if (notification !== notice) return;
        closeNotification();
        window.focus();
        openList();
      };
      notice.onerror = () => { if (notification === notice) failed(); };
      notice.onclose = () => { if (notification === notice) notification = undefined; };
    } catch { failed(); }
  }

  function update(data, waiting) {
    const count = waiting.length;
    badge.hidden = !count;
    const label = count ? '回复提醒，' + count + ' 个任务等你回复' : '回复提醒';
    if (bell.title !== label) {
      bell.title = label;
      bell.setAttribute('aria-label',label);
      badge.textContent = count > 99 ? '99+' : String(count);
    }
    const active = renderOptions();
    const markers = waiting.map(requestMarker);
    const signature = JSON.stringify(markers);
    if (signature !== displayed) closeNotification();
    displayed = signature;
    const fresh = markers.filter(remember);
    // Populate the bell on startup, including every batch of a long scan.
    // Existing questions must not trigger a burst on load or permission grant.
    if (!ready) {
      if (data.projects && !data.indexing && data.state !== 'unavailable') ready = true;
      return;
    }
    if (!fresh.length) return;
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      bell.querySelector('svg').animate?.(
        [{transform:'rotate(0)'},{transform:'rotate(-18deg)'},{transform:'rotate(18deg)'},{transform:'rotate(0)'}],
        {duration:380, iterations:3});
    }
    if (!active) return;
    channel?.postMessage(fresh);
    if (document.hidden || document.hasFocus?.() === false) notify(count);
  }
  return {update};
}
