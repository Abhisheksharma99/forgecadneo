import { useState, useRef, useCallback, useEffect } from 'react';
import { Upload, RotateCcw, RotateCw, Crop, RefreshCw, Wand2, Loader2, CheckCircle, Eye, Lightbulb, Move, ChevronDown, Camera, Contrast, Eraser, Sparkles, Focus } from 'lucide-react';
import cv from 'opencv-ts';
import { renderPdfPages } from '../lib/pdfPreview';
import { cssVar } from '../lib/cssVar';

// --- Helper Types & Functions ---
type Corner = { x: number; y: number }; // normalized [0..1]
type MatLike = any;

type EnhancementMode = 'original' | 'contrast' | 'bw' | 'sharpen' | 'denoise';

const MARGIN = 0.1;
const clamp01m = (v: number) => Math.min(1 - MARGIN, Math.max(MARGIN, v));
const clampCorner = (c: Corner): Corner => ({ x: clamp01m(c.x), y: clamp01m(c.y) });

function orderCornersNorm(c: Corner[]): Corner[] {
  const pts = c.slice().sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y));
  const top = pts.slice(0, 2).sort((a, b) => a.x - b.x);
  const bot = pts.slice(2, 4).sort((a, b) => b.x - a.x);
  return [...top, ...bot];
}

function detectImageType(gray: MatLike): 'screen' | 'document' | 'mixed' {
  const hist = new cv.Mat();
  const images = new cv.MatVector();
  images.push_back(gray);
  cv.calcHist(images, [0], new cv.Mat(), hist, [256], [0, 256]);
  images.delete();

  const meanMat = new cv.Mat();
  const stddevMat = new cv.Mat();
  cv.meanStdDev(hist, meanMat, stddevMat);
  const mean = meanMat.data64F[0];
  const stddev = stddevMat.data64F[0];

  hist.delete(); meanMat.delete(); stddevMat.delete();

  if (stddev > 40) return 'document';
  if (mean > 100) return 'screen';
  return 'mixed';
}

function enhanceImage(mat: MatLike, imageType: 'screen' | 'document' | 'auto' | 'mixed' = 'auto'): MatLike {
  const enhanced = mat.clone();

  if (imageType === 'document' || imageType === 'auto') {
    const maybeCreateCLAHE = (cv as any).createCLAHE;
    const CLAHECtor = (cv as any).CLAHE;
    if (typeof maybeCreateCLAHE === 'function') {
      const clahe = maybeCreateCLAHE(2.0, new cv.Size(8, 8));
      clahe.apply(enhanced, enhanced);
      clahe.delete?.();
    } else if (typeof CLAHECtor === 'function') {
      const clahe = new CLAHECtor(2.0, new cv.Size(8, 8));
      clahe.apply(enhanced, enhanced);
      clahe.delete?.();
    } else {
      cv.equalizeHist(enhanced, enhanced);
    }

    const temp = new cv.Mat();
    cv.bilateralFilter(enhanced, temp, 9, 75, 75, cv.BORDER_DEFAULT);
    temp.copyTo(enhanced);
    temp.delete();
  }
  return enhanced;
}

// --- Detection Strategies (kept for Advanced perspective mode) ---

const detectWithContours = (gray: MatLike, width: number, height: number, threshType: number): Corner[] | null => {
  const work = gray.clone();
  cv.GaussianBlur(work, work, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
  cv.adaptiveThreshold(work, work, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, threshType, 15, 2);

  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5), new cv.Point(-1, -1));
  cv.morphologyEx(work, work, cv.MORPH_CLOSE, kernel, new cv.Point(-1, -1), 2, cv.BORDER_CONSTANT, cv.Scalar.all(0));
  cv.morphologyEx(work, work, cv.MORPH_OPEN, kernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, cv.Scalar.all(0));

  const edges = new cv.Mat();
  cv.Canny(work, edges, 30, 100);
  cv.dilate(edges, edges, kernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, cv.Scalar.all(0));

  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  cv.findContours(edges, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

  let bestIdx = -1, bestArea = 0;
  for (let i = 0; i < contours.size(); i++) {
    const area = cv.contourArea(contours.get(i), false);
    if (area > bestArea) { bestArea = area; bestIdx = i; }
  }

  if (bestIdx >= 0 && bestArea > width * height * 0.03) {
    const best = contours.get(bestIdx);
    const peri = cv.arcLength(best, true);
    const approx = new cv.Mat();

    for (const epsilon of [0.015, 0.02, 0.025, 0.03, 0.04, 0.05, 0.06]) {
      cv.approxPolyDP(best, approx, epsilon * peri, true);

      if (approx.rows === 4) {
        const pts: Corner[] = [];
        for (let j = 0; j < 4; j++) {
          pts.push({
            x: clamp01m(approx.data32S[j * 2] / width),
            y: clamp01m(approx.data32S[j * 2 + 1] / height),
          });
        }

        approx.delete(); edges.delete(); contours.delete(); hierarchy.delete(); kernel.delete(); work.delete();
        return orderCornersNorm(pts);
      }
    }
    approx.delete();
  }

  edges.delete(); contours.delete(); hierarchy.delete(); kernel.delete(); work.delete();
  return null;
};

