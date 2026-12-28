import Link from 'next/link';
import { pageMetadata } from '../public-pages';

export const metadata = pageMetadata('/challenges');

/** @returns {import('react').ReactElement} Public challenge overview. */
export default function Challenges() {
  const appUrl = process.env.APP_URL;
  return (
    <main id="main" className="site-article">
      <article>
        <h1>Node.js debugging challenges</h1>
        <p className="intro">Practise debugging AI-generated software in projects that contain several files, a written specification and a behavior to fix. Each challenge asks you to repair the existing code and submit the complete project.</p>

        <h2>Example challenge · Shipping Quotes</h2>
        <p>A small checkout service takes an order subtotal and returns the shipping charge and total. Your task is to trace the request and check how the pricing rules apply at the order values described in the requirements.</p>
        <dl>
          <div><dt>Runtime</dt><dd>Node.js</dd></div>
          <div><dt>Difficulty</dt><dd>Easy</dd></div>
          <div><dt>Skills</dt><dd>Reading requirements, tracing a request, testing a boundary</dd></div>
        </dl>

        <h2>What a project gives you</h2>
        <ul>
          <li>A task description and the behavior the software should support.</li>
          <li>The original project files in a browser editor.</li>
          <li>A sandbox result with numbered checks after you submit.</li>
        </ul>
        <p>Before editing, pick a requirement you can turn into a concrete check. Try inputs just below, at and just above a boundary, and compare how each branch responds. <Link href="/how-it-works">Read the complete challenge workflow</Link>.</p>
        {appUrl && <a className="article-cta" href={appUrl}>Browse published challenges in the app</a>}
      </article>
    </main>
  );
}
