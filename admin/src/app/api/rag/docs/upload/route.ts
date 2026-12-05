/**
 * 知识文档上传：存到 rag/docs/，随后由 /api/rag/docs 触发解析。
 * 只落盘、不解析，解析与生成都交给 RAG 服务，避免后台进程被长任务占住。
 */
import fs from 'node:fs';
import path from 'node:path';
import { ok, fail, preflight } from '@/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function OPTIONS() { return preflight(); }

const ALLOWED = new Set(['.pdf', '.docx', '.xlsx', '.xlsm', '.csv', '.md', '.txt']);
const MAX_BYTES = 25 * 1024 * 1024;
const DOCS_DIR = path.resolve(process.cwd(), '..', 'rag', 'docs');

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const files = form.getAll('files').filter((f): f is File => f instanceof File);
    if (!files.length) return fail(400, '没有收到文件');

    fs.mkdirSync(DOCS_DIR, { recursive: true });
    const saved: string[] = [];
    for (const f of files) {
      const ext = path.extname(f.name).toLowerCase();
      if (!ALLOWED.has(ext)) {
        return fail(400, `不支持的格式：${f.name}（支持 ${[...ALLOWED].join(' / ')}）`);
      }
      if (f.size > MAX_BYTES) return fail(400, `${f.name} 超过 25MB`);
      // 只保留文件名本身，防止 ../ 越界写入
      const safe = path.basename(f.name).replace(/[\\/:*?"<>|]/g, '_');
      fs.writeFileSync(path.join(DOCS_DIR, safe), Buffer.from(await f.arrayBuffer()));
      saved.push(safe);
    }
    return ok({ saved, dir: DOCS_DIR });
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : String(e));
  }
}
