import Link from 'next/link';
import { pageMetadata } from '../public-pages';

export const metadata = pageMetadata('/how-it-works');

/** @returns {import('react').ReactElement} Public walkthrough. */
export default function HowItWorks() {
  return (
    <main id="main" className="site-article">
      <article>
        <h1>How CrackTheVibe challenges work</h1>
        <p className="intro">Choose a Node.js project with a bug, compare its behavior with the requirements, and submit a fix. CrackTheVibe runs hidden tests against your submission and records the result.</p>

        <h2>From project to submission</h2>
        <ol>
          <li><strong>Read the requirements.</strong> Find the input, output and edge cases the project is expected to handle.</li>
          <li><strong>Trace the relevant files.</strong> Follow a request through its route and the business logic that produces the response.</li>
          <li><strong>Edit and submit.</strong> Change the existing files in the workspace. Your browser saves edits on the current device so you can reopen the draft.</li>
          <li><strong>Review the result.</strong> When the sandbox run finishes, the workspace shows pass or fail and the outcome of each numbered check. You can update the code and submit again.</li>
        </ol>
        <p>A good starting point is one observable behavior you can describe precisely. In a shipping quote project, for example, check the response at the order value where the pricing rule changes. <Link href="/challenges">See the Shipping Quotes example</Link>.</p>

        <h2>Code points and report bonuses</h2>
        <p>A passing run earns the challenge’s published points. An attempt with a failing check earns zero. The leaderboard counts each learner’s highest score per challenge.</p>
        <p>An optional report can earn up to half the challenge’s base points. The grader considers issue coverage, clarity and valid extra suggestions. On a 100-point challenge, a report score of 80 earns 40 bonus points for a total of 140. The first eligible report on a passing attempt is the one considered for a bonus. <Link href="/guides/writing-a-bug-report">Learn how to write the report</Link>.</p>

        <h2>Frequently asked questions</h2>
        <details>
          <summary>Do I need to install Node.js to try a challenge?</summary>
          <p>You can open, edit and submit a challenge from the browser. The worker runs the submitted project in the Node.js sandbox.</p>
        </details>
        <details>
          <summary>Can I see the hidden test source?</summary>
          <p>The workspace shows numbered outcomes. Test source and reference solutions stay on the server, so use the project requirements to guide your fix.</p>
        </details>
        <details>
          <summary>Can I submit without a bug report?</summary>
          <p>Yes. The report is optional. Passing code earns the challenge’s base points on its own.</p>
        </details>
      </article>
    </main>
  );
}
