import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  distDir: process.env.MINDMIRROR_DIST_DIR ?? '.next',
  devIndicators: false,
};

export default nextConfig;
