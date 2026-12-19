import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Mongoose must stay a plain Node require so the route handlers and the custom
  // server (server.ts) share one module instance and one connection pool.
  serverExternalPackages: ['mongoose'],
  poweredByHeader: false,
};

export default nextConfig;
