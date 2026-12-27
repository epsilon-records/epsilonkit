import { createMDX } from 'fumadocs-mdx/next'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Why: the Netlify image resizer returned 404 for every statically imported
  // screenshot (EPSILON-1130), leaving a broken placeholder. The screenshots are
  // already sized for the page, so serve the files themselves.
  images: {
    unoptimized: true
  },
  // Docs now run standalone on docs.epsilonkit.co, so assets stay under /_next
  // (the old `/docs-static` assetPrefix only existed for the marketing-zone proxy).
  // Raw-markdown/FAQ/prerender re-execution reads these at runtime inside the
  // server handler bundle (e.g. Netlify Lambda); trace them into the function.
  outputFileTracingIncludes: {
    '/docs/**': ['./content/docs/**', './content/openapi/**', './.source/**'],
    '/docs/raw/**': ['./content/docs/**', './.source/**'],
    '/docs/og/**': ['./public/docs/**', './src/assets/fonts/**'],
    '/docs/llms.txt': ['./content/docs/**', './.source/**']
  },
  turbopack: {
    root: process.cwd()
  },
  async redirects() {
    return [
      {
        source: '/docs/index',
        destination: '/docs',
        permanent: true
      },
      {
        // Why: the page moved when the config file was renamed; keep old links working.
        source: '/docs/model/orca-yaml',
        destination: '/docs/model/epsilon-yaml',
        permanent: true
      }
    ]
  },
  async rewrites() {
    return [
      { source: '/docs.md', destination: '/docs/raw' },
      { source: '/docs/index.md', destination: '/docs/raw' },
      { source: '/docs/:path*.md', destination: '/docs/raw/:path*' }
    ]
  },
  async headers() {
    const media = 'public, max-age=2592000, stale-while-revalidate=86400'
    return [
      {
        source: '/docs/:path*(png|jpg|jpeg|webp|avif|svg|ico)',
        headers: [{ key: 'Cache-Control', value: media }]
      },
      {
        source: '/docs/oauth/client-metadata.json',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=300' }]
      }
    ]
  }
}

const withMDX = createMDX()

export default withMDX(nextConfig)
