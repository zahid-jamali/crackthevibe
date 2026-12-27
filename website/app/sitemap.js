/** @returns {import('next').MetadataRoute.Sitemap} Published public URLs. */
export default function sitemap() {
  const siteUrl = process.env.WEBSITE_URL;
  return siteUrl ? [{ url: new URL('/', siteUrl).href }] : [];
}
