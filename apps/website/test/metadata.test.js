import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageMetadata, publicPages } from '../app/public-pages.js';
import robots from '../app/robots.js';
import sitemap from '../app/sitemap.js';

test('every public page has distinct metadata and its own canonical URL in the sitemap', (t) => {
  const previous = process.env.WEBSITE_URL;
  process.env.WEBSITE_URL = 'https://example.test';
  t.after(() => {
    if (previous === undefined) delete process.env.WEBSITE_URL;
    else process.env.WEBSITE_URL = previous;
  });
  const paths = Object.keys(publicPages);
  const pages = paths.map(pageMetadata);
  assert.equal(new Set(pages.map(({ title }) => title)).size, paths.length);
  assert.equal(new Set(pages.map(({ description }) => description)).size, paths.length);
  assert.deepEqual(pages.map((page) => page.alternates.canonical), paths);
  assert.deepEqual(pages.map((page) => page.openGraph.url), paths);
  assert.deepEqual(sitemap().map(({ url }) => url), paths.map((path) => new URL(path, 'https://example.test').href));
  assert.equal(robots().sitemap, 'https://example.test/sitemap.xml');
  assert.deepEqual(robots().rules.disallow, ['/app', '/admin', '/api']);
});
