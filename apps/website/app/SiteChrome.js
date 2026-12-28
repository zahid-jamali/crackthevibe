import Image from 'next/image';
import Link from 'next/link';
import mark from '../../../assets/white-bg.jpeg';

const links = [
  ['/how-it-works', 'How it works'],
  ['/challenges', 'Challenges'],
  ['/guides/writing-a-bug-report', 'Bug report guide'],
];

function Brand() {
  return (
    <Link className="inline-flex shrink-0 items-center gap-2.5 font-semibold tracking-tight" href="/">
      <Image src={mark} alt="" width={26} height={30} className="h-7 w-6 object-contain mix-blend-multiply" />
      <span>CrackTheVibe</span>
    </Link>
  );
}

/** @returns {import('react').ReactElement} Shared public navigation. */
export function SiteHeader() {
  const appUrl = process.env.APP_URL;
  return (
    <>
      <a className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:rounded focus:bg-white focus:p-3" href="#main">Skip to content</a>
      <header className="border-b border-neutral-200">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-5 gap-y-3 px-5 py-4 sm:px-8">
          <Brand />
          <nav className="order-last flex w-full flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-neutral-700 sm:order-none sm:w-auto sm:gap-7" aria-label="Main navigation">
            {links.map(([href, title]) => <Link key={href} className="hover:underline" href={href}>{title}</Link>)}
          </nav>
          {appUrl && <a className="rounded-full border border-neutral-300 px-4 py-2 text-sm font-semibold hover:bg-neutral-100" href={appUrl}>Open app <span aria-hidden="true">↗</span></a>}
        </div>
      </header>
    </>
  );
}

/** @returns {import('react').ReactElement} Shared public footer. */
export function SiteFooter() {
  return (
    <footer className="border-t border-neutral-200">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-5 py-6 sm:px-8">
        <Brand />
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-neutral-700">
          {links.map(([href, title]) => <Link key={href} className="hover:underline" href={href}>{title}</Link>)}
        </nav>
      </div>
    </footer>
  );
}
