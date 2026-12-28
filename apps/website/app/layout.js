import './styles.css';
import { connection } from 'next/server';
import { SiteFooter, SiteHeader } from './SiteChrome';

const siteUrl = process.env.WEBSITE_URL;

export const metadata = {
  ...(siteUrl && { metadataBase: new URL(siteUrl) }),
};

/** @param {{ children: import('react').ReactNode }} props */
export default async function RootLayout({ children }) {
  if (process.env.NODE_ENV === 'production') await connection();
  return <html lang="en"><body><SiteHeader />{children}<SiteFooter /></body></html>;
}
