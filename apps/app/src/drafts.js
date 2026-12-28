function key(project) {
  return `crackthevibe:draft:${project.draftOwner}:${project.id}`;
}

function oldKey(project) {
  return `vibebreak:draft:${project.draftOwner}:${project.id}`;
}

/** @param {{ id: string, draftOwner: string, files: object[] }} project @param {Storage} [storage] */
export function loadDraft(project, storage) {
  const original = { files: project.files, report: '' };
  try {
    const target = storage ?? globalThis.localStorage;
    const saved = JSON.parse(target.getItem(key(project)) ?? target.getItem(oldKey(project)));
    if (!saved || !Array.isArray(saved.files)) return original;
    const changes = new Map(saved.files.filter((file) => typeof file?.path === 'string' && typeof file.content === 'string')
      .map(({ path, content }) => [path, content]));
    return {
      files: project.files.map((file) => ({ ...file, content: changes.get(file.path) ?? file.content })),
      report: typeof saved.report === 'string' ? saved.report.slice(0, 20_000) : '',
    };
  } catch {
    return original;
  }
}

/** @param {{ id: string, draftOwner: string, files: object[] }} project @param {{ files: object[], report: string }} draft @param {Storage} [storage] */
export function storeDraft(project, draft, storage) {
  const originals = new Map(project.files.map(({ path, content }) => [path, content]));
  const files = draft.files.filter(({ path, content }) => originals.has(path) && originals.get(path) !== content);
  try {
    const target = storage ?? globalThis.localStorage;
    if (files.length || draft.report) target.setItem(key(project), JSON.stringify({ files, report: draft.report }));
    else target.removeItem(key(project));
    target.removeItem(oldKey(project));
    return true;
  } catch {
    return false;
  }
}
