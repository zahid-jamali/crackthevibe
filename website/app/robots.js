/** @returns {import('next').MetadataRoute.Robots} Public crawl rules. */
export default function robots() {
  const siteUrl = process.env.WEBSITE_URL;

  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/app', '/admin', '/api'] },
    ...(siteUrl && { sitemap: new URL('/sitemap.xml', siteUrl).href }),
  };
}
