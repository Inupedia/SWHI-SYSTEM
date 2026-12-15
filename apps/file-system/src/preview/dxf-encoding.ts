const headerBytes = 32 * 1024;
const encodings: Record<string, string> = {
  ANSI_936: 'gb18030',
  ANSI_950: 'big5',
  ANSI_932: 'shift_jis',
  ANSI_949: 'euc-kr',
  ANSI_1250: 'windows-1250',
  ANSI_1251: 'windows-1251',
  ANSI_1252: 'windows-1252',
};

export async function detectDxfEncoding(
  url: string,
  file: File | null | undefined,
  signal: AbortSignal
): Promise<string> {
  let header: string;
  if (file) {
    header = await file.slice(0, headerBytes).text();
  } else {
    const response = await fetch(url, {
      credentials: 'include',
      signal,
      headers: { Range: `bytes=0-${headerBytes - 1}` },
    });
    if (response.status !== 206) {
      await response.body?.cancel();
      return 'utf-8';
    }
    header = await response.text();
  }
  const version = /\$ACADVER\s+1\s+AC(\d+)/.exec(header)?.[1];
  if (version && Number(version) >= 1021) return 'utf-8';
  const codePage = /\$DWGCODEPAGE\s+3\s+(ANSI_\d+)/.exec(header)?.[1];
  return codePage ? (encodings[codePage] ?? 'utf-8') : 'utf-8';
}
