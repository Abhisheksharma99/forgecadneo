"""
Image Preprocessor - OpenCV preprocessing with visualization

This module preprocesses engineering drawings and returns visualizations
of each step so users can see what OpenCV is doing.
"""
import cv2
import numpy as np
from pathlib import Path
from typing import Dict, Tuple
import base64


class ImagePreprocessor:
    """
    Preprocess engineering drawings using OpenCV.

    Returns visual feedback for each preprocessing step.
    """

    def __init__(self):
        self.steps_applied = []

    def preprocess_drawing(self, image_path: str, output_dir: str) -> Dict[str, str]:
        """
        Apply full preprocessing pipeline with visualization.

        Args:
            image_path: Path to input drawing
            output_dir: Directory to save intermediate images

        Returns:
            Dict with paths to all intermediate images
        """
        output_path = Path(output_dir)
        output_path.mkdir(parents=True, exist_ok=True)

        # Read image
        img = cv2.imread(image_path)
        if img is None:
            raise ValueError(f"Could not read image: {image_path}")

        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

        results = {}

        # Save original
        original_path = output_path / "01_original.png"
        cv2.imwrite(str(original_path), img)
        results["original"] = str(original_path)

        # Step 1: Contrast enhancement (CLAHE)
        enhanced = self._enhance_contrast(gray)
        enhanced_path = output_path / "02_enhanced.png"
        cv2.imwrite(str(enhanced_path), enhanced)
        results["enhanced"] = str(enhanced_path)
        self.steps_applied.append("CLAHE Contrast Enhancement")

        # Step 2: Noise reduction (Bilateral Filter)
        denoised = self._reduce_noise(enhanced)
        denoised_path = output_path / "03_denoised.png"
        cv2.imwrite(str(denoised_path), denoised)
        results["denoised"] = str(denoised_path)
        self.steps_applied.append("Bilateral Filter Noise Reduction")

        # Step 3: Edge detection (Canny)
        edges = self._detect_edges(denoised)
        edges_path = output_path / "04_edges.png"
        cv2.imwrite(str(edges_path), edges)
        results["edges"] = str(edges_path)
        self.steps_applied.append("Canny Edge Detection")

        # Step 4: Binarization (Adaptive Threshold)
        binary = self._binarize(denoised)
        binary_path = output_path / "05_binary.png"
        cv2.imwrite(str(binary_path), binary)
        results["binary"] = str(binary_path)
        self.steps_applied.append("Adaptive Thresholding")

        # Step 5: Deskewing (if needed)
        try:
            deskewed, angle = self._deskew(denoised)
            deskewed_path = output_path / "06_deskewed.png"
            cv2.imwrite(str(deskewed_path), deskewed)
            results["deskewed"] = str(deskewed_path)
            results["skew_angle"] = angle
            self.steps_applied.append(f"Deskewing (angle: {angle:.2f}°)")
        except Exception as e:
            print(f"Skipping deskew: {e}")
            results["deskewed"] = results["denoised"]
            results["skew_angle"] = 0.0

        # Final preprocessed image (for OCR)
        final = deskewed if "deskewed" in locals() else denoised
        final_path = output_path / "07_final_preprocessed.png"
        cv2.imwrite(str(final_path), final)
        results["final"] = str(final_path)

        results["steps_applied"] = self.steps_applied

        return results

    def _enhance_contrast(self, gray_img: np.ndarray) -> np.ndarray:
        """
        Apply CLAHE (Contrast Limited Adaptive Histogram Equalization).

        This improves contrast locally, making dimension text more readable.
        """
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        return clahe.apply(gray_img)

    def _reduce_noise(self, img: np.ndarray) -> np.ndarray:
        """
        Apply bilateral filter to reduce noise while preserving edges.

        This is better than Gaussian blur for technical drawings.
        """
        return cv2.bilateralFilter(img, d=9, sigmaColor=75, sigmaSpace=75)

    def _detect_edges(self, img: np.ndarray) -> np.ndarray:
        """
        Detect edges using Canny edge detector.

        Useful for visualizing drawing structure.
        """
        return cv2.Canny(img, threshold1=50, threshold2=150)

    def _binarize(self, img: np.ndarray) -> np.ndarray:
        """
        Convert to binary (black & white) using adaptive thresholding.

        Better than global threshold for drawings with varying lighting.
        """
        return cv2.adaptiveThreshold(
            img,
            maxValue=255,
            adaptiveMethod=cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
            thresholdType=cv2.THRESH_BINARY,
            blockSize=11,
            C=2
        )

    def _deskew(self, img: np.ndarray) -> Tuple[np.ndarray, float]:
        """
        Detect and correct skew angle.

        Returns:
            Tuple of (deskewed_image, skew_angle_degrees)
        """
        # Detect lines using Hough Transform
        edges = cv2.Canny(img, 50, 150, apertureSize=3)
        lines = cv2.HoughLines(edges, 1, np.pi / 180, 200)

        if lines is None:
            return img, 0.0

        # Calculate angles
        angles = []
        for rho, theta in lines[:, 0]:
            angle = np.degrees(theta) - 90
            if -45 < angle < 45:  # Only consider reasonable angles
                angles.append(angle)

        if not angles:
            return img, 0.0

        # Median angle is likely the skew
        skew_angle = np.median(angles)

        # Only deskew if angle is significant
        if abs(skew_angle) < 0.5:
            return img, skew_angle

        # Rotate image
        (h, w) = img.shape
        center = (w // 2, h // 2)
        M = cv2.getRotationMatrix2D(center, skew_angle, 1.0)
        deskewed = cv2.warpAffine(
            img, M, (w, h),
            flags=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_REPLICATE
        )

        return deskewed, skew_angle

    def create_comparison_image(
        self,
        original_path: str,
        enhanced_path: str,
        output_path: str
    ) -> str:
        """
        Create side-by-side comparison of original vs enhanced.

        Args:
            original_path: Path to original image
            enhanced_path: Path to enhanced image
            output_path: Where to save comparison

        Returns:
            Path to comparison image
        """
        original = cv2.imread(original_path)
        enhanced = cv2.imread(enhanced_path)

        # Resize if needed to match heights
        h1, w1 = original.shape[:2]
        h2, w2 = enhanced.shape[:2]

        if h1 != h2:
            scale = h1 / h2
            enhanced = cv2.resize(enhanced, (int(w2 * scale), h1))

        # Create side-by-side
        comparison = np.hstack([original, enhanced])

        # Add labels
        font = cv2.FONT_HERSHEY_SIMPLEX
        cv2.putText(comparison, "Original", (10, 30), font, 1, (0, 255, 0), 2)
        cv2.putText(comparison, "Enhanced", (w1 + 10, 30), font, 1, (0, 255, 0), 2)

        cv2.imwrite(output_path, comparison)
        return output_path


def enhance_for_ocr(image_path: str) -> np.ndarray:
    """
    Quick preprocessing for OCR (no visualization).

    Returns numpy array ready for OCR.
    """
    preprocessor = ImagePreprocessor()
    img = cv2.imread(image_path, cv2.IMREAD_GRAYSCALE)

    enhanced = preprocessor._enhance_contrast(img)
    denoised = preprocessor._reduce_noise(enhanced)

    return denoised
