import type { MetadataRoute } from 'next'

/**
 * Prevent crawlers from indexing the standalone docs deployment origin directly.
 * https://epsilonkit.co/robots.txt is served by the marketing zone and governs
 * indexing of the canonical https://docs.epsilonkit.co/* pages.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      disallow: '/'
    }
  }
}
