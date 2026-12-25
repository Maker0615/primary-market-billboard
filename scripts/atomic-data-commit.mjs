import {
  copyFileSync,
  existsSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

function normalizedWrites(writes) {
  const entries = writes instanceof Map ? writes.entries() : writes;
  const result = [];
  const seen = new Set();
  for (const [file, content] of entries ?? []) {
    if (typeof file !== 'string' || !file) throw new Error('原子提交需要非空文件路径');
    if (typeof content !== 'string' && !Buffer.isBuffer(content)) {
      throw new Error(`原子提交内容必须是字符串或 Buffer: ${file}`);
    }
    const target = path.resolve(file);
    if (seen.has(target)) throw new Error(`原子提交目标重复: ${file}`);
    seen.add(target);
    result.push({ target, content });
  }
  return result;
}

function removeIfPresent(file) {
  rmSync(file, { force: true });
}

/**
 * 所有内容先写同目录暂存文件；备份齐全后才进入提交阶段。
 * 提交或最终审计任一步失败，已替换与新建文件都恢复到调用前的字节状态。
 */
export async function commitAtomicFiles(writes, finalAudit = async () => {}) {
  const entries = normalizedWrites(writes);
  if (!entries.length) {
    await finalAudit();
    return { files: 0 };
  }
  const token = `${process.pid}-${randomUUID()}`;
  const prepared = [];
  const applied = [];
  const preservedBackups = new Set();
  try {
    // 暂存和备份均在目标文件同目录，rename 不跨卷，也不会先暴露部分 JSON 内容。
    for (const entry of entries) {
      const directory = path.dirname(entry.target);
      const basename = path.basename(entry.target);
      const staged = path.join(directory, `.${basename}.${token}.stage`);
      const backup = path.join(directory, `.${basename}.${token}.backup`);
      const existed = existsSync(entry.target);
      prepared.push({ ...entry, staged, backup, existed });
      writeFileSync(staged, entry.content, { flag: 'wx' });
      if (existed) copyFileSync(entry.target, backup);
    }

    try {
      for (const entry of prepared) {
        renameSync(entry.staged, entry.target);
        applied.push(entry);
      }
      await finalAudit();
    } catch (error) {
      const rollbackErrors = [];
      for (const entry of [...applied].reverse()) {
        try {
          if (entry.existed) {
            removeIfPresent(entry.target);
            renameSync(entry.backup, entry.target);
          } else {
            removeIfPresent(entry.target);
          }
        } catch (rollbackError) {
          preservedBackups.add(entry.backup);
          rollbackErrors.push(rollbackError);
        }
      }
      if (rollbackErrors.length) {
        throw new AggregateError([error, ...rollbackErrors], `原子提交失败且回滚未完整完成；恢复备份保留在：${[...preservedBackups].join('、')}`);
      }
      throw error;
    }
    return { files: prepared.length };
  } finally {
    for (const entry of prepared) {
      removeIfPresent(entry.staged);
      if (!preservedBackups.has(entry.backup)) removeIfPresent(entry.backup);
    }
  }
}
