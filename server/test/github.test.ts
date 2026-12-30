/**
 * GitHubClient unit tests. No network calls are made; `fetch` is stubbed.
 */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { GitHubClient, type GhPullFile } from '../src/github/client';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function makeFiles(start: number, count: number): GhPullFile[] {
  return Array.from({ length: count }, (_, i) => ({
    filename: `src/file-${start + i}.ts`,
    status: 'modified',
    additions: 1,
    deletions: 0,
    changes: 1,
  }));
}

function stubPullFiles(totalFiles: number): { urls: string[] } {
  const calls = { urls: [] as string[] };
  globalThis.fetch = (async (input: unknown) => {
    const url = String(input);
    calls.urls.push(url);
    const parsed = new URL(url);
    const page = Number(parsed.searchParams.get('page') ?? '1');
    const perPage = Number(parsed.searchParams.get('per_page') ?? '100');
    const start = (page - 1) * perPage;
    const count = Math.max(0, Math.min(perPage, totalFiles - start));
    return new Response(JSON.stringify(makeFiles(start, count)), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return calls;
}

test('getPullFiles paginates past 300 files up to maxFiles', async () => {
  const calls = stubPullFiles(500);
  const client = new GitHubClient('test-token-value');

  const files = await client.getPullFiles('acme', 'web', 42, 500);

  assert.equal(files.length, 500);
  assert.equal(calls.urls.length, 5);
  assert.equal(files[0].filename, 'src/file-0.ts');
  assert.equal(files[499].filename, 'src/file-499.ts');
});

test('getPullFiles stops fetching once maxFiles is reached and slices to exact limit', async () => {
  const calls = stubPullFiles(400);
  const client = new GitHubClient('test-token-value');

  const files = await client.getPullFiles('acme', 'web', 42, 150);

  assert.equal(files.length, 150);
  assert.equal(calls.urls.length, 2);
  assert.equal(files[149].filename, 'src/file-149.ts');
});

test('getPullFiles stops after a short first page', async () => {
  const calls = stubPullFiles(37);
  const client = new GitHubClient('test-token-value');

  const files = await client.getPullFiles('acme', 'web', 42, 1000);

  assert.equal(files.length, 37);
  assert.equal(calls.urls.length, 1);
});

test('getPullFiles caps requests at GitHub maximum of 3000 files', async () => {
  const calls = stubPullFiles(3500);
  const client = new GitHubClient('test-token-value');

  const files = await client.getPullFiles('acme', 'web', 42, 5000);

  assert.equal(files.length, 3000);
  assert.equal(calls.urls.length, 30);
});
