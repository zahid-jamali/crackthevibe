/** @returns {import('react').ReactElement} The public landing page. */
export default function Home() {
  const appUrl = process.env.APP_URL;

  return (
    <main className="mx-auto max-w-3xl px-6 py-20 sm:py-32">
      <p className="mb-8 font-mono text-sm">VibeBreak</p>
      <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">
        Find and fix the bugs AI leaves behind.
      </h1>
      <p className="mt-6 max-w-xl text-lg leading-relaxed text-neutral-700">
        Practise debugging AI-generated software with challenges built around whole codebases.
      </p>
      {appUrl && (
        <a className="mt-8 inline-block rounded bg-black px-5 py-3 font-medium text-white focus-visible:outline-2 focus-visible:outline-offset-4" href={appUrl}>
          Open VibeBreak
        </a>
      )}
    </main>
  );
}
