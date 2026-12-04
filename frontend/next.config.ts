import type { NextConfig } from 'next';
import { securityHeaders } from './src/lib/security-headers.ts';

const nextConfig: NextConfig = {
  // 開発サーバーを 127.0.0.1 や host.docker.internal（開発コンテナのブラウザーから）で開いても、ブラウザーへの資産の配信が止まらないようにする
  allowedDevOrigins: ['127.0.0.1', 'host.docker.internal'],
  // `next dev` が AGENTS.md を自動で作るのを止める
  agentRules: false,
  // 画面の左下に出る開発用のアイコンを出さない
  devIndicators: false,
  // 開発サーバーが、サーバーアクションの引数（メールなど）を端末に出すのを止める
  logging: { serverFunctions: false },
  // 応答に X-Powered-By: Next.js を付けない
  poweredByHeader: false,
  // ノートブックのアップロード（サーバーアクション）の本文の上限。API 側の上限（既定 5 MB）より少し大きくしておく
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders({ production: process.env.NODE_ENV === 'production' }) }];
  },
};

export default nextConfig;
