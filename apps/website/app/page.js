import Link from 'next/link';
import { pageMetadata } from './public-pages';

export const metadata = pageMetadata('/');

const workflow = [
  ['Read the task', 'Open the requirements and original files. Trace what the code does against what it should do.'],
  ['Make the fix', 'Edit the project in your browser. Your draft stays on this device as you move between files.'],
  ['Submit and learn', 'Hidden tests check the fix in a sandbox. Add an optional bug report to earn a bonus on a passing run.'],
];

function WorkspacePreview() {
  const example = [
    'export function listBooks(books) {',
    '  return [...books].sort((a, b) =>',
    '    a.title.localeCompare(b.title)',
    '  );',
    '}',
  ];

  return (
    <figure id="preview" className="min-w-0 scroll-mt-8 overflow-hidden rounded-2xl border border-neutral-800 bg-[#151515] text-neutral-100">
      <figcaption className="flex items-center justify-between gap-3 border-b border-white/12 px-5 py-4 text-sm">
        <span className="font-semibold">Workspace preview</span>
        <span className="rounded border border-white/20 px-2 py-1 font-mono text-xs text-neutral-300">Node.js</span>
      </figcaption>
      <div className="px-5 pb-6 pt-5 sm:px-6">
        <p className="text-lg font-medium">Library catalogue</p>
        <p className="mt-1 text-sm leading-6 text-neutral-300">Sort books by title and preserve the original list.</p>
      </div>
      <div className="grid border-y border-white/12 sm:grid-cols-[7.5rem_1fr]">
        <ul className="flex gap-4 overflow-auto bg-white/3 px-4 py-3 font-mono text-xs text-neutral-400 sm:block sm:space-y-3 sm:border-r sm:border-white/12" aria-label="Example project files">
          <li>server.js</li><li className="font-semibold text-white">catalogue.js</li><li>package.json</li>
        </ul>
        <pre className="min-w-0 overflow-auto px-4 py-4 text-xs leading-7 sm:text-sm" aria-label="Example code" tabIndex={0}><code>
          {example.map((line, index) => (
            <span className="block" key={line}><span className="mr-4 inline-block w-4 text-right text-neutral-500" aria-hidden="true">{index + 1}</span>{line}</span>
          ))}
        </code></pre>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 text-sm sm:px-6">
        <strong className="font-semibold">✓ Passed</strong>
        <span className="text-neutral-400">Orders titles · Preserves input</span>
      </div>
    </figure>
  );
}

/** @returns {import('react').ReactElement} The public landing page. */
export default function Home() {
  const appUrl = process.env.APP_URL;

  return (
      <main id="main">
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-16 pt-14 sm:px-8 lg:grid-cols-[1fr_1.05fr] lg:gap-14 lg:pb-24 lg:pt-24" aria-labelledby="hero-title">
          <div>
            <p className="text-sm font-semibold text-neutral-600">Debugging practice for software developers</p>
            <h1 id="hero-title" className="mt-5 max-w-xl text-[clamp(2.65rem,6.8vw,5.5rem)] font-semibold leading-[1.02] tracking-[-0.065em]">
              Find and fix the bugs AI leaves behind.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-8 text-neutral-700">
              CrackTheVibe is a debugging practice platform for AI-generated Node.js projects. Read the requirements, edit a complete codebase in your browser, and check your fix against hidden tests.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
              {appUrl && <a className="rounded-lg bg-neutral-950 px-5 py-3.5 font-semibold text-white hover:bg-neutral-800" href={appUrl}>Open challenges <span aria-hidden="true">↗</span></a>}
              <Link className="font-semibold text-neutral-800 underline decoration-neutral-400 underline-offset-4 hover:decoration-neutral-900" href="/how-it-works">See how it works</Link>
            </div>
          </div>
          <WorkspacePreview />
        </section>
        <section id="workflow" className="scroll-mt-4 border-y border-neutral-200 bg-white" aria-labelledby="workflow-title">
          <div className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-18">
            <h2 id="workflow-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">The debugging workflow</h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {workflow.map(([title, detail], index) => (
                <li className="rounded-xl border border-neutral-200 p-5 sm:p-6" key={title}>
                  <span className="inline-flex size-8 items-center justify-center rounded-full border border-neutral-300 font-mono text-sm" aria-hidden="true">{index + 1}</span>
                  <h3 className="mt-4 text-lg font-semibold tracking-tight">{title}</h3>
                  <p className="mt-2 leading-7 text-neutral-700">{detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8" aria-labelledby="practice-title">
          <h2 id="practice-title" className="text-3xl font-semibold tracking-tight">What you’ll practise</h2>
          <div className="mt-6 grid gap-8 md:grid-cols-2">
            <div>
              <h3 className="text-lg font-semibold">Trace behavior across files</h3>
              <p className="mt-2 max-w-prose leading-7 text-neutral-700">A checkout endpoint can call a route handler, pricing rule and response formatter. Read each one to find where the result diverges from the requirement.</p>
              <Link href="/challenges" className="mt-4 inline-block font-semibold underline underline-offset-4">See a Node.js challenge example</Link>
            </div>
            <div>
              <h3 className="text-lg font-semibold">Explain what changed</h3>
              <p className="mt-2 max-w-prose leading-7 text-neutral-700">Describe the input that reproduced the bug, the cause you found and how you checked the fix. An optional report can earn bonus points on a passing submission.</p>
              <Link href="/guides/writing-a-bug-report" className="mt-4 inline-block font-semibold underline underline-offset-4">Read the bug report guide</Link>
            </div>
          </div>
        </section>
      </main>
  );
}
