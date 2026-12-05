/** @type {import('next').NextConfig} */
const nextConfig = {
  // 独立产物：.next/standalone 可直接 node server.js 运行，便于发布时不依赖联网装包
  output: 'standalone',
  reactStrictMode: false,
  // msedge-tts 依赖 ws（可选原生模块），不参与打包，按外部包处理
  experimental: {
    serverComponentsExternalPackages: ['msedge-tts'],
  },
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
