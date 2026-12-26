// Small building blocks for the page.

const PATHS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  settings: '<path d="M4 8h8.5M18 8h2M4 16h2M11.5 16H20"/><circle cx="15.2" cy="8" r="2.7"/><circle cx="8.8" cy="16" r="2.7"/>',
  save: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  share: '<path d="M12 15V4M7.5 8 12 3.5 16.5 8M7 12H5.5v8.5h13V12H17"/>',
  redo: '<path d="M19 12a7 7 0 1 1-2.1-5M19.5 3.5V8H15"/>',
  music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 8v5M12 16.2v.3"/><circle cx="12" cy="12" r="8.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5"/>',
  photo: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><path d="m4 16 4.5-4 3.5 3 3-2.5 5 4"/><circle cx="15.5" cy="9.5" r="1.4"/>',
  shirt: '<path d="M9 4.5 4.5 7l-1 5 3-.5v8h11v-8l3 .5-1-5L15 4.5a3 3 0 0 1-6 0Z"/>',
  play: '<path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" stroke-linejoin="round"/>',
  key: '<circle cx="8" cy="15.5" r="3.8"/><path d="m11 12.8 8-8M16 7.8l2.5 2.5"/>',
  next: '<path d="m9.5 6 6 6-6 6"/>',
  pen: '<path d="M5 19l1-4L16 5l3 3L9 18l-4 1ZM14 7l3 3"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-3"/>',
  brush: '<path d="M20 4l-8.6 8.6M9.6 11.6l2.8 2.8M9.6 11.6c-2.5-.3-4 1.2-4.1 3.4-.1 1.7-.8 2.8-2 3.6 3.9 1.3 8.9.2 8.9-4.2"/>',
  eraser: '<path d="m8.5 19-4-4a2 2 0 0 1 0-2.8l7.7-7.7a2 2 0 0 1 2.8 0l4.5 4.5a2 2 0 0 1 0 2.8L12.5 19H8.5ZM8.5 9l7 7M12 19h8"/>',
  hair: '<path d="M5.5 20c-1-4 .5-6 .5-10a6 6 0 0 1 12 0c0 4 1.5 6 .5 10M9 20v-4.5M15 20v-4.5M8.8 11c2.2-.4 4-1.5 5-3.2.4 1.6 1 2.6 1.7 3.2v1.5a3.5 3.5 0 0 1-7 0Z"/>',
  pose: '<circle cx="12" cy="5" r="2.2"/><path d="M12 9.5v5M12 14.5 9 21M12 14.5 15.5 21M12 10l-5 3 1.5 3.5M12 10l5-1 2-4"/>',
};

export function icon(name) {
  const holder = document.createElement('template');
  holder.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  return holder.content.firstChild;
}

/** h('button', { class: 'x', onclick: fn }, 'text', node) */
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

let toastTimer;
export function toast(text) {
  const holder = document.getElementById('toast');
  // A dialog covers everything outside it, so the message has to live inside the open one.
  (document.querySelector('dialog[open]:last-of-type') ?? document.body).append(holder);
  holder.textContent = text;
  holder.dataset.shown = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { delete holder.dataset.shown; }, 3200);
}

/**
 * Opens a sheet. `fill` receives the sheet and may be called again through the returned refresh().
 * What has the class "sheet-foot" stays in view below the rest, which scrolls.
 */
export function openSheet(label, fill, { onClose } = {}) {
  const body = h('div', { class: 'sheet-body' });
  const dialog = h('dialog', { class: 'sheet', 'aria-label': label },
    h('button', { class: 'round-button sheet-close', type: 'button', 'aria-label': 'ปิด', onclick: () => dialog.close() }, icon('close')),
    body);
  const refresh = () => {
    const top = body.scrollTop;
    const parts = [fill({ close: () => dialog.close(), refresh })].flat(Infinity).filter(Boolean);
    dialog.querySelector('.sheet-foot')?.remove();
    body.replaceChildren(...parts);
    dialog.append(...body.querySelectorAll('.sheet-foot'));
    body.scrollTop = top;
  };
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    document.body.append(document.getElementById('toast'));
    dialog.remove();
    onClose?.();
  });
  document.body.append(dialog);
  refresh();
  dialog.showModal();
  body.scrollTop = 0;
  return { dialog, body, refresh, close: () => dialog.close() };
}

/** Asks before something that cannot be undone. */
export function confirmSheet({ title, text, action }) {
  return new Promise((resolve) => {
    let answer = false;
    openSheet(title, ({ close }) => [
      h('h2', {}, title),
      h('p', { class: 'soft' }, text),
      h('div', { class: 'stack' },
        h('button', { class: 'button danger', type: 'button', onclick: () => { answer = true; close(); } }, action),
        h('button', { class: 'button quiet', type: 'button', onclick: close }, 'ไม่ลบ')),
    ], { onClose: () => resolve(answer) });
  });
}

export function pickFiles({ accept, multiple = false }) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, multiple, class: 'visually-hidden' });
    input.addEventListener('change', () => { resolve([...input.files]); input.remove(); });
    input.addEventListener('cancel', () => { resolve([]); input.remove(); });
    document.body.append(input);
    input.click();
  });
}

/** "วันนี้ 21:04" or "พรุ่งนี้ 03:12" */
export function when(time, now = Date.now()) {
  const date = new Date(time);
  const clock = date.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
  const day = (value) => new Date(value).setHours(0, 0, 0, 0);
  const days = Math.round((day(time) - day(now)) / 86_400_000);
  if (days === 0) return `วันนี้ ${clock} น.`;
  if (days === 1) return `พรุ่งนี้ ${clock} น.`;
  return `${date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })} ${clock} น.`;
}

/** Hands a file to the phone's share sheet (save to Photos, open in TikTok), or downloads it. */
export async function shareFiles(files, { text } = {}) {
  const data = text ? { files, text } : { files };
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (error) {
      if (error.name === 'AbortError') return 'cancelled';
    }
  }
  for (const file of files) {
    const link = h('a', { href: URL.createObjectURL(file), download: file.name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
  return 'downloaded';
}
