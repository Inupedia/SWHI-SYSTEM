export type PreviewFrame = (image: string) => void;

export function capturePreviewFrame(source: HTMLCanvasElement): string | undefined {
  if (!source.width || !source.height) return;
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 256 / source.width, 192 / source.height);
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', 0.78);
}
