import Link from 'next/link';
import { pageMetadata } from '../../public-pages';

export const metadata = pageMetadata('/guides/writing-a-bug-report');

/** @returns {import('react').ReactElement} Public bug-report guide. */
export default function BugReportGuide() {
  return (
    <main id="main" className="site-article">
      <article>
        <h1>How to write a useful bug report</h1>
        <p className="intro">A useful bug report gives another developer enough detail to reproduce the behavior, find its cause and verify the fix. Start with a specific input and the result you observed.</p>

        <h2>Include four details for each issue</h2>
        <ol>
          <li><strong>Reproduction.</strong> Name the feature or endpoint and provide the smallest input that triggers the issue.</li>
          <li><strong>Expected and observed behavior.</strong> Tie your expectation to the requirements and write down the actual result.</li>
          <li><strong>Cause and fix.</strong> Point to the relevant file or function and explain which behavior changed.</li>
          <li><strong>Verification.</strong> Describe the check that passes after the fix and a nearby case that still behaves correctly.</li>
        </ol>

        <h2>Example · A library search</h2>
        <div className="report-example">
          <p><strong>Reproduction</strong> — Search the catalogue for <code>  moon  </code> when it contains a book titled <em>Moon atlas</em>.</p>
          <p><strong>Expected and observed</strong> — The search requirements say to ignore surrounding spaces. The padded query returned no results, while <code>moon</code> found the book.</p>
          <p><strong>Cause and fix</strong> — The search function compared the raw query. Strip surrounding whitespace before applying the existing comparison.</p>
          <p><strong>Verification</strong> — Both query forms now return the same book, and an unknown title still returns an empty result.</p>
        </div>
        <h2>Submitting a report on CrackTheVibe</h2>
        <p>Use the optional Report field in the workspace and submit it with your fix. A report can earn bonus points after the code passes. Keep the report grounded in the behavior you observed, with a separate paragraph for each issue. <Link href="/how-it-works">See how code points and report bonuses are calculated</Link>.</p>
      </article>
    </main>
  );
}
