import fs from 'node:fs';
import path from 'node:path';
import type { AttachmentItem } from '@sextant/core';

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

function inferMimeType(ext: string): string {
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.pdf':
      return 'application/pdf';
    case '.docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case '.xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case '.xls':
      return 'application/vnd.ms-excel';
    default:
      return 'text/plain';
  }
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  // Pure JS pdfjs-dist legacy build (zero native C++ deps)
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as {
    getDocument: (src: { data: Uint8Array; useWorkerFetch?: boolean; isEvalSupported?: boolean }) => {
      promise: Promise<{
        numPages: number;
        getPage: (n: number) => Promise<{
          getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
        }>;
      }>;
    };
  };
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false
  }).promise;

  const maxPages = Math.min(doc.numPages, 40);
  const pages: string[] = [];
  for (let p = 1; p <= maxPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => item.str || '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      pages.push(`[第 ${p} 页]\n${text}`);
    }
  }
  if (doc.numPages > maxPages) {
    pages.push(`\n...（共 ${doc.numPages} 页，已提取前 ${maxPages} 页）`);
  }
  return pages.join('\n\n') || '（未能从该 PDF 中提取到文本，可能是纯图片扫描件）';
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  const mammoth = await import('mammoth');
  const res = await mammoth.extractRawText({ buffer });
  return (res.value || '').trim() || '（Word 文档内容为空）';
}

async function extractSpreadsheetText(buffer: Buffer): Promise<string> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames.slice(0, 6)) {
    const sheet = wb.Sheets[sheetName];
    const csv = XLSX.utils.sheet_to_csv(sheet).trim();
    if (csv) {
      parts.push(`### 工作表：${sheetName}\n${csv.slice(0, 8000)}`);
    }
  }
  return parts.join('\n\n') || '（表格内容为空）';
}

export async function parseBufferToAttachment(input: {
  name: string;
  mimeType?: string;
  buffer: Buffer;
}): Promise<AttachmentItem> {
  const ext = path.extname(input.name).toLowerCase();
  const mimeType = input.mimeType || inferMimeType(ext);
  const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (IMAGE_EXTS.has(ext) || mimeType.startsWith('image/')) {
    const base64 = input.buffer.toString('base64');
    return {
      id,
      name: input.name,
      kind: 'image',
      mimeType,
      size: input.buffer.length,
      dataUrl: `data:${mimeType};base64,${base64}`
    };
  }

  let textContent = '';
  try {
    if (ext === '.pdf') {
      textContent = await extractPdfText(input.buffer);
    } else if (ext === '.docx') {
      textContent = await extractDocxText(input.buffer);
    } else if (ext === '.xlsx' || ext === '.xls') {
      textContent = await extractSpreadsheetText(input.buffer);
    } else {
      textContent = input.buffer.toString('utf8');
    }
  } catch (err) {
    textContent = `（文件解析失败：${err instanceof Error ? err.message : String(err)}）`;
  }

  const maxChars = 24000;
  if (textContent.length > maxChars) {
    textContent = `${textContent.slice(0, maxChars)}\n\n...（文件较长，已截断前 ${maxChars} 字）`;
  }

  return {
    id,
    name: input.name,
    kind: 'text',
    mimeType,
    size: input.buffer.length,
    textContent
  };
}

export async function parseFilePathToAttachment(filePath: string): Promise<AttachmentItem> {
  const buffer = fs.readFileSync(filePath);
  const name = path.basename(filePath);
  return parseBufferToAttachment({ name, buffer });
}
