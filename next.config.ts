import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: '/index.html',   destination: '/coach',   permanent: true },
      { source: '/swimmer.html', destination: '/swimmer', permanent: true },
      { source: '/login.html',   destination: '/login',   permanent: true },
    ]
  },
}

export default nextConfig
