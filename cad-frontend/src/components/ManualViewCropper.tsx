/**
 * Manual View Cropper Component
 * Allows users to draw multiple custom bounding boxes on the annotated image
 * to add new views or correct AI-detected bounding boxes
 */
import React, { useState, useRef, useEffect } from 'react';
import { cssVar } from '../lib/cssVar';

interface BBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CroppedView {
  id: string;
  bbox: BBox;
  viewType: string;
  preview?: string;
}

interface ManualViewCropperProps {
  imageUrl: string | null;
  existingBBox?: BBox | null;
  initialViewType?: string;
  onCropComplete: (bbox: BBox, viewType: string) => void;
  onBatchCropComplete?: (views: CroppedView[]) => void;
  onCancel: () => void;
  batchMode?: boolean;
}

const VIEW_TYPES = [
  { value: 'front', label: 'Front View', icon: '⬜', color: 'bg-blue-100 text-blue-700 border-blue-300' },
  { value: 'top', label: 'Top View', icon: '🔲', color: 'bg-green-100 text-green-700 border-green-300' },
  { value: 'side', label: 'Side View', icon: '◼️', color: 'bg-purple-100 text-purple-700 border-purple-300' },
  { value: 'left', label: 'Left View', icon: '◀️', color: 'bg-orange-100 text-orange-700 border-orange-300' },
  { value: 'right', label: 'Right View', icon: '▶️', color: 'bg-pink-100 text-pink-700 border-pink-300' },
  { value: 'bottom', label: 'Bottom View', icon: '⬛', color: 'bg-gray-100 text-gray-700 border-gray-300' },
  { value: 'isometric', label: 'Isometric', icon: '📐', color: 'bg-indigo-100 text-indigo-700 border-indigo-300' },
  { value: 'section', label: 'Section View', icon: '✂️', color: 'bg-red-100 text-red-700 border-red-300' },
  { value: 'detail', label: 'Detail View', icon: '🔍', color: 'bg-yellow-100 text-yellow-700 border-yellow-300' },
  { value: 'orthographic', label: 'Orthographic', icon: '📏', color: 'bg-teal-100 text-teal-700 border-teal-300' },
];

const COLORS = [
  '#3B82F6', // blue
  '#10B981', // green
  '#8B5CF6', // purple
  '#F59E0B', // orange
  '#EC4899', // pink
  '#EF4444', // red
  '#06B6D4', // cyan
  '#F97316', // orange-red
  '#8B5CF6', // violet
  '#14B8A6', // teal
];

