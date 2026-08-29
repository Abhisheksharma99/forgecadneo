/**
 * Client-side PDF preview: renders the first page of a PDF file to a PNG
 * data URL so it can be shown in <img> tags and reused by the image pipeline.
 * pdfjs-dist is imported lazily to keep it out of the main bundle.
 */
export async function renderPdfPreview(file: File, maxDim = 2400): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const data = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data });
  const doc = await loadingTask.promise;
  try {
    const page = await doc.getPage(1);
    let viewport = page.getViewport({ scale: 2 });
    const longest = Math.max(viewport.width, viewport.height);
    if (longest > maxDim) {
      viewport = page.getViewport({ scale: (2 * maxDim) / longest });
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    // White background — engineering PDFs are often transparent
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, viewport }).promise;
    return canvas.toDataURL('image/png');
  } finally {
    loadingTask.destroy();
  }
}
