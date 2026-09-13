/**
 * Client-side PDF preview: renders PDF pages to PNG data URLs so they can be
 * shown in <img> tags and reused by the image pipeline.
 * pdfjs-dist is imported lazily to keep it out of the main bundle.
 */

// Matches MAX_PDF_PAGES in cad-backend/app/ai/multi_model_client.py — the
// preview must show exactly the sheets the backend sends to the model.
export const MAX_PDF_PAGES = 8;

async function loadPdf(file: File) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const data = await file.arrayBuffer();
  return pdfjs.getDocument({ data });
}

async function renderPage(doc: any, pageNumber: number, maxDim: number): Promise<string> {
  const page = await doc.getPage(pageNumber);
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
}

/** Render the first page of a PDF to a PNG data URL. */
export async function renderPdfPreview(file: File, maxDim = 2400): Promise<string> {
  const loadingTask = await loadPdf(file);
  const doc = await loadingTask.promise;
  try {
    return await renderPage(doc, 1, maxDim);
  } finally {
    loadingTask.destroy();
  }
}

/**
 * Render every sheet of a PDF to PNG data URLs, in page order.
 *
 * Drawing sets routinely span several sheets (raw stock, then one sheet per
 * machining operation, or one sheet per view), and all of them are sent to the
 * model — so the preview shows all of them too.
 */
export async function renderPdfPages(
  file: File,
  maxDim = 2400,
  maxPages = MAX_PDF_PAGES
): Promise<{ pages: string[]; totalPages: number }> {
  const loadingTask = await loadPdf(file);
  const doc = await loadingTask.promise;
  try {
    const totalPages = doc.numPages;
    const pages: string[] = [];
    for (let i = 1; i <= Math.min(totalPages, maxPages); i++) {
      pages.push(await renderPage(doc, i, maxDim));
    }
    return { pages, totalPages };
  } finally {
    loadingTask.destroy();
  }
}
