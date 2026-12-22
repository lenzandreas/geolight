import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalStore } from '../src/platform/storage';
import swSource from '../src/platform/sw.js?raw';

afterEach(() => vi.unstubAllGlobals());

describe('local storage', () => {
  const fake = (full: () => boolean) => {
    const m = new Map<string, string>();
    return {
      m,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full()) throw new Error('QuotaExceededError');
        m.set(k, v);
      },
      removeItem: (k: string) => void m.delete(k),
    };
  };

  it('reads back what it could not store, not the older stored value', () => {
    let full = false;
    const ls = fake(() => full);
    vi.stubGlobal('localStorage', ls);
    const s = new LocalStore();
    s.set('k', 'old');
    full = true;
    s.set('k', 'new');
    expect(s.get('k')).toBe('new');
    full = false;
    s.set('k', 'newer');
    expect(ls.m.get('k')).toBe('newer');
    expect(s.get('k')).toBe('newer');
    full = true;
    s.set('k', 'newest');
    s.remove('k');
    expect(s.get('k')).toBeNull();
  });

  it('works without localStorage', () => {
    const s = new LocalStore();
    s.set('k', 'v');
    expect(s.get('k')).toBe('v');
    s.remove('k');
    expect(s.get('k')).toBeNull();
  });
});

describe('service worker', () => {
  it('never changes the cache of an installed build, so its files always fit together', async () => {
    type FetchEvent = { request: { method: string; url: string }; respondWith(r: Promise<unknown>): void; waitUntil(): void };
    const handlers = new Map<string, (e: FetchEvent) => void>();
    const stored = new Map([['https://x/index.html', 'the installed page']]);
    const put = vi.fn();
    const cache = { match: async (r: { url: string }) => stored.get(r.url), put };
    const self = { location: { origin: 'https://x' }, addEventListener: (type: string, fn: (e: FetchEvent) => void) => handlers.set(type, fn) };
    const network = vi.fn(async (): Promise<unknown> => ({ ok: true, clone: () => 'copy' }));
    const source = swSource.replace('__VERSION__', 'v').replace('__PRECACHE__', '[]');
    new Function('self', 'caches', 'fetch', 'Response', source)(self, { open: async () => cache }, network, { error: () => 'error' });
    const get = (url: string) => new Promise((resolve) => handlers.get('fetch')!({ request: { method: 'GET', url }, respondWith: resolve, waitUntil: () => {} }));

    expect(await get('https://x/index.html')).toBe('the installed page');
    expect(network).not.toHaveBeenCalled();
    await get('https://x/other.js');
    expect(network).toHaveBeenCalledOnce();
    network.mockRejectedValueOnce(new Error('offline'));
    expect(await get('https://x/other.js')).toBe('error');
    expect(put).not.toHaveBeenCalled();
  });
});
