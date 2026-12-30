function inlineCode(text) {
  return text.split(/(`[^`\n]+`)/g).map((part, index) => (
    part.startsWith('`') && part.endsWith('`') && part.length > 2
      ? <code key={index} className="rounded bg-neutral-200/75 px-1 py-0.5 font-mono text-[0.9em] text-neutral-950">{part.slice(1, -1)}</code>
      : part
  ));
}

function blocks(text) {
  const sections = [];
  let current = null;
  let fenced = false;
  function append(type, line) {
    if (current?.type !== type) {
      current = { type, lines: [] };
      sections.push(current);
    }
    current.lines.push(line);
  }

  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('```')) {
      fenced = !fenced;
      current = null;
      continue;
    }
    if (fenced) { append('code', line); continue; }
    if (!line.trim()) { current = null; continue; }
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    const item = /^\s*([-*]|\d+\.)\s+(.+)$/.exec(line);
    if (heading) { current = null; append('heading', heading[1]); current = null; }
    else if (item) append(item[1].length === 1 ? 'list' : 'ordered', item[2]);
    else append('text', line);
  }
  return sections;
}

/** @param {{ text: string, title: string }} props */
export default function TaskBrief({ text, title }) {
  return (
    <div className="space-y-3 break-words text-sm leading-relaxed text-neutral-700">
      {blocks(text).map(({ type, lines }, index) => {
        if (type === 'heading') {
          if (!index && lines[0] === title) return null;
          return <h3 className="font-semibold text-neutral-950" key={index}>{inlineCode(lines[0])}</h3>;
        }
        if (type === 'code') return <pre className="overflow-auto rounded bg-neutral-100 p-2 text-xs" key={index}>{lines.join('\n')}</pre>;
        if (type === 'list' || type === 'ordered') {
          const List = type === 'ordered' ? 'ol' : 'ul';
          return <List className={`ml-4 space-y-1 ${type === 'ordered' ? 'list-decimal' : 'list-disc'}`} key={index}>
            {lines.map((line, item) => <li key={item}>{inlineCode(line)}</li>)}
          </List>;
        }
        return <p className="whitespace-pre-wrap" key={index}>{inlineCode(lines.join('\n'))}</p>;
      })}
    </div>
  );
}