export const ManualViewCropper: React.FC<ManualViewCropperProps> = ({
  imageUrl,
  existingBBox,
  initialViewType = 'front',
  onCropComplete,
  onBatchCropComplete,
  onCancel,
  batchMode = false
}) => {
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPoint, setStartPoint] = useState<{ x: number; y: number } | null>(null);
  const [currentBBox, setCurrentBBox] = useState<BBox | null>(existingBBox || null);
  const [selectedViewType, setSelectedViewType] = useState<string>(initialViewType);
  const [croppedViews, setCroppedViews] = useState<CroppedView[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!imageUrl) return;
    const img = new Image();
    img.onload = () => {
      imageRef.current = img;
      drawCanvas();
    };
    img.src = imageUrl;
  }, [imageUrl]);

  useEffect(() => {
    drawCanvas();
  }, [currentBBox, croppedViews]);

  const drawCanvas = () => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;

    // Draw image
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    // Draw existing cropped views (in batch mode)
    if (batchMode) {
      croppedViews.forEach((view, idx) => {
        const color = COLORS[idx % COLORS.length];
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.strokeRect(view.bbox.x, view.bbox.y, view.bbox.width, view.bbox.height);

        // Fill with semi-transparent color
        ctx.fillStyle = color + '33'; // Add alpha
        ctx.fillRect(view.bbox.x, view.bbox.y, view.bbox.width, view.bbox.height);

        // Draw label
        ctx.fillStyle = color;
        ctx.font = 'bold 24px Arial';
        const label = `${idx + 1}. ${view.viewType.toUpperCase()}`;
        ctx.fillText(label, view.bbox.x + 10, view.bbox.y + 30);
      });
    }

    // Draw current bounding box being drawn
    if (currentBBox) {
      ctx.strokeStyle = cssVar('--success', '#34d399');
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 5]);
      ctx.strokeRect(currentBBox.x, currentBBox.y, currentBBox.width, currentBBox.height);
      ctx.setLineDash([]);

      // Fill with semi-transparent green
      ctx.fillStyle = 'rgba(0, 255, 0, 0.15)';
      ctx.fillRect(currentBBox.x, currentBBox.y, currentBBox.width, currentBBox.height);

      // Draw corner handles
      const corners = [
        { x: currentBBox.x, y: currentBBox.y },
        { x: currentBBox.x + currentBBox.width, y: currentBBox.y },
        { x: currentBBox.x + currentBBox.width, y: currentBBox.y + currentBBox.height },
        { x: currentBBox.x, y: currentBBox.y + currentBBox.height }
      ];

      ctx.fillStyle = cssVar('--success', '#34d399');
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      corners.forEach(corner => {
        ctx.beginPath();
        ctx.arc(corner.x, corner.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    setIsDrawing(true);
    setStartPoint({ x, y });
    setCurrentBBox(null);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !startPoint) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    const currentX = (e.clientX - rect.left) * scaleX;
    const currentY = (e.clientY - rect.top) * scaleY;

    const width = currentX - startPoint.x;
    const height = currentY - startPoint.y;

    // Normalize to ensure positive width/height
    const bbox: BBox = {
      x: width < 0 ? currentX : startPoint.x,
      y: height < 0 ? currentY : startPoint.y,
      width: Math.abs(width),
      height: Math.abs(height)
    };

    setCurrentBBox(bbox);
  };

  const handleMouseUp = () => {
    setIsDrawing(false);
    setStartPoint(null);
  };

  const cropImageFromBBox = (bbox: BBox): Promise<string> => {
    return new Promise((resolve) => {
      const img = imageRef.current;
      if (!img) return;

      const canvas = document.createElement('canvas');
      canvas.width = bbox.width;
      canvas.height = bbox.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(img, bbox.x, bbox.y, bbox.width, bbox.height, 0, 0, bbox.width, bbox.height);
      resolve(canvas.toDataURL('image/jpeg', 0.95));
    });
  };

  const handleAddView = async () => {
    if (!currentBBox || currentBBox.width < 10 || currentBBox.height < 10) return;

    const preview = await cropImageFromBBox(currentBBox);
    const newView: CroppedView = {
      id: `view_${Date.now()}`,
      bbox: currentBBox,
      viewType: selectedViewType,
      preview
    };

    setCroppedViews(prev => [...prev, newView]);
    setCurrentBBox(null);
    setSelectedViewType('front'); // Reset to default
  };

  const handleRemoveView = (index: number) => {
    setCroppedViews(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleChangeViewType = (index: number, newType: string) => {
    setCroppedViews(prev => prev.map((view, idx) =>
      idx === index ? { ...view, viewType: newType } : view
    ));
  };

  const handleConfirmSingle = () => {
    if (currentBBox && currentBBox.width > 10 && currentBBox.height > 10) {
      onCropComplete(currentBBox, selectedViewType);
    }
  };

  const handleConfirmBatch = () => {
    if (batchMode && onBatchCropComplete && croppedViews.length > 0) {
      onBatchCropComplete(croppedViews);
    }
  };

  const handleReset = () => {
    setCurrentBBox(existingBBox || null);
    setCroppedViews([]);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-50 p-4">
      <div className="bg-[var(--bg-surface)] rounded-2xl w-[98vw] h-[96vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="bg-[var(--bg-elevated)] border-b border-[var(--border-default)] px-8 py-6 text-white">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-3xl font-bold mb-2 flex items-center gap-3">
                {batchMode ? '✂️ Crop Multiple Views' : '✏️ Edit View'}
                {batchMode && croppedViews.length > 0 && (
                  <span className="text-lg bg-white bg-opacity-20 px-4 py-1 rounded-full">
                    {croppedViews.length} view{croppedViews.length !== 1 ? 's' : ''} added
                  </span>
                )}
              </h2>
              <p className="text-[var(--text-muted)] text-lg">
                {batchMode
                  ? '🖱️ Draw boxes around each view, label them, and confirm all at once!'
                  : 'Click and drag to adjust the bounding box, then select the view type.'
                }
              </p>
            </div>
            <button
              onClick={onCancel}
              className="text-white hover:bg-white hover:bg-opacity-20 p-3 rounded-lg transition text-3xl font-bold"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Main Content - Canvas + Sidebar */}
        <div className="flex-1 flex gap-6 p-6 overflow-hidden">
          {/* Left: Canvas Area */}
          <div className="flex-1 bg-[var(--bg-elevated)] rounded-xl shadow-lg p-6 flex flex-col overflow-hidden">
            <div className="flex-1 flex items-center justify-center overflow-auto">
              <canvas
                ref={canvasRef}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                className="max-w-full max-h-full cursor-crosshair rounded-lg shadow-xl"
                style={{
                  border: '3px solid #3f3f46',
                  objectFit: 'contain'
                }}
              />
            </div>
          </div>

          {/* Right: Controls Sidebar */}
          <div className="w-96 flex flex-col gap-4 overflow-y-auto">
            {/* Current Drawing Controls */}
            {currentBBox && currentBBox.width > 10 && (
              <div className="bg-[var(--bg-elevated)] rounded-xl shadow-lg p-6 border-2 border-[var(--accent)]">
                <h3 className="text-xl font-bold text-[var(--text-primary)] mb-4 flex items-center gap-2">
                  <span className="text-2xl">🎯</span> Current Selection
                </h3>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-bold text-[var(--text-secondary)] mb-2">
                      Select View Type:
                    </label>
                    <select
                      value={selectedViewType}
                      onChange={(e) => setSelectedViewType(e.target.value)}
                      className="w-full px-4 py-3 text-base border-2 border-[var(--border-strong)] rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] font-medium"
                    >
                      {VIEW_TYPES.map(vt => (
                        <option key={vt.value} value={vt.value}>
                          {vt.icon} {vt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {batchMode ? (
                    <button
                      onClick={handleAddView}
                      className="w-full py-3 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 transition shadow-lg text-lg"
                    >
                      ➕ Add This View
                    </button>
                  ) : (
                    <button
                      onClick={handleConfirmSingle}
                      className="w-full py-3 bg-green-600 text-white font-bold rounded-lg hover:bg-green-700 transition shadow-lg text-lg"
                    >
                      ✓ Confirm
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Batch Mode: Added Views List */}
            {batchMode && (
              <div className="bg-[var(--bg-elevated)] rounded-xl shadow-lg p-6 flex-1 overflow-y-auto">
                <h3 className="text-xl font-bold text-[var(--text-primary)] mb-4 flex items-center gap-2">
                  <span className="text-2xl">📋</span> Added Views ({croppedViews.length})
                </h3>

                {croppedViews.length === 0 ? (
                  <div className="text-center py-8 text-[var(--text-muted)]">
                    <div className="text-6xl mb-3">✂️</div>
                    <p className="text-sm">No views added yet</p>
                    <p className="text-xs mt-1">Draw a box on the image to start</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {croppedViews.map((view, idx) => {
                      return (
                        <div
                          key={view.id}
                          className="border-2 rounded-lg p-3 hover:shadow-md transition"
                          style={{ borderColor: COLORS[idx % COLORS.length] }}
                        >
                          <div className="flex items-start gap-3">
                            <div className="flex-shrink-0">
                              <div
                                className="w-16 h-16 rounded-lg overflow-hidden border-2"
                                style={{ borderColor: COLORS[idx % COLORS.length] }}
                              >
                                {view.preview && (
                                  <img
                                    src={view.preview}
                                    alt={`View ${idx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </div>
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between mb-2">
                                <span
                                  className="text-lg font-bold"
                                  style={{ color: COLORS[idx % COLORS.length] }}
                                >
                                  View #{idx + 1}
                                </span>
                                <button
                                  onClick={() => handleRemoveView(idx)}
                                  className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1 rounded transition"
                                  title="Remove"
                                >
                                  🗑️
                                </button>
                              </div>
                              <select
                                value={view.viewType}
                                onChange={(e) => handleChangeViewType(idx, e.target.value)}
                                className="w-full px-2 py-1.5 text-sm border border-[var(--border-strong)] rounded focus:outline-none focus:ring-2 focus:ring-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                              >
                                {VIEW_TYPES.map(vt => (
                                  <option key={vt.value} value={vt.value}>
                                    {vt.icon} {vt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Instructions */}
            <div className="bg-[var(--bg-elevated)]/50 rounded-xl p-4 border-2 border-[var(--border-default)]">
              <h4 className="font-bold text-[var(--text-secondary)] mb-2 flex items-center gap-2">
                <span className="text-xl">💡</span> Instructions
              </h4>
              <ul className="text-sm text-[var(--text-muted)] space-y-1">
                <li>• Click and drag on the image to draw a box</li>
                <li>• Select the view type from the dropdown</li>
                {batchMode && <li>• Click "Add This View" to add it to the list</li>}
                {batchMode && <li>• Repeat for all views in your drawing</li>}
                <li>• Click "Confirm" when done</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Footer: Action Buttons */}
        <div className="bg-[var(--bg-elevated)] border-t-2 border-[var(--border-default)] px-8 py-5 flex gap-4 justify-between items-center">
          <div className="flex gap-3">
            <button
              onClick={handleReset}
              className="px-6 py-3 bg-[var(--bg-card)] text-[var(--text-secondary)] rounded-lg hover:bg-[var(--bg-elevated)] transition font-semibold text-lg"
            >
              🔄 Reset All
            </button>
            <button
              onClick={onCancel}
              className="px-6 py-3 bg-red-900/30 text-red-400 rounded-lg hover:bg-red-900/50 transition font-semibold text-lg"
            >
              ✖ Cancel
            </button>
          </div>

          {batchMode ? (
            <button
              onClick={handleConfirmBatch}
              disabled={croppedViews.length === 0}
              className="px-8 py-4 bg-gradient-to-r from-green-600 to-emerald-600 text-white font-bold rounded-lg hover:from-green-700 hover:to-emerald-700 transition disabled:from-[var(--bg-card)] disabled:to-[var(--bg-elevated)] disabled:cursor-not-allowed shadow-xl text-xl"
            >
              ✓ Confirm All {croppedViews.length > 0 && `(${croppedViews.length} views)`}
            </button>
          ) : (
            <button
              onClick={handleConfirmSingle}
              disabled={!currentBBox || currentBBox.width < 10 || currentBBox.height < 10}
              className="px-8 py-4 bg-gradient-to-r from-green-600 to-emerald-600 text-white font-bold rounded-lg hover:from-green-700 hover:to-emerald-700 transition disabled:from-[var(--bg-card)] disabled:to-[var(--bg-elevated)] disabled:cursor-not-allowed shadow-xl text-xl"
            >
              ✓ Confirm & Label
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
