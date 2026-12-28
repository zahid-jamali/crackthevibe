import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDraft, storeDraft } from '../../app/src/drafts.js';

const project = { id: 'sample', draftOwner: 'alice', files: [{ path: 'app.js', content: 'original' }, { path: 'other.js', content: 'other' }] };

test('editor drafts restore edits and reports, stay account-scoped, and can be discarded', () => {
  const records = new Map();
  const storage = { getItem: (key) => records.get(key) ?? null, setItem: (key, value) => records.set(key, value),
    removeItem: (key) => records.delete(key) };
  const draft = { files: [{ path: 'app.js', content: '' }, project.files[1]], report: 'Local report' };
  assert.equal(storeDraft(project, draft, storage), true);
  assert.deepEqual(loadDraft(project, storage), draft);
  assert.deepEqual(loadDraft({ ...project, draftOwner: 'bob' }, storage), { files: project.files, report: '' });
  assert.deepEqual(loadDraft({ ...project, id: 'other' }, storage), { files: project.files, report: '' });
  assert.equal(storeDraft(project, { files: project.files, report: '' }, storage), true);
  assert.equal(records.size, 0);
});

test('editor falls back for invalid storage and ignores paths outside the original bundle', () => {
  const storage = { getItem: () => '{"files":[{"path":"extra.js","content":"extra"}],"report":123}' };
  assert.deepEqual(loadDraft(project, storage), { files: project.files, report: '' });
  assert.deepEqual(loadDraft(project, { getItem: () => '{' }), { files: project.files, report: '' });
  assert.equal(storeDraft(project, { files: project.files, report: 'test' }, {
    setItem() { throw new Error('Storage quota'); },
  }), false);
});

test('existing drafts survive the brand change and migrate on save', () => {
  const old = 'vibebreak:draft:alice:sample';
  const current = 'crackthevibe:draft:alice:sample';
  const records = new Map([[old, JSON.stringify({ files: [{ path: 'app.js', content: 'saved edit' }], report: 'notes' })]]);
  const storage = { getItem: (name) => records.get(name) ?? null, setItem: (name, value) => records.set(name, value),
    removeItem: (name) => records.delete(name) };
  const draft = loadDraft(project, storage);
  assert.equal(draft.files[0].content, 'saved edit');
  assert.equal(storeDraft(project, draft, storage), true);
  assert.equal(records.has(old), false);
  assert.ok(records.has(current));
  assert.deepEqual(loadDraft(project, storage), draft);
});
