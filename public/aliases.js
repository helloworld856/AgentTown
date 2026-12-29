const prefix = 'agenttown.alias.v1.';
const limit = 20;
const clean = text => text.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();

// One browser entry per conversation. Polling never writes to storage, and
// different tabs can name different tasks without overwriting a shared list.
export function aliasEditor(dialog, portrait, refresh) {
  const cache = new Map();
  const input = dialog.querySelector('input');
  const heading = dialog.querySelector('.alias-task');
  const picture = dialog.querySelector('.portrait');
  const count = dialog.querySelector('.alias-count');
  const error = dialog.querySelector('.alias-error');
  const reset = dialog.querySelector('.reset-alias');
  let editing;

  function get(key) {
    if (!key) return '';
    if (!cache.has(key)) {
      let alias = '';
      try { alias = clean(window.localStorage.getItem(prefix + key) || ''); }
      catch { /* Browsers can deny access to local storage. */ }
      cache.set(key, [...alias].length <= limit ? alias : '');
    }
    return cache.get(key);
  }

  function validate() {
    const length = [...clean(input.value)].length;
    count.textContent = length + ' / ' + limit;
    input.setAttribute('aria-invalid', String(length > limit));
    error.textContent = length > limit ? '别名最多可用 ' + limit + ' 个字符。' : '';
    return length <= limit;
  }

  function open(task) {
    if (!task?.aliasKey) return;
    // Keep the original target even if a poll changes the selection or the
    // server restarts and reuses its temporary task number during editing.
    editing = task.aliasKey;
    heading.textContent = task.project + ' · ' + task.title;
    portrait(picture, task);
    input.value = get(editing);
    reset.hidden = !input.value;
    validate();
    dialog.showModal();
    input.select();
  }

  function save(alias) {
    try {
      if (alias) window.localStorage.setItem(prefix + editing, alias);
      else window.localStorage.removeItem(prefix + editing);
    } catch {
      error.textContent = '保存失败，请检查浏览器的本地存储权限和可用空间。';
      return;
    }
    cache.set(editing, alias);
    dialog.close();
    refresh();
  }

  input.addEventListener('input', validate);
  dialog.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    if (validate()) save(clean(input.value));
    else input.focus();
  });
  reset.addEventListener('click', () => save(''));
  dialog.querySelector('.cancel-alias').addEventListener('click', () => dialog.close());
  window.addEventListener('storage', event => {
    if (event.key !== null && !event.key.startsWith(prefix)) return;
    cache.clear();
    refresh();
  });
  return {get, open};
}
