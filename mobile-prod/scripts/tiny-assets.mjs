// TinyASR: prepare assets
// Использование: node tiny-assets.mjs [--from <локальная checkout upstream>]
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const BASE_URL = 'https://raw.githubusercontent.com/dkaraush/tinyasr/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/';
const OUT_DIR = fileURLToPath(new URL('../public/tinyasr/c2e03f2/', import.meta.url));
const TIMEOUT_MS = 180_000;
const ASSETS = {
  'web/tinyasr.wasm': 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',
  'models/en-ru-uk.tzf.gz': '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53',
  'models/silero_vad.onnx.gz': '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
};

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function isValid(file, hash) {
  try {
    return sha256(await readFile(file)) === hash;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function download(path) {
  const response = await fetch(BASE_URL + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function prepare(path, hash, from) {
  const name = basename(path);
  const target = join(OUT_DIR, name);
  if (await isValid(target, hash)) {
    console.log(`TinyASR: ${name} — пропуск`);
    return;
  }

  const data = from ? await readFile(join(from, path)) : await download(path);
  const actual = sha256(data);
  if (actual !== hash) throw new Error(`SHA-256 не совпал: ожидался ${hash}, получен ${actual}`);

  const temp = join(OUT_DIR, `.${name}.${process.pid}.tmp`);
  try {
    await writeFile(temp, data);
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true });
  }
  console.log(`TinyASR: ${name} — готово`);
}

const { values } = parseArgs({ options: { from: { type: 'string' } } });
if (values.from === '') throw new Error('TinyASR: пустой путь в --from');
const from = values.from && resolve(values.from);

await mkdir(OUT_DIR, { recursive: true });
for (const [path, hash] of Object.entries(ASSETS)) {
  try {
    await prepare(path, hash, from);
  } catch (error) {
    throw new Error(`TinyASR: не удалось подготовить ${path}: ${error.message}`, { cause: error });
  }
}