const detectWithHoughLines = (gray: MatLike, width: number, height: number): Corner[] | null => {
  const work = gray.clone();
  cv.GaussianBlur(work, work, new cv.Size(7, 7), 0, 0, cv.BORDER_DEFAULT);
  const edges = new cv.Mat();
  cv.Canny(work, edges, 40, 120);

  const lines = new cv.Mat();
  cv.HoughLinesP(edges, lines, 1, Math.PI / 180, 80);

  if (lines.rows > 4) {
    const horizontal: number[][] = [];
    const vertical: number[][] = [];

    for (let i = 0; i < lines.rows; i++) {
      const x1 = lines.data32S[i * 4];
      const y1 = lines.data32S[i * 4 + 1];
      const x2 = lines.data32S[i * 4 + 2];
      const y2 = lines.data32S[i * 4 + 3];
      const angle = Math.abs(Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI);

      if (angle < 10 || angle > 170) {
        horizontal.push([x1, y1, x2, y2]);
      } else if (angle > 80 && angle < 100) {
        vertical.push([x1, y1, x2, y2]);
      }
    }

    if (horizontal.length >= 2 && vertical.length >= 2) {
      const topY = Math.min(...horizontal.map(l => Math.min(l[1], l[3])));
      const bottomY = Math.max(...horizontal.map(l => Math.max(l[1], l[3])));
      const leftX = Math.min(...vertical.map(l => Math.min(l[0], l[2])));
      const rightX = Math.max(...vertical.map(l => Math.max(l[0], l[2])));

      if (rightX > leftX && bottomY > topY &&
          (rightX - leftX) * (bottomY - topY) > width * height * 0.1) {
        const corners = [
          { x: clamp01m(leftX / width), y: clamp01m(topY / height) },
          { x: clamp01m(rightX / width), y: clamp01m(topY / height) },
          { x: clamp01m(rightX / width), y: clamp01m(bottomY / height) },
          { x: clamp01m(leftX / width), y: clamp01m(bottomY / height) },
        ];

        lines.delete(); edges.delete(); work.delete();
        return orderCornersNorm(corners);
      }
    }
  }

  lines.delete(); edges.delete(); work.delete();
  return null;
};

const detectWithScreenMode = (gray: MatLike, width: number, height: number): Corner[] | null => {
  const work = gray.clone();
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5), new cv.Point(-1, -1));
  cv.morphologyEx(work, work, cv.MORPH_CLOSE, kernel, new cv.Point(-1, -1), 1, cv.BORDER_CONSTANT, cv.Scalar.all(0));
  kernel.delete();

  const edges = new cv.Mat();
  cv.Canny(work, edges, 30, 100);

  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  cv.findContours(edges, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

  for (let i = 0; i < contours.size(); i++) {
    const c = contours.get(i);
    const area = cv.contourArea(c, false);
    if (area > width * height * 0.15) {
      const peri = cv.arcLength(c, true);
      const approx = new cv.Mat();
      cv.approxPolyDP(c, approx, 0.015 * peri, true);

      if (approx.rows === 4) {
        const pts: Corner[] = [];
        for (let j = 0; j < 4; j++) {
          pts.push({
            x: clamp01m(approx.data32S[j * 2] / width),
            y: clamp01m(approx.data32S[j * 2 + 1] / height),
          });
        }

        approx.delete();
        edges.delete(); contours.delete(); hierarchy.delete(); work.delete();
        return orderCornersNorm(pts);
      }
      approx.delete();
    }
  }

  edges.delete(); contours.delete(); hierarchy.delete(); work.delete();
  return null;
};

interface DrawingUploaderProps {
  onDrawingProcessed: (processedImageData: string, originalFile: File) => void;
  onError?: (error: string) => void;
}

