/**
 * On-demand Photo Mode postcard capture.
 * Scene.tsx registers the WebGL canvas plus an optional pre-capture render callback
 * so preserveDrawingBuffer stays OFF during normal play (saving GPU bandwidth at 1440p/240Hz)
 * while still exporting crisp, full-resolution postcards on demand!
 */
let photoCanvas: HTMLCanvasElement | null = null;
let preCaptureRender: (() => void) | null = null;

export function registerPhotoCanvas(
  canvas: HTMLCanvasElement | null,
  renderNow?: () => void
): void {
  photoCanvas = canvas;
  preCaptureRender = renderNow ?? null;
}

function timestampForFilename(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(
    d.getMinutes()
  )}${pad(d.getSeconds())}`;
}

/** Downloads the current 3D frame as a PNG. Resolves false if no canvas or export failed. */
export function capturePostcard(houseName?: string): Promise<boolean> {
  return new Promise((resolve) => {
    const canvas = photoCanvas;
    if (!canvas) {
      resolve(false);
      return;
    }
    const slug = (houseName ?? 'postcard')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const filename = `hearth-and-beam-${slug || 'postcard'}-${timestampForFilename()}.png`;

    const download = (href: string, revoke: boolean) => {
      const a = document.createElement('a');
      a.href = href;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (revoke) setTimeout(() => URL.revokeObjectURL(href), 1500);
    };

    try {
      // Render one fresh frame synchronously right before reading the drawing buffer
      preCaptureRender?.();
      canvas.toBlob((blob) => {
        if (blob) {
          download(URL.createObjectURL(blob), true);
          resolve(true);
          return;
        }
        try {
          preCaptureRender?.();
          download(canvas.toDataURL('image/png'), false);
          resolve(true);
        } catch {
          resolve(false);
        }
      }, 'image/png');
    } catch {
      resolve(false);
    }
  });
}
