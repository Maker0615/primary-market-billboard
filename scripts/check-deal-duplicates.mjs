// 全库重复交易硬门槛：任何高置信重复都以非零退出，阻止自动发布。
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectDuplicateDeals } from './daily-update.mjs';

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'deals');
const deals = readdirSync(DATA_DIR)
  .filter((file) => /^d\d+\.json$/.test(file))
  .map((file) => JSON.parse(readFileSync(path.join(DATA_DIR, file), 'utf8')))
  .sort((a, b) => a.id - b.id);

const duplicates = collectDuplicateDeals(deals);
for (const hit of duplicates) {
  console.error(`× d${hit.existing.id} ${hit.existing.co} ↔ d${hit.later.id} ${hit.later.co}: ${hit.reason}`);
}
if (duplicates.length) {
  console.error(`全库 ${deals.length} 条记录中发现 ${duplicates.length} 对高置信重复，发布已阻止。`);
  process.exit(1);
}
console.log(`✓ 全库 ${deals.length} 条记录通过重复交易检查`);
