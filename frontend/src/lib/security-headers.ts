// セキュリティヘッダー。CSP と HSTS は、本番のビルド（next start）だけに付く（開発サーバーは eval などを使うため）。
// script-src の 'unsafe-inline' は、Next.js の描画の埋め込みスクリプトと、sandbox の iframe（srcdoc。親の CSP を引き継ぐ）の中の
// スクリプト（LIME など）のために要る。ノートブックの HTML は、描画の時点で nh3 により無害化されている（renderer）。
export function securityHeaders({ production }: { production: boolean }): { key: string; value: string }[] {
  const headers = [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ];
  if (production) {
    headers.push({
      key: 'Content-Security-Policy',
      value: [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        'font-src https://fonts.gstatic.com',
        "img-src 'self' data:",
        "frame-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    });
    headers.push({ key: 'Strict-Transport-Security', value: 'max-age=31536000' });
  }
  return headers;
}