const ENHANCEMENT_OPTIONS: { id: EnhancementMode; label: string; description: string; icon: React.ReactNode }[] = [
  { id: 'original', label: 'Original', description: 'Color as-is', icon: <Eye className="w-4 h-4" /> },
  { id: 'contrast', label: 'Enhanced', description: 'Better contrast', icon: <Contrast className="w-4 h-4" /> },
  { id: 'bw', label: 'B&W', description: 'Clean drawings', icon: <Focus className="w-4 h-4" /> },
  { id: 'sharpen', label: 'Sharpen', description: 'Blurry details', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'denoise', label: 'Denoise', description: 'Remove noise', icon: <Eraser className="w-4 h-4" /> },
];

export function DrawingUploader({ onDrawingProcessed, onError }: DrawingUploaderProps) {
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [processedImage, setProcessedImage] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [activeEnhancement, setActiveEnhancement] = useState<EnhancementMode>('original');
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [hasCamera, setHasCamera] = useState(false);
  // Every rendered sheet of an attached PDF. The crop/enhance canvas works on
  // page 1 only, but the whole PDF is uploaded and every sheet is read, so all
  // of them are shown rather than leaving the later ones looking ignored.
  const [pdfSheets, setPdfSheets] = useState<string[]>([]);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);

  // Advanced perspective correction state (collapsed by default)
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [corners, setCorners] = useState<Corner[]>([
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.9, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ]);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);
  const [detectionConfidence, setDetectionConfidence] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Check for camera availability
  useEffect(() => {
    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((devices) => {
        setHasCamera(devices.some(d => d.kind === 'videoinput'));
      }).catch(() => setHasCamera(false));
    }
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCurrentFile(file);
    setUploadError(null);
    setPdfSheets([]);
    setPdfTotalPages(0);
    if (file.type === 'application/pdf') {
      // Render every sheet: page 1 feeds the crop/enhance canvas, the rest are
      // shown as a strip so a multi-sheet set is visibly accounted for.
      setOriginalImage(null);
      setIsProcessing(true);
      try {
        const { pages, totalPages } = await renderPdfPages(file);
        setOriginalImage(pages[0] ?? null);
        setPdfSheets(pages);
        setPdfTotalPages(totalPages);
      } catch (err) {
        console.error('PDF preview failed:', err);
        setCurrentFile(null);
        setUploadError(
          'This PDF could not be read — it may be corrupted or password-protected. ' +
          'Please re-export it or upload a PNG/JPG instead.'
        );
        onError?.('Failed to read PDF');
        return;
      } finally {
        setIsProcessing(false);
      }
    } else {
      const objectUrl = URL.createObjectURL(file);
      setOriginalImage(objectUrl);
    }
    setProcessedImage(null);
    setPreviewImage(null);
    setRotation(0);
    setActiveEnhancement('original');
    setShowAdvanced(false);
    setCorners([
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ]);
    setDetectionConfidence(0);
  };

  const rotateLeft = () => {
    setRotation((prev) => ((prev - 90 + 360) % 360) as 0 | 90 | 180 | 270);
  };

  const rotateRight = () => {
    setRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270);
  };

  // Helper to rotate an image using canvas
  const rotateImage = (imgSrc: string, degrees: number): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(imgSrc);
          return;
        }

        if (degrees === 90 || degrees === 270) {
          canvas.width = img.height;
          canvas.height = img.width;
        } else {
          canvas.width = img.width;
          canvas.height = img.height;
        }

        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((degrees * Math.PI) / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);

        resolve(canvas.toDataURL('image/jpeg', 0.95));
      };
      img.src = imgSrc;
    });
  };

  // Apply enhancement (rotation + filter) WITHOUT perspective warp
  const applyEnhancement = useCallback(async (
    imgSrc: string,
    degrees: number,
    enhancement: EnhancementMode
  ): Promise<string> => {
    // Step 1: Rotate if needed
    const rotated = degrees !== 0 ? await rotateImage(imgSrc, degrees) : imgSrc;

    // Step 2: If original, just return the rotated image
    if (enhancement === 'original') return rotated;

    // Step 3: Apply OpenCV filter
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const src = cv.imread(img);
        let dst = src.clone();

        try {
          if (enhancement === 'bw') {
            const gray = new cv.Mat();
            cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
            cv.threshold(gray, gray, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
            cv.cvtColor(gray, dst, cv.COLOR_GRAY2RGBA);
            gray.delete();
          } else if (enhancement === 'contrast') {
            const gray = new cv.Mat();
            cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
            const maybeCreateCLAHE = (cv as any).createCLAHE;
            if (typeof maybeCreateCLAHE === 'function') {
              const clahe = maybeCreateCLAHE(2.0, new cv.Size(8, 8));
              clahe.apply(gray, gray);
              clahe.delete?.();
            } else {
              cv.equalizeHist(gray, gray);
            }
            cv.cvtColor(gray, dst, cv.COLOR_GRAY2RGBA);
            gray.delete();
          } else if (enhancement === 'sharpen') {
            // Unsharp mask: dst = src + alpha * (src - blurred)
            const blurred = new cv.Mat();
            cv.GaussianBlur(src, blurred, new cv.Size(0, 0), 3, 3, cv.BORDER_DEFAULT);
            cv.addWeighted(src, 1.5, blurred, -0.5, 0, dst);
            blurred.delete();
          } else if (enhancement === 'denoise') {
            const temp = new cv.Mat();
            cv.cvtColor(src, temp, cv.COLOR_RGBA2RGB);
            const denoised = new cv.Mat();
            cv.bilateralFilter(temp, denoised, 9, 75, 75, cv.BORDER_DEFAULT);
            cv.cvtColor(denoised, dst, cv.COLOR_RGB2RGBA);
            temp.delete();
            denoised.delete();
          }

          const offscreenCanvas = document.createElement('canvas');
          offscreenCanvas.width = dst.cols;
          offscreenCanvas.height = dst.rows;
          cv.imshow(offscreenCanvas, dst);
          const dataUrl = offscreenCanvas.toDataURL('image/jpeg', 0.95);

          src.delete();
          dst.delete();
          resolve(dataUrl);
        } catch (e) {
          console.error('Enhancement failed, returning rotated image:', e);
          src.delete();
          dst.delete();
          resolve(rotated);
        }
      };
      img.src = rotated;
    });
  }, []);

  // Live preview: generate preview whenever originalImage, rotation, or activeEnhancement changes.
  // PDFs are rendered to a PNG data URL at select time, so they take this path too.
  useEffect(() => {
    if (!originalImage) return;

    let cancelled = false;
    setIsProcessing(true);

    applyEnhancement(originalImage, rotation, activeEnhancement).then((result) => {
      if (!cancelled) {
        setPreviewImage(result);
        setIsProcessing(false);
      }
    }).catch(() => {
      if (!cancelled) setIsProcessing(false);
    });

    return () => { cancelled = true; };
  }, [originalImage, rotation, activeEnhancement, applyEnhancement, currentFile]);

  // "Use This Image" handler
  const handleUseThisImage = async () => {
    if (!previewImage || !currentFile) return;
    setProcessedImage(previewImage);
    onDrawingProcessed(previewImage, currentFile);
  };

  // --- Advanced: Perspective Correction ---
  const detectCorners = useCallback(async () => {
    if (!originalImage || !canvasRef.current) return;
    setIsProcessing(true);

    const imageToProcess = rotation !== 0
      ? await rotateImage(originalImage, rotation)
      : originalImage;

    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = img.width;
      canvas.height = img.height;
      ctx.drawImage(img, 0, 0);

      try {
        const src = cv.imread(canvas);
        const gray = new cv.Mat();
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

        const imgType = detectImageType(gray);
        let enhanced = gray.clone();
        enhanced = enhanceImage(enhanced, imgType);

        const strategies = [
          { fn: () => detectWithContours(enhanced, img.width, img.height, cv.THRESH_BINARY), conf: 0.85 },
          { fn: () => detectWithContours(enhanced, img.width, img.height, cv.THRESH_BINARY_INV), conf: 0.80 },
          { fn: () => detectWithHoughLines(enhanced, img.width, img.height), conf: 0.75 },
          { fn: () => detectWithScreenMode(enhanced, img.width, img.height), conf: 0.70 },
          { fn: () => detectWithContours(gray, img.width, img.height, cv.THRESH_BINARY), conf: 0.65 },
          { fn: () => detectWithHoughLines(gray, img.width, img.height), conf: 0.60 },
        ];

        let detected: Corner[] | null = null;
        let confidence = 0;

        for (const strategy of strategies) {
          const result = strategy.fn();
          if (result) {
            detected = result;
            confidence = strategy.conf;
            break;
          }
        }

        if (!detected) {
          const margin = 0.05;
          detected = orderCornersNorm([
            { x: margin, y: margin },
            { x: 1 - margin, y: margin },
            { x: 1 - margin, y: 1 - margin },
            { x: margin, y: 1 - margin },
          ]);
          confidence = 0.25;
        }

        setCorners(detected.map(clampCorner));
        setDetectionConfidence(confidence);

        src.delete(); gray.delete(); enhanced.delete();
      } catch (e) {
        console.error("OpenCV processing failed", e);
        setCorners([
          { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 },
          { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 },
        ]);
        setDetectionConfidence(0);
      } finally {
        setIsProcessing(false);
      }
    };
    img.src = imageToProcess;
  }, [originalImage, rotation]);

  // Draw canvas overlay for advanced mode
  useEffect(() => {
    if (!showAdvanced) return;
    const canvas = canvasRef.current;
    if (!canvas || !originalImage) return;

    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width;
      canvas.height = rect.height;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      if (corners.length === 4) {
        const toPx = (c: Corner) => [c.x * canvas.width, c.y * canvas.height] as const;

        const color = detectionConfidence > 0.7 ? cssVar('--success', '#34d399') : detectionConfidence > 0.4 ? cssVar('--warning', '#fbbf24') : cssVar('--error', '#f87171');

        ctx.fillStyle = `${color}20`;
        ctx.beginPath();
        const p0 = toPx(corners[0]);
        ctx.moveTo(p0[0], p0[1]);
        for (let i = 1; i < 4; i++) {
          const p = toPx(corners[i]);
          ctx.lineTo(p[0], p[1]);
        }
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        for (const c of corners) {
          const [x, y] = toPx(c);
          ctx.beginPath();
          ctx.arc(x, y, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(10, 10, 200, 30);
        ctx.fillStyle = '#ffffff';
        ctx.font = '14px Arial';
        ctx.fillText(`Auto-Detect: ${(detectionConfidence * 100).toFixed(0)}%`, 20, 30);
      }
    };
    img.src = originalImage;
  }, [corners, detectionConfidence, originalImage, showAdvanced]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) / rect.width;
    const my = (e.clientY - rect.top) / rect.height;
    const hitRadiusX = 0.25;
    const hitRadiusY = 0.25;

    const idx = corners.findIndex(
      (c) => Math.abs(c.x - mx) < hitRadiusX && Math.abs(c.y - my) < hitRadiusY
    );

    if (idx !== -1) {
      setDraggingCorner(idx);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (draggingCorner === null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const mx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const my = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    const newCorners = [...corners];
    newCorners[draggingCorner] = { x: mx, y: my };
    setCorners(newCorners);
    setDetectionConfidence(1.0);
  };

  const handleCanvasMouseUp = () => {
    if (draggingCorner !== null) {
      setCorners(prev => orderCornersNorm(prev));
    }
    setDraggingCorner(null);
  };

  const handleApplyPerspective = async () => {
    if (!originalImage || !currentFile || corners.length !== 4) return;
    setIsProcessing(true);

    try {
      const imageToProcess = rotation !== 0
        ? await rotateImage(originalImage, rotation)
        : originalImage;

      const processed = await performPerspectiveTransform(imageToProcess, corners, activeEnhancement);
      setPreviewImage(processed);
      setProcessedImage(processed);
      onDrawingProcessed(processed, currentFile);
    } catch (err) {
      console.error(err);
      onError?.((err as Error).message || 'Processing failed');
    } finally {
      setIsProcessing(false);
    }
  };

  const performPerspectiveTransform = async (
    imgSrc: string,
    cropCorners: Corner[],
    filter: string
  ): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const src = cv.imread(img);
        let dst = new cv.Mat();

        const [tl, tr, br, bl] = orderCornersNorm(cropCorners).map(c => [c.x * img.width, c.y * img.height]) as number[][];
        const wA = Math.hypot(tr[0] - tl[0], tr[1] - tl[1]);
        const wB = Math.hypot(br[0] - bl[0], br[1] - bl[1]);
        const hA = Math.hypot(bl[0] - tl[0], bl[1] - tl[1]);
        const hB = Math.hypot(br[0] - tr[0], br[1] - tr[1]);
        const maxW = Math.max(wA, wB) | 0;
        const maxH = Math.max(hA, hB) | 0;

        const srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [...tl, ...tr, ...br, ...bl]);
        const dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, maxW, 0, maxW, maxH, 0, maxH]);
        const M = cv.getPerspectiveTransform(srcTri, dstTri);

        cv.warpPerspective(src, dst, M, new cv.Size(maxW, maxH));

        if (filter === 'bw') {
          const gray = new cv.Mat();
          cv.cvtColor(dst, gray, cv.COLOR_RGBA2GRAY);
          cv.threshold(gray, gray, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
          cv.cvtColor(gray, dst, cv.COLOR_GRAY2RGBA);
          gray.delete();
        } else if (filter === 'contrast') {
          const gray = new cv.Mat();
          cv.cvtColor(dst, gray, cv.COLOR_RGBA2GRAY);
          const maybeCreateCLAHE = (cv as any).createCLAHE;
          if (typeof maybeCreateCLAHE === 'function') {
            const clahe = maybeCreateCLAHE(2.0, new cv.Size(8, 8));
            clahe.apply(gray, gray);
            clahe.delete?.();
          } else {
            cv.equalizeHist(gray, gray);
          }
          cv.cvtColor(gray, dst, cv.COLOR_GRAY2RGBA);
          gray.delete();
        }

        const offscreenCanvas = document.createElement("canvas");
        offscreenCanvas.width = maxW;
        offscreenCanvas.height = maxH;
        cv.imshow(offscreenCanvas, dst);
        const dataUrl = offscreenCanvas.toDataURL("image/jpeg", 0.95);

        src.delete(); dst.delete(); M.delete(); srcTri.delete(); dstTri.delete();
        resolve(dataUrl);
      };
      img.src = imgSrc;
    });
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex items-center space-x-3">
        <div className="w-12 h-12 bg-[var(--accent-muted)] rounded-xl flex items-center justify-center">
          <Upload className="w-6 h-6 text-[var(--accent)]" />
        </div>
        <div>
          <h3 className="text-2xl font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>Upload Engineering Drawing</h3>
          <p className="text-sm text-[var(--text-muted)]">Select your drawing file (Image or PDF) to begin processing</p>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        onChange={handleFileSelect}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* Upload Button / Drop Zone */}
      {!originalImage ? (
        <div className="flex flex-col gap-3">
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="group relative px-6 py-10 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent)] rounded-2xl transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex flex-col items-center gap-3">
              <div className="w-16 h-16 bg-[var(--accent-muted)] rounded-2xl flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
                <Upload className="w-8 h-8 text-[var(--accent)]" />
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>
                  {isProcessing ? 'Analyzing File...' : 'Click to upload your drawing'}
                </p>
                <p className="text-sm text-[var(--text-muted)] mt-1">Supports images and PDF files</p>
              </div>
            </div>
          </button>
          {hasCamera && (
            <button
              onClick={() => cameraInputRef.current?.click()}
              className="px-4 py-3 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl transition-all text-sm font-medium text-[var(--text-secondary)] flex items-center justify-center gap-2"
            >
              <Camera className="w-5 h-5 text-[var(--accent)]" />
              Take Photo
            </button>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="px-4 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl transition-all text-sm font-medium text-[var(--text-secondary)] flex items-center gap-2 disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            Change Drawing
          </button>
          {hasCamera && (
            <button
              onClick={() => cameraInputRef.current?.click()}
              className="px-4 py-2.5 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl transition-all text-sm font-medium text-[var(--text-secondary)] flex items-center gap-2"
            >
              <Camera className="w-4 h-4" />
              Retake Photo
            </button>
          )}
        </div>
      )}

      {uploadError && (
        <div className="px-4 py-3 bg-[var(--error)]/10 border border-[var(--error)]/40 rounded-xl text-sm text-[var(--error)]">
          {uploadError}
        </div>
      )}

      {originalImage && (
        <>
          <>
            {currentFile?.type === 'application/pdf' && (
              <div className="text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] rounded-lg p-2.5 border border-[var(--border-subtle)]">
                <div className="flex items-center gap-2">
                  <Eye className="w-3.5 h-3.5 text-[var(--accent)] flex-shrink-0" />
                  <span>
                    {pdfSheets.length > 1 ? (
                      <>
                        All {pdfSheets.length} sheets of {currentFile.name} are read.
                        Cropping below applies to sheet 1 only.
                      </>
                    ) : (
                      <>Previewing {currentFile.name}. The original PDF is sent for generation.</>
                    )}
                  </span>
                </div>

                {/* A drawing set's later sheets carry features the first does not —
                    show them so a 3-sheet upload does not look like a 1-sheet one. */}
                {pdfSheets.length > 1 && (
                  <div className="mt-2.5 pt-2.5 border-t border-[var(--border-subtle)]">
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {pdfSheets.map((sheet, i) => (
                        <div key={i} className="shrink-0 text-center">
                          <img
                            src={sheet}
                            alt={`Sheet ${i + 1}`}
                            className="w-20 h-14 object-contain rounded border border-[var(--border-subtle)] bg-white"
                          />
                          <span
                            className="block mt-1 text-[10px] text-[var(--text-muted)]"
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            SHEET {i + 1}
                          </span>
                        </div>
                      ))}
                    </div>
                    {pdfTotalPages > pdfSheets.length && (
                      <p className="mt-1.5 text-[11px]">
                        Only the first {pdfSheets.length} sheets are used.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
              {/* Toolbar: Rotation + Enhancement in one row */}
              <div className="flex items-center gap-3 p-3 bg-[var(--bg-elevated)]/50 rounded-xl border border-[var(--border-default)]">
                {/* Rotation Controls */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={rotateLeft}
                    disabled={isProcessing}
                    className="p-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg transition-all disabled:opacity-50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    title="Rotate Left 90°"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <div className="px-3 py-1.5 bg-[var(--accent-muted)] text-[var(--accent)] rounded-lg font-bold text-sm min-w-[52px] text-center" style={{ fontFamily: 'var(--font-mono)' }}>
                    {rotation}°
                  </div>
                  <button
                    onClick={rotateRight}
                    disabled={isProcessing}
                    className="p-2.5 bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg transition-all disabled:opacity-50 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    title="Rotate Right 90°"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                </div>

                <div className="w-px h-8 bg-[var(--border-default)]" />

                {/* Enhancement Mode - Visual Button Group */}
                <div className="flex items-center gap-1.5 flex-1 flex-wrap">
                  {ENHANCEMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setActiveEnhancement(opt.id)}
                      disabled={isProcessing}
                      className={`px-3 py-2 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 disabled:opacity-50 ${
                        activeEnhancement === opt.id
                          ? 'bg-[var(--accent)] text-[var(--bg-root)] shadow-md'
                          : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                      title={opt.description}
                    >
                      {opt.icon}
                      <span className="hidden sm:inline">{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Preview */}
              <div className="bg-[var(--bg-elevated)]/50 rounded-2xl p-5 border border-[var(--border-default)]">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex items-center gap-2">
                    <Eye className="w-5 h-5 text-[var(--accent)]" />
                    <h4 className="text-base font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>Preview</h4>
                    <span className="text-xs px-2 py-0.5 bg-[var(--accent-muted)] text-[var(--accent)] rounded-full font-medium">
                      {activeEnhancement === 'original' ? 'Original' : activeEnhancement.charAt(0).toUpperCase() + activeEnhancement.slice(1)}
                    </span>
                  </div>
                </div>

                <div className="border-2 border-[var(--border-strong)] rounded-xl overflow-hidden bg-[var(--bg-surface)] relative shadow-lg">
                  {previewImage ? (
                    <img
                      src={previewImage}
                      alt="Preview"
                      className="block w-full max-h-[500px] object-contain"
                    />
                  ) : (
                    <div className="flex items-center justify-center h-64 text-[var(--text-muted)]">
                      Generating preview...
                    </div>
                  )}
                  {isProcessing && (
                    <div className="absolute inset-0 bg-[var(--bg-root)]/70 backdrop-blur-sm flex items-center justify-center">
                      <div className="bg-[var(--bg-elevated)] px-6 py-4 rounded-xl shadow-lg border border-[var(--border-default)] flex items-center space-x-3">
                        <Loader2 className="w-5 h-5 text-[var(--accent)] animate-spin" />
                        <span className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>Processing...</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* "Use This Image" Button */}
              <button
                onClick={handleUseThisImage}
                disabled={isProcessing || !previewImage}
                className="w-full px-6 py-3.5 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] font-bold rounded-xl shadow-lg shadow-[var(--accent)]/20 hover:shadow-xl hover:shadow-[var(--accent)]/30 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-base"
                style={{ fontFamily: 'var(--font-heading)' }}
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Wand2 className="w-5 h-5" />
                    Use This Image
                  </>
                )}
              </button>
          </>

          {/* Advanced: Perspective Correction (collapsed by default) */}
          <div className="border border-[var(--border-default)] rounded-xl overflow-hidden">
            <button
              onClick={() => {
                setShowAdvanced(!showAdvanced);
                if (!showAdvanced && detectionConfidence === 0) {
                  detectCorners();
                }
              }}
              className="w-full px-4 py-3 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] transition-all flex items-center justify-between text-sm font-medium text-[var(--text-secondary)]"
            >
              <div className="flex items-center gap-2">
                <Crop className="w-4 h-4 text-[var(--text-muted)]" />
                <span>Advanced: Perspective Correction</span>
              </div>
              <ChevronDown className={`w-4 h-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
            </button>

            {showAdvanced && (
              <div className="p-5 border-t border-[var(--border-default)]">
                <div className="flex justify-between items-center mb-3">
                  <div className="flex items-center gap-2">
                    <Crop className="w-5 h-5 text-[var(--accent)]" />
                    <h4 className="text-base font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>Crop Area</h4>
                    <span className="text-xs px-2 py-0.5 bg-[var(--accent-muted)] text-[var(--accent)] rounded-full font-medium">
                      {(detectionConfidence * 100).toFixed(0)}% confidence
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                      <Move className="w-3.5 h-3.5" />
                      <span>Drag corners to adjust</span>
                    </div>
                    <button
                      onClick={detectCorners}
                      className="p-2 bg-[var(--bg-surface)] hover:bg-[var(--bg-card)] border border-[var(--border-default)] rounded-lg transition-all disabled:opacity-50 text-[var(--text-secondary)] hover:text-[var(--accent)] flex items-center gap-1.5"
                      disabled={isProcessing}
                      title="Re-detect edges"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span className="text-xs font-medium">Re-detect</span>
                    </button>
                  </div>
                </div>

                <div className="border-2 border-[var(--border-strong)] rounded-xl overflow-hidden bg-[var(--bg-surface)] relative shadow-lg mb-4">
                  <canvas
                    ref={canvasRef}
                    onMouseDown={handleCanvasMouseDown}
                    onMouseMove={handleCanvasMouseMove}
                    onMouseUp={handleCanvasMouseUp}
                    onMouseLeave={handleCanvasMouseUp}
                    className="block w-full max-h-[500px] object-contain"
                    style={{ cursor: draggingCorner !== null ? 'grabbing' : 'grab' }}
                  />
                </div>

                <button
                  onClick={handleApplyPerspective}
                  disabled={isProcessing}
                  className="w-full px-6 py-3 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] border-2 border-[var(--accent)]/50 hover:border-[var(--accent)] text-[var(--accent)] font-bold rounded-xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm"
                  style={{ fontFamily: 'var(--font-heading)' }}
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Applying...
                    </>
                  ) : (
                    <>
                      <Crop className="w-5 h-5" />
                      Apply Perspective Correction
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {processedImage && (
            <>
              {/* Success Banner */}
              <div className="px-5 py-4 bg-[var(--success)]/10 rounded-xl border border-[var(--success)]/30 flex items-center gap-3">
                <div className="w-10 h-10 bg-[var(--success)]/20 rounded-xl flex items-center justify-center flex-shrink-0">
                  <CheckCircle className="w-5 h-5 text-[var(--success)]" />
                </div>
                <div>
                  <p className="font-bold text-[var(--success)] text-sm" style={{ fontFamily: 'var(--font-heading)' }}>Scan Complete</p>
                  <p className="text-xs text-[var(--text-muted)]">Ready for the next step in the workflow</p>
                </div>
              </div>

              {/* Processed Result */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[var(--text-muted)]" />
                    <h4 className="text-sm font-semibold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>Processed Result</h4>
                  </div>
                  <button
                    onClick={() => setShowModal(true)}
                    className="text-xs text-[var(--accent)] hover:text-[var(--accent-hover)] font-medium transition-colors flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View full size
                  </button>
                </div>
                <div className="flex items-start gap-3">
                  <div className="flex-1 relative group">
                    <img
                      src={processedImage}
                      alt="Processed"
                      className="w-full rounded-xl border-2 border-[var(--accent)]/40 max-h-[500px] object-contain cursor-pointer shadow-lg hover:shadow-xl hover:border-[var(--accent)]/60 transition-all duration-300"
                      onClick={() => setShowModal(true)}
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-all duration-300 rounded-xl flex items-center justify-center opacity-0 group-hover:opacity-100">
                      <span className="px-3 py-1.5 bg-black/60 text-white text-xs font-medium rounded-lg backdrop-blur-sm">Click to enlarge</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-start gap-2 mt-3 text-xs text-[var(--text-muted)] bg-[var(--bg-elevated)] rounded-lg p-2.5 border border-[var(--border-subtle)]">
                  <Lightbulb className="w-3.5 h-3.5 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                  <span>This processed image will be used for view cropping in the next step.</span>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* Full-size Modal */}
      {showModal && processedImage && (
        <div
          className="fixed inset-0 bg-black/90 backdrop-blur-sm flex justify-center items-center z-[9999] p-5"
          onClick={() => setShowModal(false)}
        >
          <div
            className="relative bg-[var(--bg-surface)] rounded-2xl max-w-[90vw] max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border border-[var(--border-default)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[var(--border-default)] flex justify-between items-center bg-[var(--bg-elevated)]">
              <h3 className="text-lg font-bold text-[var(--text-primary)]" style={{ fontFamily: 'var(--font-heading)' }}>Processed Scan</h3>
              <button
                onClick={() => setShowModal(false)}
                className="text-2xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)] rounded-lg w-9 h-9 flex items-center justify-center transition-colors"
              >
                &times;
              </button>
            </div>
            <div className="overflow-auto p-4 flex justify-center bg-[var(--bg-elevated)]">
              <img
                src={processedImage}
                alt="Processed Full Size"
                className="max-w-full max-h-[80vh] rounded-lg shadow-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
