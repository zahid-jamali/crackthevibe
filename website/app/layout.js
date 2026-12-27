import './styles.css';

const siteUrl = process.env.WEBSITE_URL;
const title = 'VibeBreak | Practise debugging AI-generated code';
const description = 'Practise finding and fixing bugs in AI-generated codebases, one project at a time.';

export const metadata = {
  title,
  description,
  ...(siteUrl && {
    metadataBase: new URL(siteUrl),
    alternates: { canonical: '/' },
    openGraph: { title, description, url: '/', type: 'website' },
  }),
};

/** @param {{ children: import('react').ReactNode }} props */
export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
