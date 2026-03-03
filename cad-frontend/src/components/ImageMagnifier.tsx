/**
 * Image Magnifier - Zoom on Hover for Reference Drawings
 *
 * Shows a magnified view when hovering over the image
 */

import { useState, useRef, MouseEvent } from 'react';

interface ImageMagnifierProps {
  src: string;
  alt?: string;
  magnifierHeight?: number;
  magnifierWidth?: number;
  zoomLevel?: number;
  className?: string;
}

export default function ImageMagnifier({
  src,
  alt = "Reference drawing",
  magnifierHeight = 200,
  magnifierWidth = 200,
  zoomLevel = 2.5,
  className = ""
}: ImageMagnifierProps) {
  const [showMagnifier, setShowMagnifier] = useState(false);
  const [[x, y], setXY] = useState([0, 0]);
  const [[imgWidth, imgHeight], setSize] = useState([0, 0]);
  const imgRef = useRef<HTMLImageElement>(null);

  const mouseEnter = (e: MouseEvent<HTMLImageElement>) => {
    const elem = e.currentTarget;
    const { width, height } = elem.getBoundingClientRect();
    // Use the displayed size, not natural size
    setSize([width, height]);
    setShowMagnifier(true);
    console.log('[ImageMagnifier] Mouse enter, size:', width, 'x', height);
  };

  const mouseMove = (e: MouseEvent<HTMLImageElement>) => {
    const elem = e.currentTarget;
    const { top, left } = elem.getBoundingClientRect();

    // Calculate cursor position on image
    const x = e.clientX - left;
    const y = e.clientY - top;
    setXY([x, y]);
  };

  const mouseLeave = () => {
    setShowMagnifier(false);
  };

  return (
    <div className={`relative inline-block ${className}`}>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onMouseEnter={mouseEnter}
        onMouseMove={mouseMove}
        onMouseLeave={mouseLeave}
        style={{
          width: '100%',
          height: 'auto',
          objectFit: 'contain',
          display: 'block'
        }}
        className="cursor-crosshair"
      />

      {/* Magnifier Glass */}
      {showMagnifier && (
        <div
          style={{
            position: 'absolute',
            // Position the magnifier centered on the cursor
            left: `${x - magnifierWidth / 2}px`,
            top: `${y - magnifierHeight / 2}px`,
            pointerEvents: 'none',
            width: `${magnifierWidth}px`,
            height: `${magnifierHeight}px`,
            border: '3px solid #3b82f6',
            borderRadius: '50%',
            backgroundColor: 'rgba(255, 255, 255, 0.1)',
            backgroundImage: `url('${src}')`,
            backgroundRepeat: 'no-repeat',
            // Calculate background position
            backgroundSize: `${imgWidth * zoomLevel}px ${imgHeight * zoomLevel}px`,
            backgroundPositionX: `${-x * zoomLevel + magnifierWidth / 2}px`,
            backgroundPositionY: `${-y * zoomLevel + magnifierHeight / 2}px`,
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
            zIndex: 1000,
          }}
        >
          {/* Crosshair in center */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-px h-full bg-blue-400 opacity-50" />
            <div className="w-full h-px bg-blue-400 opacity-50 absolute" />
          </div>
        </div>
      )}

      {/* Hint text */}
      <div className="absolute bottom-2 left-2 bg-black bg-opacity-60 text-white text-xs px-2 py-1 rounded pointer-events-none">
        Hover to magnify
      </div>
    </div>
  );
}
