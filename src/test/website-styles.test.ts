import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
const engine = readFileSync(path.resolve(__dirname, '../legacy/bluzor-engine.js'), 'utf8');
function source(name: string, async = false) {
  const start = engine.indexOf(`    ${async ? 'async ' : ''}function ${name}(`);
  return engine.slice(start, engine.indexOf('\n    }', start) + 6);
}
function context(unlocked = true, save = async () => true) {
  const decor = { innerHTML: '' };
  const status = { textContent: '' };
  const body = { dataset: {} };
  const ctx = vm.createContext({
    websiteStyle: 'normal', styleSaving: false, isOwnerUnlocked: unlocked, ownerPass: 'test-only',
    syncStyleMusic: () => {}, escapeHtml: (value: string) => value,
    window: { __bluzorEpicFace: '/test-face.webp' },
    bluzorCloud: { setStyle: save },
    document: { body, querySelectorAll: () => [], getElementById: (id: string) => id === 'seasonal-decor' ? decor : status },
  });
  for (const name of ['normalizeWebsiteStyle', 'applyWebsiteStyle', 'changeWebsiteStyle']) vm.runInContext(source(name, name === 'changeWebsiteStyle'), ctx);
  return { ctx, decor, status, body };
}
describe('Shared website style rules', () => {
  it.each(['normal', 'christmas', 'halloween', 'epic'])('supports the %s style', style => {
    const { ctx, body } = context();
    vm.runInContext(`applyWebsiteStyle('${style}')`, ctx);
    expect(body.dataset).toEqual({ websiteStyle: style });
  });
  it('Normal removes all seasonal decorations', () => {
    const { ctx, decor } = context();
    vm.runInContext("applyWebsiteStyle('christmas'); applyWebsiteStyle('normal')", ctx);
    expect(decor.innerHTML).toBe('');
  });
  it('does not let a locked visitor save a style', async () => {
    let called = false;
    const { ctx, body } = context(false, async () => { called = true; return true; });
    expect(await vm.runInContext("changeWebsiteStyle('christmas')", ctx)).toBe(false);
    expect(called).toBe(false);
    expect(body.dataset).toEqual({});
  });
  it('only applies the owner choice after shared saving succeeds', async () => {
    const { ctx, body } = context();
    expect(await vm.runInContext("changeWebsiteStyle('halloween')", ctx)).toBe(true);
    expect(body.dataset).toEqual({ websiteStyle: 'halloween' });
  });
  it('keeps the previous style when saving fails', async () => {
    const { ctx, body } = context(true, async () => false);
    vm.runInContext("applyWebsiteStyle('epic')", ctx);
    expect(await vm.runInContext("changeWebsiteStyle('christmas')", ctx)).toBe(false);
    expect(body.dataset).toEqual({ websiteStyle: 'epic' });
  });
});
