import { publicPages } from './public-pages.js';

/** @returns {import('next').MetadataRoute.Sitemap} Published public URLs. */
export default function sitemap() {
  const siteUrl = process.env.WEBSITE_URL;
  return siteUrl ? Object.keys(publicPages).map((path) => ({ url: new URL(path, siteUrl).href })) : [];
}
