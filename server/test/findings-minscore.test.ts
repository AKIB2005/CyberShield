/**
 * Findings minScore filter: invalid values are ignored and valid values are clamped to 0..100.
 * Runs against an isolated temporary SQLite database and the real scan engine.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const tmpDir = mkdtempSync(path.join(tmpdir(), 'cybershield-minscore-'));

let server!: Server;
let base = '';
let db!: (typeof import('../src/db'))['db'];

async function api<T>(route: string): Promise<{ res: Response; body: T }> {
  const res = await fetch(`${base}${route}`);
  const body = (await res.json()) as T;
  return { res, body };
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = path.join(tmpDir, 'cybershield-minscore.db');
  process.env.GITHUB_WEBHOOK_SECRET = 'test-webhook-secret';
  process.env.GITHUB_AUTO_SCAN = 'true';
  delete process.env.CORS_ORIGINS;

  const { createApp } = await import('../src/app.js');
  ({ db } = await import('../src/db.js'));
  const { runScan } = await import('../src/pipeline.js');
  const { DEMO_REPOS } = await import('../src/seed/fixtures.js');

  const repoFixture = DEMO_REPOS.find((r) => r.fullName === 'acme/data-platform');
  assert.ok(repoFixture, 'data-platform demo fixture is missing');
  const pull = repoFixture.pulls.find((p) => p.number === 56);
  assert.ok(pull, 'data-platform #56 demo fixture is missing');

  const repo = db.upsertRepository({
    fullName: repoFixture.fullName,
    name: repoFixture.name,
    owner: repoFixture.owner,
    description: repoFixture.description,
    defaultBranch: repoFixture.defaultBranch,
    language: repoFixture.language,
    isPrivate: repoFixture.isPrivate,
    url: `https://github.com/${repoFixture.fullName}`,
    source: 'demo',
  });
  const now = new Date().toISOString();
  const pr = db.upsertPullRequest({
    repoId: repo.id,
    number: pull.number,
    title: pull.title,
    author: pull.author,
    state: pull.state,
    headRef: pull.headRef,
    baseRef: pull.baseRef,
    headSha: pull.headSha,
    baseSha: pull.baseSha,
    url: pull.url,
    changedFiles: pull.files.length,
    additions: pull.files.reduce((acc, file) => acc + file.changed.length, 0),
    deletions: 0,
    createdAt: now,
    updatedAt: now,
    mergedAt: null,
  });

  const outcome = await runScan(pr.id, { trigger: 'manual' });
  assert.equal(outcome.scan.status, 'completed');

  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
  try {
    db?.close();
  } catch {
    /* already closed */
  }
  rmSync(tmpDir, { recursive: true, force: true });
});

test('findings minScore ignores invalid values and clamps to 0..100', async () => {
  const scores = db.all<{ score: number }>('SELECT score FROM findings').map((r) => Number(r.score));
  const countAtLeast = (n: number) => scores.filter((s) => s >= n).length;

  const unfiltered = await api<{ total: number }>('/api/findings?limit=1');
  assert.equal(unfiltered.res.status, 200);
  assert.equal(unfiltered.body.total, scores.length);

  const invalid = await api<{ total: number }>('/api/findings?minScore=abc&limit=1');
  assert.equal(invalid.res.status, 200);
  assert.equal(invalid.body.total, countAtLeast(0));

  const empty = await api<{ total: number }>('/api/findings?minScore=&limit=1');
  assert.equal(empty.body.total, countAtLeast(0));

  const blank = await api<{ total: number }>('/api/findings?minScore=%20&limit=1');
  assert.equal(blank.body.total, countAtLeast(0));

  const negative = await api<{ total: number }>('/api/findings?minScore=-5&limit=1');
  assert.equal(negative.body.total, countAtLeast(0));

  const tooLarge = await api<{ total: number }>('/api/findings?minScore=500&limit=1');
  assert.equal(tooLarge.body.total, countAtLeast(100));

  const valid = await api<{ total: number; items: Array<{ score: number }> }>(
    '/api/findings?minScore=80&limit=100',
  );
  assert.equal(valid.res.status, 200);
  assert.equal(valid.body.total, countAtLeast(80));
  assert.ok(valid.body.items.every((f) => f.score >= 80));
  assert.ok(countAtLeast(80) > 0, 'expected findings with score >= 80 in the fixture');

  const padded = await api<{ total: number }>('/api/findings?minScore=%2080%20&limit=1');
  assert.equal(padded.body.total, countAtLeast(80));

  const exported = await fetch(`${base}/api/findings/export.csv?minScore=80`);
  assert.equal(exported.status, 200);
  const lines = (await exported.text()).trimEnd().split('\r\n');
  assert.equal(lines.length - 1, countAtLeast(80));
});
