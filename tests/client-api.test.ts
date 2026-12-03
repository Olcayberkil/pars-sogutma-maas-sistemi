import test from 'node:test';
import assert from 'node:assert/strict';
import { api, ClientApiError } from '../lib/client-api.ts';

test('a platform HTML failure keeps its HTTP status and gives a server message', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html>Internal error</html>', { status: 500 }));
  await assert.rejects(api('/api/employees'), error => error instanceof ClientApiError && error.status === 500 && error.message.includes('Sunucuda bir hata'));
});

test('HTML sign-in responses and JSON permission errors stay distinct', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('Sign in', { status: 401 }));
  await assert.rejects(api('/api/employees'), error => error instanceof ClientApiError && error.status === 401 && error.message.includes('tekrar giriş'));
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Bu oturum yönetici hesabıyla eşleşmiyor.' }, { status: 403 }));
  await assert.rejects(api('/api/employees'), error => error instanceof ClientApiError && error.status === 403 && error.message === 'Bu oturum yönetici hesabıyla eşleşmiyor.');
});

test('a failed write is never automatically retried and a network error is readable', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(api('/api/settlements', { method: 'POST', body: '{}' }), /İnternet bağlantınızı kontrol/);
  assert.equal(request.mock.callCount(), 1);
});

test('successful responses preserve data and Headers inputs without mutating caller options', async t => {
  const input = new Headers({ 'X-Request-ID': 'qa-client' });
  t.mock.method(globalThis, 'fetch', async (_path: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    assert.equal(headers.get('X-Request-ID'), 'qa-client');
    assert.equal(headers.get('Content-Type'), 'application/json');
    assert.equal(init.cache, 'no-store');
    return Response.json({ saved: true, amountKurus: 12345 });
  });
  assert.deepEqual(await api('/api/settlements', { method: 'POST', body: '{}', headers: input }), { saved: true, amountKurus: 12345 });
  assert.equal(input.has('Content-Type'), false);
});

test('unreadable successful responses, empty error messages and cancellation are handled explicitly', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('bad JSON'));
  await assert.rejects(api('/api/employees'), /yanıtı okunamadı/);
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: ' ' }, { status: 429 }));
  await assert.rejects(api('/api/employees'), error => error instanceof ClientApiError && error.status === 429 && error.message.includes('Biraz bekleyip'));
  const aborted = new DOMException('Request cancelled', 'AbortError');
  t.mock.method(globalThis, 'fetch', async () => { throw aborted; });
  await assert.rejects(api('/api/employees'), error => error === aborted);
});
