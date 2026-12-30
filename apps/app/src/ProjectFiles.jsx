import { useMemo, useState } from 'react';

function fileTree(files) {
  const root = new Map();
  for (const { path } of files) {
    let siblings = root;
    const parts = path.split('/');
    for (const [index, name] of parts.entries()) {
      if (index === parts.length - 1) {
        siblings.set(name, { name, path });
        break;
      }
      if (!siblings.has(name)) siblings.set(name, { name, children: new Map() });
      siblings = siblings.get(name).children;
    }
  }
  return root;
}

function Branch({ nodes, selected, changed, onOpen, depth = 0 }) {
  const entries = [...nodes.values()].sort((left, right) =>
    Number(Boolean(right.children)) - Number(Boolean(left.children)) || left.name.localeCompare(right.name));
  return (
    <ul>
      {entries.map(({ name, path, children }) => (
        <li key={name}>
          {children ? (
            <details open>
              <summary className="cursor-pointer break-all px-2 py-1.5 font-medium hover:bg-neutral-200 focus-visible:outline-2">{name}</summary>
              <div className={depth < 6 ? 'ml-3 border-l border-neutral-300 pl-1' : undefined}>
                <Branch nodes={children} selected={selected} changed={changed} onOpen={onOpen} depth={depth + 1} />
              </div>
            </details>
          ) : (
            <button type="button" title={path} aria-pressed={path === selected}
              aria-label={changed.has(path) ? `${path}, modified` : path}
              className="workspace-file flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-neutral-200 focus-visible:outline-2 aria-pressed:bg-neutral-200 aria-pressed:font-semibold"
              onClick={() => onOpen(path)}>
              <span className="min-w-0 flex-1 truncate">{name}</span>
              {changed.has(path) && <span className="workspace-modified shrink-0" title="Modified" aria-hidden="true" />}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** @param {{files: {path: string}[], selected: string, changed: Set<string>, onOpen: (path: string) => void}} props */
export default function ProjectFiles({ files, selected, changed, onOpen }) {
  const [query, setQuery] = useState('');
  const tree = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return fileTree(files);
    const matches = files.filter(({ path }) => path.toLowerCase().includes(search));
    return new Map(matches.map(({ path }) => [path, { name: path, path }]));
  }, [files, query]);
  return (
    <section className="px-2 py-3" aria-label="Project files">
      <label className="mb-2 block">
        <span className="sr-only">Filter project files</span>
        <input className="w-full rounded border border-neutral-300 bg-white px-2 py-1.5 text-sm focus-visible:outline-2"
          type="search" placeholder="Filter files" value={query} onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
      </label>
      <div className="font-mono text-[.8125rem]">
        {tree.size ? <Branch nodes={tree} selected={selected} changed={changed} onOpen={onOpen} />
          : <p className="px-2 py-1 font-sans text-neutral-700" role="status">No matching files.</p>}
      </div>
    </section>
  );
}
