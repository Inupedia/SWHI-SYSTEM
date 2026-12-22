import { toAsciiWatermarkBanner, watermarkPngBuffer } from './watermark-png.js';

export { watermarkPngBuffer };

function toUtf16BeHex(text: string): string {
  const buf = Buffer.alloc(2 + text.length * 2);
  buf.writeUInt16BE(0xfeff, 0);
  for (let i = 0; i < text.length; i += 1) {
    buf.writeUInt16BE(text.charCodeAt(i), 2 + i * 2);
  }
  return buf.toString('hex').toUpperCase();
}

function escapePdfLiteral(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Appends an ISO 32000-1 incremental PDF update overlaying diagonal translucent CJK + ASCII
 * vector watermarks onto every `/Type /Page` object in `pdfBuffer`.
 */
export function watermarkPdfBuffer(pdfBuffer: Buffer, watermarkText: string): Buffer {
  const raw = pdfBuffer.toString('latin1');
  if (!raw.startsWith('%PDF-')) {
    return pdfBuffer;
  }

  const startxrefMatch = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(raw);
  const rootMatch = /\/Root\s+(\d+\s+\d+\s+R)/.exec(raw);
  if (!startxrefMatch || !rootMatch) {
    const stamp = `\n% SWHI-WATERMARK: ${watermarkText}\n`;
    return Buffer.concat([pdfBuffer, Buffer.from(stamp, 'utf8')]);
  }

  const prevXrefOffset = Number(startxrefMatch[1]);
  const rootRef = rootMatch[1]!;

  const objectRegex = /(\d+)\s+0\s+obj\b([\s\S]*?)endobj\b/g;
  let maxObjId = 0;
  const pageObjects: Array<{ id: number; body: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = objectRegex.exec(raw)) !== null) {
    const id = Number(match[1]);
    const body = match[2]!;
    if (id > maxObjId) maxObjId = id;
    if (/\/Type\s*\/Page\b(?!s)/.test(body)) {
      pageObjects.push({ id, body });
    }
  }

  if (pageObjects.length === 0) {
    const stamp = `\n% SWHI-WATERMARK: ${watermarkText}\n`;
    return Buffer.concat([pdfBuffer, Buffer.from(stamp, 'utf8')]);
  }

  const gsObjId = maxObjId + 1;
  const helvFontId = maxObjId + 2;
  const cjkDescFontId = maxObjId + 3;
  const cjkType0FontId = maxObjId + 4;
  const streamObjId = maxObjId + 5;
  const nextSize = streamObjId + 1;

  const asciiLine = escapePdfLiteral(toAsciiWatermarkBanner(watermarkText));
  const utf16Hex = toUtf16BeHex(watermarkText);

  const positions = [
    [70, 160],
    [70, 420],
    [70, 680],
  ] as const;
  const streamOps: string[] = ['q', '/GSWm gs', '0.45 0.48 0.54 rg'];
  for (const [x, y] of positions) {
    streamOps.push(
      `BT /FSwCjk 14 Tf 0.866 0.5 -0.5 0.866 ${x} ${y} Tm <${utf16Hex}> Tj ET`,
      `BT /FSwAsc 11 Tf 0.866 0.5 -0.5 0.866 ${x + 12} ${y - 20} Tm (${asciiLine}) Tj ET`
    );
  }
  streamOps.push('Q');
  const streamContent = Buffer.from(streamOps.join('\n'), 'latin1');

  const newObjects: Array<{ id: number; data: Buffer }> = [
    {
      id: gsObjId,
      data: Buffer.from(`${gsObjId} 0 obj\n<< /Type /ExtGState /ca 0.18 /CA 0.18 >>\nendobj\n`, 'latin1'),
    },
    {
      id: helvFontId,
      data: Buffer.from(
        `${helvFontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
        'latin1'
      ),
    },
    {
      id: cjkDescFontId,
      data: Buffer.from(
        `${cjkDescFontId} 0 obj\n<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> >>\nendobj\n`,
        'latin1'
      ),
    },
    {
      id: cjkType0FontId,
      data: Buffer.from(
        `${cjkType0FontId} 0 obj\n<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UTF16-H /DescendantFonts [${cjkDescFontId} 0 R] >>\nendobj\n`,
        'latin1'
      ),
    },
    {
      id: streamObjId,
      data: Buffer.concat([
        Buffer.from(`${streamObjId} 0 obj\n<< /Length ${streamContent.length} >>\nstream\n`, 'latin1'),
        streamContent,
        Buffer.from('\nendstream\nendobj\n', 'latin1'),
      ]),
    },
  ];

  for (const page of pageObjects) {
    let updatedBody = page.body;
    if (/\/Contents\s*\[([^\]]*)\]/.test(updatedBody)) {
      updatedBody = updatedBody.replace(
        /\/Contents\s*\[([^\]]*)\]/,
        (_m, inner: string) => `/Contents [${inner.trim()} ${streamObjId} 0 R]`
      );
    } else if (/\/Contents\s+(\d+\s+\d+\s+R)/.test(updatedBody)) {
      updatedBody = updatedBody.replace(
        /\/Contents\s+(\d+\s+\d+\s+R)/,
        (_m, ref: string) => `/Contents [${ref} ${streamObjId} 0 R]`
      );
    } else {
      updatedBody = updatedBody.replace(/>>\s*$/, ` /Contents [${streamObjId} 0 R] >>`);
    }

    if (/\/Resources\s*<</.test(updatedBody)) {
      if (/\/Font\s*<</.test(updatedBody)) {
        updatedBody = updatedBody.replace(
          /\/Font\s*<</,
          `/Font << /FSwAsc ${helvFontId} 0 R /FSwCjk ${cjkType0FontId} 0 R `
        );
      } else {
        updatedBody = updatedBody.replace(
          /\/Resources\s*<</,
          `/Resources << /Font << /FSwAsc ${helvFontId} 0 R /FSwCjk ${cjkType0FontId} 0 R >> `
        );
      }
      if (/\/ExtGState\s*<</.test(updatedBody)) {
        updatedBody = updatedBody.replace(/\/ExtGState\s*<</, `/ExtGState << /GSWm ${gsObjId} 0 R `);
      } else {
        updatedBody = updatedBody.replace(
          /\/Resources\s*<</,
          `/Resources << /ExtGState << /GSWm ${gsObjId} 0 R >> `
        );
      }
    }

    newObjects.push({
      id: page.id,
      data: Buffer.from(`${page.id} 0 obj${updatedBody}endobj\n`, 'latin1'),
    });
  }

  newObjects.sort((a, b) => a.id - b.id);
  const chunks: Buffer[] = [pdfBuffer, Buffer.from('\n', 'latin1')];
  let cursor = pdfBuffer.length + 1;
  const offsets = new Map<number, number>();
  for (const obj of newObjects) {
    offsets.set(obj.id, cursor);
    chunks.push(obj.data);
    cursor += obj.data.length;
  }

  const xrefOffset = cursor;
  const xrefLines: string[] = ['xref'];
  let idx = 0;
  while (idx < newObjects.length) {
    const startId = newObjects[idx]!.id;
    let endIdx = idx;
    while (
      endIdx + 1 < newObjects.length &&
      newObjects[endIdx + 1]!.id === newObjects[endIdx]!.id + 1
    ) {
      endIdx += 1;
    }
    const count = endIdx - idx + 1;
    xrefLines.push(`${startId} ${count}`);
    for (let k = idx; k <= endIdx; k += 1) {
      const off = String(offsets.get(newObjects[k]!.id)!).padStart(10, '0');
      xrefLines.push(`${off} 00000 n `);
    }
    idx = endIdx + 1;
  }
  xrefLines.push(
    'trailer',
    `<< /Size ${nextSize} /Root ${rootRef} /Prev ${prevXrefOffset} >>`,
    'startxref',
    String(xrefOffset),
    '%%EOF\n'
  );
  chunks.push(Buffer.from(xrefLines.join('\n'), 'latin1'));
  return Buffer.concat(chunks);
}

/**
 * Injects a visible diagonal `TEXT` watermark entity into an AutoCAD DXF stream.
 */
export function watermarkDxfBuffer(dxfBuffer: Buffer, watermarkText: string): Buffer {
  const raw = dxfBuffer.toString('utf8');
  const cleanLabel = watermarkText.replace(/[\r\n]+/g, ' ');
  const entityBlock = [
    '0',
    'TEXT',
    '8',
    'SWHI_WATERMARK',
    '10',
    '40.0',
    '20',
    '40.0',
    '30',
    '0.0',
    '40',
    '14.0',
    '50',
    '25.0',
    '1',
    cleanLabel,
  ].join('\n');

  const entitiesMarker = /\n0\r?\nSECTION\r?\n\s*2\r?\nENTITIES\r?\n/;
  const match = entitiesMarker.exec(raw);
  if (match && match.index !== undefined) {
    const insertPos = match.index + match[0].length;
    return Buffer.from(`${raw.slice(0, insertPos)}${entityBlock}\n${raw.slice(insertPos)}`, 'utf8');
  }
  return Buffer.from(`999\nSWHI-WATERMARK: ${cleanLabel}\n${raw}`, 'utf8');
}

export function watermarkPlainTextBuffer(textBuffer: Buffer, watermarkText: string): Buffer {
  const header = `/* [SWHI 受控访问水印] ${watermarkText} */\n\n`;
  return Buffer.concat([Buffer.from(header, 'utf8'), textBuffer]);
}

export function watermarkWorksheetJsonBuffer(jsonBuffer: Buffer, watermarkText: string): Buffer {
  try {
    const parsed = JSON.parse(jsonBuffer.toString('utf8')) as Record<string, unknown>;
    return Buffer.from(
      JSON.stringify({
        ...parsed,
        watermark: watermarkText,
      }),
      'utf8'
    );
  } catch {
    return jsonBuffer;
  }
}

export function canInlineWatermarkExtension(extension: string, mimeType: string): boolean {
  const ext = extension.toLowerCase().replace(/^\./, '');
  const mime = mimeType.toLowerCase();
  if (ext === 'pdf' || mime === 'application/pdf') return true;
  if (ext === 'png' || mime === 'image/png') return true;
  if (['jpg', 'jpeg', 'webp', 'gif', 'bmp'].includes(ext) || mime.startsWith('image/')) return true;
  if (ext === 'dxf' || mime.includes('dxf')) return true;
  if (
    ['txt', 'md', 'csv', 'json', 'log', 'xml', 'yaml', 'yml'].includes(ext) ||
    mime.startsWith('text/') ||
    mime === 'application/json'
  ) {
    return true;
  }
  return false;
}

export function applyServerWatermark(
  rawBytes: Buffer,
  params: { extension: string; mimeType: string; watermarkText: string }
): Buffer {
  const ext = params.extension.toLowerCase().replace(/^\./, '');
  const mime = params.mimeType.toLowerCase();
  if (ext === 'pdf' || mime === 'application/pdf') {
    return watermarkPdfBuffer(rawBytes, params.watermarkText);
  }
  if (ext === 'png' || mime === 'image/png') {
    return watermarkPngBuffer(rawBytes, params.watermarkText);
  }
  if (ext === 'dxf' || mime.includes('dxf')) {
    return watermarkDxfBuffer(rawBytes, params.watermarkText);
  }
  if (
    ['txt', 'md', 'csv', 'json', 'log', 'xml', 'yaml', 'yml'].includes(ext) ||
    mime.startsWith('text/') ||
    mime === 'application/json'
  ) {
    return watermarkPlainTextBuffer(rawBytes, params.watermarkText);
  }
  return rawBytes;
}
