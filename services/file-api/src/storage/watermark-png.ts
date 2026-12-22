import zlib from 'node:zlib';

const FONT_5X7: Readonly<Record<string, readonly number[]>> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '-': [0, 0, 0, 31, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 12, 12],
  ':': [0, 12, 12, 0, 12, 12, 0],
  '/': [1, 2, 4, 8, 16, 0, 0],
  '(': [6, 8, 16, 16, 16, 8, 6],
  ')': [12, 2, 1, 1, 1, 2, 12],
  '|': [4, 4, 4, 4, 4, 4, 4],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 6, 8, 16, 31],
  '3': [31, 2, 4, 6, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [28, 18, 17, 17, 17, 18, 28],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  _: [0, 0, 0, 0, 0, 0, 31],
};

export function toAsciiWatermarkBanner(watermarkText: string): string {
  const ascii = watermarkText
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7e]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  return ascii ? `SWHI ${ascii}` : 'SWHI CONTROLLED PREVIEW';
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC32_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Watermarks a PNG image buffer:
 * 1. Embeds UTF-8 `iTXt` chunk (`SWHI-Watermark`) carrying full CJK provenance.
 * 2. For standard 8-bit RGB/RGBA non-interlaced PNGs, composites a tiled translucent pixel
 *    watermark directly onto the image scanlines so saving the image retains visible pixels.
 */
export function watermarkPngBuffer(pngBuffer: Buffer, watermarkText: string): Buffer {
  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (pngBuffer.length < 24 || !pngBuffer.subarray(0, 8).equals(PNG_SIG)) {
    return pngBuffer;
  }

  const chunks: Array<{ type: string; data: Buffer }> = [];
  let offset = 8;
  while (offset + 8 <= pngBuffer.length) {
    const len = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString('ascii');
    if (offset + 12 + len > pngBuffer.length) break;
    const data = pngBuffer.subarray(offset + 8, offset + 8 + len);
    chunks.push({ type, data });
    offset += 12 + len;
    if (type === 'IEND') break;
  }

  const ihdr = chunks.find((c) => c.type === 'IHDR');
  if (!ihdr || ihdr.data.length < 13) return pngBuffer;

  const width = ihdr.data.readUInt32BE(0);
  const height = ihdr.data.readUInt32BE(4);
  const bitDepth = ihdr.data[8];
  const colorType = ihdr.data[9];
  const interlace = ihdr.data[12];

  const itxtPayload = Buffer.concat([
    Buffer.from('SWHI-Watermark\0\0\0\0\0', 'latin1'),
    Buffer.from(watermarkText, 'utf8'),
  ]);
  const itxtChunk = makePngChunk('iTXt', itxtPayload);

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
  if (bitDepth === 8 && bpp > 0 && interlace === 0 && width >= 16 && height >= 16 && width * height <= 16_000_000) {
    try {
      const idatCompressed = Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data));
      const rawScanlines = zlib.inflateSync(idatCompressed);
      const stride = width * bpp;
      if (rawScanlines.length === height * (1 + stride)) {
        const pixels = Buffer.alloc(height * stride);
        for (let y = 0; y < height; y += 1) {
          const filterType = rawScanlines[y * (1 + stride)]!;
          const srcRow = y * (1 + stride) + 1;
          const dstRow = y * stride;
          for (let x = 0; x < stride; x += 1) {
            const rawByte = rawScanlines[srcRow + x]!;
            const left = x >= bpp ? pixels[dstRow + x - bpp]! : 0;
            const up = y > 0 ? pixels[dstRow - stride + x]! : 0;
            const upLeft = y > 0 && x >= bpp ? pixels[dstRow - stride + x - bpp]! : 0;
            let val = rawByte;
            if (filterType === 1) val = (rawByte + left) & 0xff;
            else if (filterType === 2) val = (rawByte + up) & 0xff;
            else if (filterType === 3) val = (rawByte + ((left + up) >> 1)) & 0xff;
            else if (filterType === 4) val = (rawByte + paethPredictor(left, up, upLeft)) & 0xff;
            pixels[dstRow + x] = val;
          }
        }

        const banner = toAsciiWatermarkBanner(watermarkText);
        const scale = Math.max(1, Math.min(3, Math.floor(width / 320)));
        const charW = 6 * scale;
        const charH = 8 * scale;
        const tileW = Math.max(banner.length * charW + 32 * scale, 120);
        const tileH = Math.max(charH * 5, 48);

        for (let ty = Math.floor(tileH / 3); ty < height; ty += tileH) {
          for (let tx = 8; tx < width; tx += tileW) {
            for (let ci = 0; ci < banner.length; ci += 1) {
              const glyph = FONT_5X7[banner[ci]!] ?? FONT_5X7[' ']!;
              for (let gy = 0; gy < 7; gy += 1) {
                const rowBits = glyph[gy]!;
                for (let gx = 0; gx < 5; gx += 1) {
                  if (((rowBits >> (4 - gx)) & 1) === 0) continue;
                  for (let sy = 0; sy < scale; sy += 1) {
                    for (let sx = 0; sx < scale; sx += 1) {
                      const px = tx + ci * charW + gx * scale + sx;
                      const py = ty + gy * scale + sy - Math.floor((ci * charW) / 6);
                      if (px < 0 || px >= width || py < 0 || py >= height) continue;
                      const pIdx = (py * width + px) * bpp;
                      const lum = (pixels[pIdx]! + pixels[pIdx + 1]! + pixels[pIdx + 2]!) / 3;
                      const target = lum > 128 ? 36 : 232;
                      pixels[pIdx] = Math.round(pixels[pIdx]! * 0.62 + target * 0.38);
                      pixels[pIdx + 1] = Math.round(pixels[pIdx + 1]! * 0.62 + target * 0.38);
                      pixels[pIdx + 2] = Math.round(pixels[pIdx + 2]! * 0.62 + target * 0.38);
                    }
                  }
                }
              }
            }
          }
        }

        const outScanlines = Buffer.alloc(height * (1 + stride));
        for (let y = 0; y < height; y += 1) {
          outScanlines[y * (1 + stride)] = 0;
          pixels.copy(outScanlines, y * (1 + stride) + 1, y * stride, (y + 1) * stride);
        }
        const newIdat = makePngChunk('IDAT', zlib.deflateSync(outScanlines));
        const outChunks: Buffer[] = [PNG_SIG];
        let idatEmitted = false;
        for (const c of chunks) {
          if (c.type === 'IDAT') {
            if (!idatEmitted) {
              outChunks.push(itxtChunk, newIdat);
              idatEmitted = true;
            }
            continue;
          }
          outChunks.push(makePngChunk(c.type, c.data));
        }
        return Buffer.concat(outChunks);
      }
    } catch {
      // Fall through to metadata chunk injection if malformed scanline
    }
  }

  const out: Buffer[] = [PNG_SIG];
  for (const c of chunks) {
    if (c.type === 'IEND') {
      out.push(itxtChunk);
    }
    out.push(makePngChunk(c.type, c.data));
  }
  return Buffer.concat(out);
}
