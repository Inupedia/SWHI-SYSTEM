import type { FsEntry } from '@swhi/file-system-contracts';

/** Minimal one-page PDF for demo Quick Look / pdf.js. */
const MINIMAL_PDF = `%PDF-1.4
1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj
2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj
3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 297] /Contents 4 0 R /Resources<< /Font<< /F1 5 0 R >> >> >>endobj
4 0 obj<< /Length 68 >>stream
BT /F1 18 Tf 72 200 Td (SWHI demo PDF) Tj ET
endstream
endobj
5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000266 00000 n 
0000000385 00000 n 
trailer<< /Size 6 /Root 1 0 R >>
startxref
462
%%EOF
`;

function svgPlaceholder(label: string, fill: string): string {
  const safe = label.replace(/[<>&"']/g, '');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
  <rect width="640" height="480" fill="${fill}"/>
  <text x="320" y="240" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#111">${safe}</text>
</svg>`;
}

export function demoContentForEntry(entry: FsEntry): { body: Buffer; contentType: string } {
  const name = entry.name;
  const mime = entry.mimeType ?? '';

  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(name)) {
    return {
      body: Buffer.from(svgPlaceholder(name, '#e8eef5'), 'utf8'),
      contentType: 'image/svg+xml',
    };
  }

  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) {
    return {
      body: Buffer.from(MINIMAL_PDF, 'utf8'),
      contentType: 'application/pdf',
    };
  }

  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    /\.(md|txt|csv|json|ts|tsx|js|css|html)$/i.test(name)
  ) {
    const body = `# ${name}\n\nSWHI filesystem-api demo content.\nMIME: ${mime || 'text/plain'}\n`;
    return {
      body: Buffer.from(body, 'utf8'),
      contentType: mime.startsWith('text/') ? mime : 'text/plain; charset=utf-8',
    };
  }

  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a)$/i.test(name)) {
    return {
      body: Buffer.from('SWHI demo: audio bytes not embedded; use local blob for real media.\n', 'utf8'),
      contentType: 'text/plain; charset=utf-8',
    };
  }

  if (mime.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(name)) {
    return {
      body: Buffer.from('SWHI demo: video bytes not embedded; use local blob for real media.\n', 'utf8'),
      contentType: 'text/plain; charset=utf-8',
    };
  }

  return {
    body: Buffer.from(`SWHI demo binary placeholder for ${name}\n`, 'utf8'),
    contentType: 'application/octet-stream',
  };
}
