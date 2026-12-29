import { useMemo } from 'react';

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
    <ul className="space-y-0.5">
      {entries.map(({ name, path, children }) => (
        <li key={name}>
          {children ? (
            <details open>
              <summary className="cursor-pointer break-all rounded px-2 py-1.5 font-medium focus-visible:outline-2">{name}</summary>
              <div className={depth < 6 ? 'ml-3 border-l border-neutral-200 pl-1' : undefined}>
                <Branch nodes={children} selected={selected} changed={changed} onOpen={onOpen} depth={depth + 1} />
              </div>
            </details>
          ) : (
            <button type="button" title={path} aria-pressed={path === selected}
              aria-label={changed.has(path) ? `${path}, modified` : path}
              className="flex w-full items-baseline justify-between gap-2 break-all rounded px-2 py-1.5 text-left hover:bg-neutral-100 focus-visible:outline-2 aria-pressed:bg-neutral-200 aria-pressed:font-semibold"
              onClick={() => onOpen(path)}>
              <span>{name}</span>
              {changed.has(path) && <span title="Modified" aria-hidden="true">●</span>}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** @param {{files: {path: string}[], selected: string, changed: Set<string>, onOpen: (path: string) => void}} props */
export default function ProjectFiles({ files, selected, changed, onOpen }) {
  const tree = useMemo(() => fileTree(files), [files]);
  return (
    <section aria-labelledby="project-files-title">
      <h2 className="px-2 pb-2 font-semibold" id="project-files-title">Project files</h2>
      <div className="max-h-96 overflow-y-auto px-1.5 py-1 font-mono text-sm">
        <Branch nodes={tree} selected={selected} changed={changed} onOpen={onOpen} />
      </div>
    </section>
  );
}
