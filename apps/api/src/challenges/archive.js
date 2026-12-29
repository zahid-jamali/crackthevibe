import { TextDecoder } from 'node:util';
import { WritableStream } from 'node:stream/web';
import { TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipReader, ZipWriter } from '@zip.js/zip.js';
import { isProjectPath } from '@crackthevibe/challenge-contract';
import { hiddenReport, manifest, maxBundleFiles, maxFileBytes, maxPackageBytes, project } from './schema.js';

const metadataPaths = ['manifest.json', 'requirements.md', 'hidden/report.json'];
const folders = [['starter', 'files'], ['reference', 'solution'], ['hidden/tests', 'tests']];
const maxEntries = 512;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const zipOptions = { useWebWorkers: false };

function checkPath(filename, directory, entries, paths) {
  const name = directory ? filename.replace(/\/$/, '') : filename;
  const root = folders.find(([folder]) => name.startsWith(`${folder}/`));
  const relative = root && name.slice(root[0].length + 1);
  const allowed = directory
    ? name === 'hidden' || folders.some(([folder]) => name === folder) || Boolean(root && isProjectPath(relative))
    : metadataPaths.includes(name) || Boolean(root && isProjectPath(relative));
  if (!allowed || entries.has(name.toLowerCase())) throw new Error('Invalid archive path');
  entries.add(name.toLowerCase());

  const parts = name.split('/');
  for (let count = 1; count <= parts.length; count++) {
    const prefix = parts.slice(0, count).join('/');
    const key = prefix.toLowerCase();
    const isDirectory = count < parts.length || directory;
    const previous = paths.get(key);
    if (previous && (previous.prefix !== prefix || previous.isDirectory !== isDirectory)) throw new Error('Conflicting archive paths');
    paths.set(key, { prefix, isDirectory });
  }
  return { name, bundle: root?.[1], path: relative };
}

async function readText(entry, signal) {
  const output = new Uint8Array(entry.uncompressedSize);
  let offset = 0;
  await entry.getData(new WritableStream({
    write(chunk) {
      if (offset + chunk.length > output.length) throw new Error('Archive entry exceeds its declared size');
      output.set(chunk, offset);
      offset += chunk.length;
    },
  }), { signal });
  if (offset !== output.length) throw new Error('Incomplete archive entry');
  return decoder.decode(output);
}

function readJson(text, validator) {
  return validator.parse(JSON.parse(text.replace(/^\uFEFF/, '')));
}

/** @param {Uint8Array} bytes Raw, size-limited private challenge archive. */
export async function readChallengeArchive(bytes) {
  if (bytes.length > maxPackageBytes) return { status: 413 };
  const zip = new ZipReader(new Uint8ArrayReader(bytes), {
    ...zipOptions, strictness: 'strict', checkCrc32: true, checkOverlappingEntry: true,
  });
  const entries = new Set();
  const paths = new Map();
  const metadata = new Map();
  const bundles = { files: [], solution: [], tests: [] };
  const files = [];
  let declaredBytes = 0;
  const signal = AbortSignal.timeout(5000);
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      if (entries.size >= maxEntries) return { status: 413 };
      const mode = entry.unixMode & 0o170000;
      if (entry.encrypted || (mode && mode !== (entry.directory ? 0o040000 : 0o100000))) return { status: 400 };
      const position = checkPath(entry.filename, entry.directory, entries, paths);
      const size = entry.uncompressedSize;
      if (!Number.isSafeInteger(size) || size < 0) return { status: 400 };
      if (entry.directory) {
        if (size !== 0) return { status: 400 };
        continue;
      }
      if (entry.compressionMethod !== 0 && entry.compressionMethod !== 8) return { status: 400 };
      declaredBytes += size;
      if (size > maxFileBytes || declaredBytes > maxPackageBytes || files.length >= maxBundleFiles + metadataPaths.length) return { status: 413 };
      files.push({ entry, ...position });
    }
    for (const { entry, name, bundle, path } of files) {
      const content = await readText(entry, signal);
      if (bundle) bundles[bundle].push({ path, content });
      else metadata.set(name, content);
    }
    if (metadataPaths.some((name) => !metadata.has(name))) return { status: 400 };
    const { challenge: { description, ...details } } = readJson(metadata.get('manifest.json'), manifest);
    const report = readJson(metadata.get('hidden/report.json'), hiddenReport);
    const parsed = project.safeParse({
      ...details, summary: description, requirements: metadata.get('requirements.md'), ...bundles, issues: report.issues,
    });
    return parsed.success ? { data: parsed.data } : { status: 400 };
  } catch {
    return { status: 400 };
  } finally {
    await zip.close();
  }
}

/** @param {{path: string, content: string}[]} files Learner-visible project files only. */
export async function writeStarterArchive(files) {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { ...zipOptions, level: 0 });
  for (const { path, content } of files) await zip.add(path, new TextReader(content));
  return zip.close();
}
