import './styles.css';
import { SiteFooter, SiteHeader } from './SiteChrome';

const siteUrl = process.env.WEBSITE_URL;

export const metadata = {
  ...(siteUrl && { metadataBase: new URL(siteUrl) }),
};

/** @param {{ children: import('react').ReactNode }} props */
export default function RootLayout({ children }) {
  return <html lang="en"><body><SiteHeader />{children}<SiteFooter /></body></html>;
}
