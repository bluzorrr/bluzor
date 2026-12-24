// Structured owner editing only: no executable HTML or CSS is accepted.
window.__bluzorThemeBuilder = (() => {
  const builtins = ['normal', 'christmas', 'halloween', 'epic'];
  const names = { normal: 'Normal', christmas: 'Christmas', halloween: 'Halloween', epic: 'Epic Face' };
  const defaults = {
    normal: { accent: '#dc2626', bright: '#f87171', background: '#09090b', surface: '#18181b', stamp: '', effect: 'none' },
    christmas: { accent: '#20804b', bright: '#7ade9b', background: '#081d15', surface: '#142b20', stamp: '❄ MERRY CHRISTMAS', effect: 'winter' },
    halloween: { accent: '#ee7528', bright: '#ffc06b', background: '#130d1d', surface: '#24172e', stamp: '☾ HAPPY HALLOWEEN', effect: 'haunted' },
    epic: { accent: '#eed02e', bright: '#fff077', background: '#1b180b', surface: '#2d2818', stamp: '★ EPIC MODE ★', effect: 'epic' },
  };
  let saved = { themes: {}, page: {}, activeTheme: 'normal' };
  let draft = null;
  let selected = 'normal';
  let selectedContent = null;
  let signature = '';
  let busy = false;
  const originals = new Map();
  const elements = new Map();
  const clone = value => JSON.parse(JSON.stringify(value));
  const safeUrl = value => typeof value === 'string' && /^https:\/\//i.test(value) ? value : '';
  const state = () => draft || saved;
  const active = () => state().activeTheme || 'normal';
  const config = () => state().themes[active()] || {};
  const base = id => builtins.includes(id) ? id : state().themes[id]?.base || 'normal';
  const field = id => document.getElementById('builder-' + id);
  const status = message => { field('status').textContent = message; };
  function registerContent() {
    const root = document.querySelector('.contents');
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const parent = node.parentElement;
      if (!node.textContent.trim() || !parent || parent.closest('.owner-only, .modal-backdrop, #toast-container, #seasonal-decor, #owner-auth-btn, #music-toggle, [id^="agg-"], #sync-api-btn, #telemetry-status-text, #last-updated-label, #year, script, style')) continue;
      nodes.push(node);
    }
    nodes.forEach((node, index) => {
      const span = document.createElement('span');
      span.dataset.contentKey = 'text-' + index;
      span.textContent = node.textContent;
      node.replaceWith(span);
      originals.set(span.dataset.contentKey, span.textContent);
      elements.set(span.dataset.contentKey, span);
    });
    root.querySelectorAll('img').forEach((image, index) => {
      if (image.closest('.owner-only, .modal-backdrop')) return;
      const key = 'image-' + index;
      image.dataset.contentKey = key;
      originals.set(key, image.getAttribute('src'));
      elements.set(key, image);
    });
    document.addEventListener('click', event => {
      if (!draft || !isOwnerUnlocked) return;
      const element = event.target.closest('[data-content-key]');
      if (!element) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      selectedContent = element.dataset.contentKey;
      field('content').value = selectedContent.startsWith('image-') ? element.src : element.textContent.trim();
      field('content-label').textContent = selectedContent.startsWith('image-') ? 'Selected image HTTPS URL' : 'Selected page text';
      field('content-panel').hidden = false;
      field('content').focus({ preventScroll: true });
      status('Selected page content. Edit it here, then save for everyone.');
    }, true);
  }
  function applyContent() {
    const page = state().page;
    elements.forEach((element, key) => {
      const value = typeof page[key] === 'string' ? page[key] : originals.get(key);
      if (key.startsWith('image-')) {
        const src = safeUrl(page[key]) || originals.get(key);
        if (element.getAttribute('src') !== src) element.setAttribute('src', src);
      } else if (element.textContent !== value) element.textContent = value;
    });
  }
  function paint() {
    const c = config();
    const body = document.body;
    const variables = { accent: '--season-accent', bright: '--season-bright', surface: '--season-surface' };
    for (const [key, css] of Object.entries(variables)) {
      body.style.removeProperty(css);
      if (/^#[a-f\d]{6}$/i.test(c[key] || '')) body.style.setProperty(css, c[key]);
    }
    for (const name of ['--builder-bg', '--builder-gradient-start', '--builder-gradient-end']) body.style.removeProperty(name);
    if (c.background) body.style.setProperty('--builder-bg', c.background);
    if (c.gradientStart) body.style.setProperty('--builder-gradient-start', c.gradientStart);
    if (c.gradientEnd) body.style.setProperty('--builder-gradient-end', c.gradientEnd);
    body.dataset.customPalette = c.accent ? 'true' : 'false';
    body.dataset.buttonEffect = c.effect || 'default';
    const stamp = document.querySelector('.season-stamp');
    if (stamp && typeof c.stamp === 'string') { stamp.textContent = c.stamp; stamp.hidden = !c.stamp; }
    const decor = document.getElementById('seasonal-decor');
    if (c.decorations === false) decor.innerHTML = '';
    const previous = decor.querySelector('.custom-theme-image');
    if (previous) previous.remove();
    if (safeUrl(c.image) && c.decorations !== false) {
      const image = document.createElement('img');
      image.className = 'custom-theme-image'; image.alt = ''; image.src = c.image;
      decor.appendChild(image);
    }
    applyContent();
  }
  function renderOptions() {
    const group = document.querySelector('.style-options');
    group.querySelectorAll('[data-custom-theme]').forEach(button => button.remove());
    for (const [id, theme] of Object.entries(saved.themes)) {
      if (builtins.includes(id)) continue;
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.customTheme = id;
      button.textContent = theme.name || 'Custom theme';
      button.setAttribute('aria-pressed', String(active() === id));
      button.onclick = () => useTheme(id);
      group.appendChild(button);
    }
    group.querySelectorAll('[data-style]').forEach(button => {
      button.textContent = saved.themes[button.dataset.style]?.name || names[button.dataset.style];
      button.setAttribute('aria-pressed', String(active() === button.dataset.style));
    });
  }
  function load(settings, fallback) {
    if (draft || busy) return;
    const next = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
    const nextSignature = JSON.stringify(next) + fallback;
    if (signature === nextSignature) return;
    signature = nextSignature;
    saved = { themes: next.themes || {}, page: next.page || {}, activeTheme: next.activeTheme || fallback || 'normal' };
    document.getElementById('seasonal-decor').innerHTML = '';
    applyWebsiteStyle(base(active()));
    paint(); renderOptions();
  }
  function selectedDefaults(id) {
    const b = base(id);
    const d = defaults[b];
    return { name: names[id] || 'Custom theme', base: b, ...d, gradientStart: b === 'halloween' || b === 'normal' ? '#f87171' : d.bright, gradientEnd: b === 'halloween' || b === 'normal' ? '#dc2626' : d.accent, symbols: b === 'christmas' ? '❄ ❅ ✦' : b === 'halloween' ? '🦇 ✧' : '★ ✦ ✧', particles: b === 'christmas' ? 40 : b === 'normal' ? 0 : 12, decorations: true, music: '', image: '', ...state().themes[id] };
  }
  function fillForm() {
    const select = field('theme'); select.innerHTML = '';
    for (const id of [...builtins, ...Object.keys(state().themes).filter(id => !builtins.includes(id))]) {
      const option = document.createElement('option'); option.value = id; option.textContent = state().themes[id]?.name || names[id] || id;
      select.appendChild(option);
    }
    select.value = selected;
    const c = selectedDefaults(selected);
    for (const [key, value] of Object.entries(c)) {
      const input = field(key); if (!input) continue;
      if (key === 'decorations') input.checked = value; else input.value = value;
    }
  }
  function open() {
    if (!isOwnerUnlocked || busy) return false;
    draft = clone(saved); selected = active();
    document.body.classList.add('theme-build-mode');
    field('panel').hidden = false;
    fillForm(); status('Private preview. Nothing changes for visitors until you save.');
    return true;
  }
  function close() {
    draft = null; selectedContent = null;
    document.body.classList.remove('theme-build-mode');
    field('panel').hidden = true; field('content-panel').hidden = true;
    document.getElementById('seasonal-decor').innerHTML = '';
    applyWebsiteStyle(base(active())); paint(); renderOptions();
  }
  function select() {
    if (!draft || !isOwnerUnlocked) return;
    selected = field('theme').value;
    fillForm(); preview(false);
  }
  function readForm() {
    const result = {};
    for (const key of ['name','base','stamp','accent','bright','background','surface','gradientStart','gradientEnd','music','image','symbols','effect']) result[key] = field(key).value.trim();
    result.particles = Math.max(0, Math.min(60, Number(field('particles').value) || 0));
    result.decorations = field('decorations').checked;
    return result;
  }
  function preview(read = true) {
    if (!draft || !isOwnerUnlocked) return;
    if (read) {
      const c = readForm();
      if ((c.music && !safeUrl(c.music)) || (c.image && !safeUrl(c.image))) { status('Music and image addresses must start with https://.'); return; }
      draft.themes[selected] = c;
    }
    draft.activeTheme = selected;
    document.getElementById('seasonal-decor').innerHTML = '';
    applyWebsiteStyle(base(selected)); paint();
    status('Preview only. Save & use for everyone to publish these changes.');
  }
  function create() {
    if (!draft || !isOwnerUnlocked) return;
    if (Object.keys(draft.themes).length >= 40) { status('You can keep up to 40 theme configurations.'); return; }
    const c = readForm();
    selected = 'custom-' + Date.now().toString(36);
    draft.themes[selected] = { ...c, name: 'New theme' };
    draft.activeTheme = selected; fillForm(); preview(false);
  }
  function updateContent() {
    if (!draft || !isOwnerUnlocked || !selectedContent) return;
    const value = field('content').value;
    if (selectedContent.startsWith('image-') && !safeUrl(value)) { status('Use an image address starting with https://.'); return; }
    draft.page[selectedContent] = value; applyContent(); status('Page edit previewed. Save to share it with everyone.');
  }
  async function persist(next) {
    if (!isOwnerUnlocked || !bluzorCloud || busy) return false;
    busy = true; field('save').disabled = true; status('Saving for everyone…');
    try {
      if (!await bluzorCloud.saveThemeSettings(ownerPass, next)) throw new Error('Save failed');
      saved = clone(next); signature = ''; draft = null;
      document.body.classList.remove('theme-build-mode'); field('panel').hidden = true;
      applyWebsiteStyle(base(active())); paint(); renderOptions();
      status('Saved for everyone. Other open pages update within 10 seconds.');
      document.getElementById('website-style-status').textContent = 'Saved for everyone: ' + (saved.themes[active()]?.name || names[active()]);
      return true;
    } catch (error) { status('Not saved. Check your owner access and try again. Your draft is still here.'); return false; }
    finally { busy = false; field('save').disabled = false; }
  }
  async function save() {
    if (!draft || !isOwnerUnlocked) return false;
    preview();
    if (draft.themes[selected]?.music && !safeUrl(draft.themes[selected].music)) return false;
    return persist(clone(draft));
  }
  async function useTheme(id) {
    if (!isOwnerUnlocked) return false;
    if (draft) close();
    return persist({ ...clone(saved), activeTheme: id });
  }
  function builtinSelected(id) {
    if (draft) close();
    saved.activeTheme = id;
    document.getElementById('seasonal-decor').innerHTML = '';
    applyWebsiteStyle(id); paint(); renderOptions();
  }
  return { init: registerContent, load, paint, config, active, base, open, close, select, preview, create, updateContent, save, useTheme, builtinSelected, editing: () => !!draft, music: () => safeUrl(config().music), locked: () => { if (draft) close(); } };
})();
