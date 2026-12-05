import { describe, expect, it } from 'vitest';
import { authConfigProblem, poolMax } from './auth-config.ts';
import { securityHeaders } from './security-headers.ts';

// api.ts は next/headers を読み込むので、colabUrl だけをここで検査するために、同じ規則を別に書かずに、動的に読み込む
async function loadColabUrl() {
  const { vi } = await import('vitest');
  vi.doMock('./session.ts', () => ({ userToken: async () => null }));
  return (await import('./api.ts')).colabUrl;
}

describe('colabUrl', () => {
  it('GitHub のパスから Colab の URL を作る', async () => {
    const colabUrl = await loadColabUrl();
    expect(colabUrl('Starlight-Tree/NotebookGallery/blob/main/notebooks/titanic.ipynb')).toBe(
      'https://colab.research.google.com/github/Starlight-Tree/NotebookGallery/blob/main/notebooks/titanic.ipynb',
    );
  });
  it('不正なパスは null（.. ・空白・スキーム）', async () => {
    const colabUrl = await loadColabUrl();
    expect(colabUrl('../etc/passwd')).toBeNull();
    expect(colabUrl('a b')).toBeNull();
    expect(colabUrl('https://evil.example/x')).toBeNull();
    expect(colabUrl('')).toBeNull();
  });
});

describe('poolMax', () => {
  it('DB_POOL_MAX の 1〜100 の整数を使い、無い・不正なら 4', () => {
    expect(poolMax({ DB_POOL_MAX: '2' })).toBe(2);
    expect(poolMax({ DB_POOL_MAX: ' 100 ' })).toBe(100);
    for (const v of [undefined, '', '0', '101', '-1', '1.5', 'abc']) expect(poolMax({ DB_POOL_MAX: v })).toBe(4);
  });
});

describe('authConfigProblem', () => {
  const ok = { BETTER_AUTH_URL: 'http://localhost:3400', BETTER_AUTH_SECRET: 'x'.repeat(32), DATABASE_URL: 'postgresql://u:p@db/x' };
  it('そろっていれば null', () => {
    expect(authConfigProblem(ok)).toBeNull();
  });
  it('足りないものは、理由を返す（値は文に入れない）', () => {
    expect(authConfigProblem({ ...ok, BETTER_AUTH_URL: '' })).toContain('BETTER_AUTH_URL');
    expect(authConfigProblem({ ...ok, BETTER_AUTH_SECRET: 'short' })).toContain('BETTER_AUTH_SECRET');
    expect(authConfigProblem({ ...ok, DATABASE_URL: '' })).toContain('DATABASE_URL');
    expect(authConfigProblem({ ...ok, BETTER_AUTH_SECRET: 'short-secret-value' })).not.toContain('short-secret-value');
  });
});

describe('securityHeaders', () => {
  it('CSP と HSTS は、本番だけ', () => {
    const dev = securityHeaders({ production: false }).map((h) => h.key);
    const prod = securityHeaders({ production: true }).map((h) => h.key);
    expect(dev).not.toContain('Content-Security-Policy');
    expect(prod).toContain('Content-Security-Policy');
    expect(prod).toContain('Strict-Transport-Security');
  });
  it('CSP は、外部のスクリプト・オブジェクト・フレームの親を許さない', () => {
    const csp = securityHeaders({ production: true }).find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).not.toMatch(/script-src[^;]*https?:/);
  });
});
