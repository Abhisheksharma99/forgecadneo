"""
Tests for P7.5/P7.6 — PDF pipeline modernisation.

Covers:
  - Rasterisation parity: pypdfium2 produces valid PNG at expected dimensions,
    4000px cap honoured.
  - Vector context extraction: CAD-like PDF returns context; scanned/raster PDF
    returns None; non-CAD (few vector objects) returns None.
  - Wiring: build_vision_message threads vector context into text for PDF paths;
    non-PDF paths leave text unchanged.
  - Non-PDF path: encode_image on a plain PNG is unaffected.
  - Multi-sheet drawing sets: every sheet is rasterised, labelled and reaches
    the model, units are detected, and single-sheet behaviour is unchanged.

Run with:
    conda run -n forgecad python -m pytest tests/test_pdf_pipeline.py -q -p no:warnings
"""

import io
import os
import tempfile

import pytest
from PIL import Image


# ---------------------------------------------------------------------------
# Synthetic PDF helpers
# ---------------------------------------------------------------------------

def _make_image_only_pdf(path: str) -> None:
    """Create a raster-only PDF (Pillow image embedded) — mimics a scanned drawing."""
    img = Image.new("RGB", (595, 842), "white")
    buf = io.BytesIO()
    img.save(buf, format="PDF")
    with open(path, "wb") as f:
        f.write(buf.getvalue())


def _make_vector_pdf(path: str, text: str = "50mm x 30mm R5 0.5mm") -> None:
    """Create a minimal valid PDF with text + path objects (simulates CAD export)."""
    # Content stream: text object + 5 line segments (paths)
    content = (
        f"BT /F1 12 Tf 100 730 Td ({text}) Tj ET\n"
        "100 700 m 500 700 l S\n"
        "100 600 m 400 600 l S\n"
        "200 500 m 300 500 l S\n"
        "150 400 m 450 400 l S\n"
        "100 300 m 500 300 l S\n"
    ).encode()

    obj1 = b"1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n"
    obj2 = b"2 0 obj\n<</Type /Pages /Kids [3 0 R] /Count 1>>\nendobj\n"
    obj3 = (
        b"3 0 obj\n<</Type /Page /Parent 2 0 R "
        b"/MediaBox [0 0 595 842] "
        b"/Resources <</Font <</F1 4 0 R>>>> "
        b"/Contents 5 0 R>>\nendobj\n"
    )
    obj4 = b"4 0 obj\n<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>\nendobj\n"
    obj5 = (
        f"5 0 obj\n<</Length {len(content)}>>\nstream\n".encode()
        + content
        + b"\nendstream\nendobj\n"
    )

    header = b"%PDF-1.4\n"
    offsets: list[int] = []
    data = header
    for obj in [obj1, obj2, obj3, obj4, obj5]:
        offsets.append(len(data))
        data += obj

    xref_offset = len(data)
    xref = "xref\n0 6\n0000000000 65535 f \n"
    for off in offsets:
        xref += f"{off:010d} 00000 n \n"
    trailer = f"trailer\n<</Size 6 /Root 1 0 R>>\nstartxref\n{xref_offset}\n%%EOF\n"

    with open(path, "wb") as f:
        f.write(data + xref.encode() + trailer.encode())


def _make_text_only_pdf(path: str) -> None:
    """PDF with text but barely any vector lines (not a CAD drawing)."""
    content = b"BT /F1 12 Tf 100 730 Td (Hello world) Tj ET\n100 700 m 102 700 l S\n"
    obj1 = b"1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n"
    obj2 = b"2 0 obj\n<</Type /Pages /Kids [3 0 R] /Count 1>>\nendobj\n"
    obj3 = (
        b"3 0 obj\n<</Type /Page /Parent 2 0 R "
        b"/MediaBox [0 0 595 842] "
        b"/Resources <</Font <</F1 4 0 R>>>> "
        b"/Contents 5 0 R>>\nendobj\n"
    )
    obj4 = b"4 0 obj\n<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>\nendobj\n"
    obj5 = (
        f"5 0 obj\n<</Length {len(content)}>>\nstream\n".encode()
        + content
        + b"\nendstream\nendobj\n"
    )

    header = b"%PDF-1.4\n"
    offsets: list[int] = []
    data = header
    for obj in [obj1, obj2, obj3, obj4, obj5]:
        offsets.append(len(data))
        data += obj

    xref_offset = len(data)
    xref = "xref\n0 6\n0000000000 65535 f \n"
    for off in offsets:
        xref += f"{off:010d} 00000 n \n"
    trailer = f"trailer\n<</Size 6 /Root 1 0 R>>\nstartxref\n{xref_offset}\n%%EOF\n"

    with open(path, "wb") as f:
        f.write(data + xref.encode() + trailer.encode())


# ---------------------------------------------------------------------------
# P7.5 — Rasterisation parity tests
# ---------------------------------------------------------------------------

class TestRasterisationParity:
    def test_produces_valid_png(self, tmp_path):
        """_convert_pdf_to_png produces a PNG file with correct extension."""
        from app.ai.multi_model_client import _convert_pdf_to_png

        pdf_path = str(tmp_path / "test.pdf")
        _make_vector_pdf(pdf_path)
        png_path = _convert_pdf_to_png(pdf_path)

        assert png_path.endswith(".png"), "Output must be a .png"
        assert os.path.isfile(png_path), "PNG file must exist on disk"
        img = Image.open(png_path)
        assert img.format == "PNG"

    def test_standard_page_dimensions(self, tmp_path):
        """A4 (595x842 pts) at 2x zoom → 1190x1684 px (parity with original fitz 2x)."""
        from app.ai.multi_model_client import _convert_pdf_to_png

        pdf_path = str(tmp_path / "a4.pdf")
        _make_vector_pdf(pdf_path)
        png_path = _convert_pdf_to_png(pdf_path)
        img = Image.open(png_path)
        w, h = img.size
        # At exactly 2x scale: 595*2=1190, 842*2=1684
        assert w == 1190, f"Expected width 1190 at 2× zoom, got {w}"
        assert h == 1684, f"Expected height 1684 at 2× zoom, got {h}"

    def test_large_page_cap_at_4000px(self, tmp_path):
        """Oversized PDFs are capped so longest dimension ≤ 4000 px."""
        import pypdfium2 as pdfium
        from app.ai.multi_model_client import _convert_pdf_to_png

        # Create a large page PDF (A0: 3370×2384 pts → 2x = 6740×4768, exceeds cap)
        pdf_path = str(tmp_path / "large.pdf")
        doc = pdfium.PdfDocument.new()
        doc.new_page(width=3370, height=2384)
        doc.save(pdf_path)
        doc.close()

        png_path = _convert_pdf_to_png(pdf_path)
        img = Image.open(png_path)
        w, h = img.size
        assert max(w, h) <= 4000, f"Expected cap at 4000px, got {w}x{h}"

    def test_encode_image_on_pdf_returns_base64(self, tmp_path):
        """encode_image on a PDF path auto-converts and returns valid base64."""
        import base64
        from app.ai.multi_model_client import encode_image

        pdf_path = str(tmp_path / "enc.pdf")
        _make_vector_pdf(pdf_path)
        image_data, media_type = encode_image(pdf_path)
        assert media_type == "image/png"
        # Must be valid base64
        decoded = base64.standard_b64decode(image_data)
        assert decoded[:8] == b"\x89PNG\r\n\x1a\n", "Decoded bytes must be PNG magic"


# ---------------------------------------------------------------------------
# P7.5 — No fitz / pymupdf import anywhere in app/
# ---------------------------------------------------------------------------

class TestNoFitzImport:
    def test_no_fitz_or_pymupdf_in_app(self):
        """Ensure there are no remaining 'import fitz' or 'pymupdf' references in app/ .py files."""
        import subprocess
        # --include excludes .pyc / binary files; -I skips binary files for safety
        result = subprocess.run(
            ["grep", "-rn", "-I", "--include=*.py", r"import fitz\|pymupdf", "app/"],
            capture_output=True,
            text=True,
        )
        assert result.stdout.strip() == "", (
            f"Found fitz/pymupdf references:\n{result.stdout}"
        )


# ---------------------------------------------------------------------------
# P7.6 — Vector context extraction
# ---------------------------------------------------------------------------

class TestVectorContextExtraction:
    def test_vector_pdf_returns_context(self, tmp_path):
        """A CAD-like PDF with text + lines returns a non-None context string."""
        from app.ai.multi_model_client import extract_pdf_vector_context

        pdf_path = str(tmp_path / "cad.pdf")
        _make_vector_pdf(pdf_path, text="50mm x 30mm R5 0.5mm")
        ctx = extract_pdf_vector_context(pdf_path)

        assert ctx is not None, "Expected context for vector CAD PDF"
        assert "[PDF Vector Context]" in ctx
        assert "lines" in ctx
        # Dimension strings from the text layer should be captured
        assert "50mm" in ctx or "30mm" in ctx or "R5" in ctx

    def test_scanned_pdf_returns_none(self, tmp_path):
        """An image-only (raster) PDF with no text layer returns None."""
        from app.ai.multi_model_client import extract_pdf_vector_context

        pdf_path = str(tmp_path / "scan.pdf")
        _make_image_only_pdf(pdf_path)
        ctx = extract_pdf_vector_context(pdf_path)
        assert ctx is None, "Expected None for scanned/raster PDF"

    def test_text_only_pdf_with_few_vectors_returns_none(self, tmp_path):
        """A PDF with text but barely any vector paths (< 5) returns None."""
        from app.ai.multi_model_client import extract_pdf_vector_context

        pdf_path = str(tmp_path / "text_only.pdf")
        _make_text_only_pdf(pdf_path)
        ctx = extract_pdf_vector_context(pdf_path)
        assert ctx is None, "Expected None for non-CAD PDF with too few vector objects"

    def test_context_length_capped(self, tmp_path):
        """Returned context is always ≤ 2000 chars."""
        from app.ai.multi_model_client import extract_pdf_vector_context

        pdf_path = str(tmp_path / "cad2.pdf")
        _make_vector_pdf(pdf_path)
        ctx = extract_pdf_vector_context(pdf_path)
        if ctx is not None:
            assert len(ctx) <= 2000, f"Context too long: {len(ctx)} chars"


# ---------------------------------------------------------------------------
# P7.6 — Wiring into build_vision_message
# ---------------------------------------------------------------------------

class TestBuildVisionMessageWiring:
    def test_non_pdf_image_path_unchanged(self, tmp_path):
        """A PNG path does NOT trigger vector context extraction."""
        from unittest.mock import patch
        from app.ai.multi_model_client import build_vision_message

        png_path = str(tmp_path / "img.png")
        img = Image.new("RGB", (100, 100), "white")
        img.save(png_path)

        with patch("app.ai.multi_model_client.extract_pdf_vector_context") as mock_extract:
            msg = build_vision_message("Describe this image", image_path=png_path)
            mock_extract.assert_not_called()

        # Text block should be exactly the original text (no context appended)
        text_blocks = [b for b in msg["content"] if b["type"] == "text"]
        assert text_blocks[0]["text"] == "Describe this image"

    def test_pdf_path_appends_context_to_text(self, tmp_path):
        """When image_path is a .pdf and extract finds context, text is augmented."""
        from unittest.mock import patch
        from app.ai.multi_model_client import build_vision_message

        pdf_path = str(tmp_path / "drawing.pdf")
        _make_vector_pdf(pdf_path)

        fake_ctx = "[PDF Vector Context] Page: 595x842 pts\nVector objects: 5 lines"

        # Patch encode_image to avoid actual file I/O for the image block
        with (
            patch("app.ai.multi_model_client.extract_pdf_vector_context", return_value=fake_ctx),
            patch("app.ai.multi_model_client.encode_image", return_value=("AAAA", "image/png")),
        ):
            msg = build_vision_message("Analyse drawing", image_path=pdf_path)

        text_blocks = [b for b in msg["content"] if b["type"] == "text"]
        assert fake_ctx in text_blocks[0]["text"], "Vector context must be appended to text"
        assert "Analyse drawing" in text_blocks[0]["text"], "Original text must be preserved"

    def test_pre_supplied_context_is_used_without_auto_extract(self, tmp_path):
        """Caller-supplied pdf_vector_context skips auto-extraction entirely."""
        from unittest.mock import patch
        from app.ai.multi_model_client import build_vision_message

        pdf_path = str(tmp_path / "drawing2.pdf")
        _make_vector_pdf(pdf_path)
        pre_ctx = "Caller-supplied context"

        with (
            patch("app.ai.multi_model_client.extract_pdf_vector_context") as mock_extract,
            patch("app.ai.multi_model_client.encode_image", return_value=("AAAA", "image/png")),
        ):
            msg = build_vision_message("Analyse", image_path=pdf_path, pdf_vector_context=pre_ctx)
            mock_extract.assert_not_called()

        text_blocks = [b for b in msg["content"] if b["type"] == "text"]
        assert pre_ctx in text_blocks[0]["text"]

    def test_no_image_path_no_context(self):
        """build_vision_message with no image_path stays text-only and unchanged."""
        from app.ai.multi_model_client import build_vision_message

        msg = build_vision_message("Text only message")
        assert msg["role"] == "user"
        text_blocks = [b for b in msg["content"] if b["type"] == "text"]
        assert text_blocks[0]["text"] == "Text only message"


# ---------------------------------------------------------------------------
# Non-PDF path: encode_image on a real PNG is unaffected
# ---------------------------------------------------------------------------

class TestEncodeImageNonPdf:
    def test_png_encode_unchanged(self, tmp_path):
        """encode_image on a PNG returns (base64_str, 'image/png') as before."""
        import base64
        from app.ai.multi_model_client import encode_image

        png_path = str(tmp_path / "plain.png")
        img = Image.new("RGB", (50, 50), "blue")
        img.save(png_path)

        data, mime = encode_image(png_path)
        assert mime == "image/png"
        decoded = base64.standard_b64decode(data)
        assert decoded[:8] == b"\x89PNG\r\n\x1a\n"

    def test_jpeg_encode_unchanged(self, tmp_path):
        """encode_image on a JPEG returns (base64_str, 'image/jpeg') as before."""
        import base64
        from app.ai.multi_model_client import encode_image

        jpg_path = str(tmp_path / "plain.jpg")
        img = Image.new("RGB", (50, 50), "red")
        img.save(jpg_path, format="JPEG")

        data, mime = encode_image(jpg_path)
        assert mime == "image/jpeg"
        decoded = base64.standard_b64decode(data)
        assert decoded[:2] == b"\xff\xd8", "Expected JPEG magic bytes"


# ---------------------------------------------------------------------------
# Multi-sheet drawing sets — every sheet must reach the model
# ---------------------------------------------------------------------------

def _make_multi_sheet_pdf(path: str, sheet_texts: list[str]) -> None:
    """Create a multi-page CAD-like PDF, one page per entry in sheet_texts."""
    n = len(sheet_texts)
    objs: list[bytes] = []

    # 1 = catalog, 2 = pages, 3 = font, then per page: page obj + content obj
    page_ids = [4 + 2 * i for i in range(n)]
    kids = " ".join(f"{pid} 0 R" for pid in page_ids)

    objs.append(b"1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n")
    objs.append(
        f"2 0 obj\n<</Type /Pages /Kids [{kids}] /Count {n}>>\nendobj\n".encode()
    )
    objs.append(b"3 0 obj\n<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>\nendobj\n")

    for i, text in enumerate(sheet_texts):
        pid = page_ids[i]
        cid = pid + 1
        content = (
            f"BT /F1 12 Tf 100 730 Td ({text}) Tj ET\n"
            "100 700 m 500 700 l S\n"
            "100 600 m 400 600 l S\n"
            "200 500 m 300 500 l S\n"
            "150 400 m 450 400 l S\n"
            "100 300 m 500 300 l S\n"
        ).encode()
        objs.append(
            f"{pid} 0 obj\n<</Type /Page /Parent 2 0 R "
            f"/MediaBox [0 0 595 842] "
            f"/Resources <</Font <</F1 3 0 R>>>> "
            f"/Contents {cid} 0 R>>\nendobj\n".encode()
        )
        objs.append(
            f"{cid} 0 obj\n<</Length {len(content)}>>\nstream\n".encode()
            + content
            + b"\nendstream\nendobj\n"
        )

    data = b"%PDF-1.4\n"
    offsets: list[int] = []
    for obj in objs:
        offsets.append(len(data))
        data += obj

    xref_offset = len(data)
    xref = f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n"
    for off in offsets:
        xref += f"{off:010d} 00000 n \n"
    trailer = (
        f"trailer\n<</Size {len(objs) + 1} /Root 1 0 R>>\n"
        f"startxref\n{xref_offset}\n%%EOF\n"
    )

    with open(path, "wb") as f:
        f.write(data + xref.encode() + trailer.encode())


class TestMultiSheetRasterisation:
    def test_all_sheets_rendered(self, tmp_path):
        """convert_pdf_to_pngs returns one PNG per page, in order."""
        from app.ai.multi_model_client import convert_pdf_to_pngs

        pdf_path = str(tmp_path / "set.pdf")
        _make_multi_sheet_pdf(pdf_path, ["SHEET ONE 4.000", "SHEET TWO .150", "SHEET THREE R.313"])
        pngs = convert_pdf_to_pngs(pdf_path)

        assert len(pngs) == 3, f"Expected 3 sheets, got {len(pngs)}"
        assert all(os.path.isfile(p) for p in pngs)
        # Page 1 keeps the legacy <stem>.png name used by the drawing endpoint
        assert pngs[0] == str(tmp_path / "set.png")
        assert pngs[1].endswith("_p2.png") and pngs[2].endswith("_p3.png")

    def test_page_cap_respected(self, tmp_path):
        """A PDF longer than max_pages is truncated, not rendered in full."""
        from app.ai.multi_model_client import convert_pdf_to_pngs

        pdf_path = str(tmp_path / "long.pdf")
        _make_multi_sheet_pdf(pdf_path, [f"SHEET {i}" for i in range(12)])
        pngs = convert_pdf_to_pngs(pdf_path, max_pages=8)
        assert len(pngs) == 8

    def test_rendered_pages_are_reused(self, tmp_path):
        """A second call reuses the PNGs on disk rather than re-rendering."""
        from unittest.mock import patch
        from app.ai.multi_model_client import convert_pdf_to_pngs

        pdf_path = str(tmp_path / "reuse.pdf")
        _make_multi_sheet_pdf(pdf_path, ["A", "B"])
        first = convert_pdf_to_pngs(pdf_path)

        with patch("app.ai.multi_model_client._render_page") as mock_render:
            second = convert_pdf_to_pngs(pdf_path)
            mock_render.assert_not_called()
        assert first == second

    def test_single_page_pdf_still_works(self, tmp_path):
        """A one-sheet PDF returns exactly one PNG at the legacy path."""
        from app.ai.multi_model_client import convert_pdf_to_pngs

        pdf_path = str(tmp_path / "one.pdf")
        _make_vector_pdf(pdf_path)
        pngs = convert_pdf_to_pngs(pdf_path)
        assert pngs == [str(tmp_path / "one.png")]


class TestMultiSheetVectorContext:
    def test_context_covers_every_sheet(self, tmp_path):
        """Vector context names each sheet and carries its dimensions."""
        from app.ai.multi_model_client import extract_pdf_vector_context

        pdf_path = str(tmp_path / "set2.pdf")
        _make_multi_sheet_pdf(pdf_path, ["STOCK 4.000", "HOLES .150", "POCKET R.313"])
        ctx = extract_pdf_vector_context(pdf_path)

        assert ctx is not None
        assert "3 sheet(s)" in ctx
        for n in (1, 2, 3):
            assert f"SHEET {n} OF 3" in ctx
        # Dimensions from the later sheets must survive, not just sheet 1's
        assert "4.000" in ctx and ".150" in ctx and "R.313" in ctx

    def test_inch_units_detected(self, tmp_path):
        """A title block reading 'DIMENSIONS ARE IN INCHES' is reported."""
        from app.ai.multi_model_client import extract_pdf_vector_context

        pdf_path = str(tmp_path / "inch.pdf")
        _make_vector_pdf(pdf_path, text="4.000 DIMENSIONS ARE IN INCHES")
        ctx = extract_pdf_vector_context(pdf_path)
        assert "Title-block units: INCH" in ctx


class TestDetectDrawingUnits:
    @pytest.mark.parametrize(
        "text,expected",
        [
            ("DIMENSIONS ARE IN INCHES", "inch"),
            ("dimensions are in inches", "inch"),
            ("DIMENSIONS ARE IN MILLIMETERS", "mm"),
            ("ALL DIMS IN MM", "mm"),
            ("NO UNIT STATEMENT HERE", None),
        ],
    )
    def test_units(self, text, expected):
        from app.ai.multi_model_client import detect_drawing_units

        assert detect_drawing_units(text) == expected


class TestDrawingSetGuidance:
    def test_multi_sheet_rules_only_for_sets(self):
        from app.ai.multi_model_client import drawing_set_guidance

        assert "MULTI-SHEET DRAWING SET" in drawing_set_guidance(3, None)
        assert "MULTI-SHEET DRAWING SET" not in drawing_set_guidance(1, None)

    def test_inch_guidance_demands_mm_conversion(self):
        from app.ai.multi_model_client import drawing_set_guidance

        guidance = drawing_set_guidance(1, "inch")
        assert "inch = 25.4" in guidance

    def test_mm_guidance_has_no_conversion(self):
        from app.ai.multi_model_client import drawing_set_guidance

        assert "25.4" not in drawing_set_guidance(1, "mm")


class TestMultiSheetVisionMessage:
    def test_every_sheet_becomes_a_labelled_image(self, tmp_path):
        """build_vision_message emits one labelled image block per sheet."""
        from app.ai.multi_model_client import build_vision_message

        pdf_path = str(tmp_path / "set3.pdf")
        _make_multi_sheet_pdf(pdf_path, ["STOCK 4.000", "HOLES .150", "POCKET R.313"])
        msg = build_vision_message("Model this", image_path=pdf_path)

        images = [b for b in msg["content"] if b["type"] == "image_url"]
        assert len(images) == 3, f"Expected 3 sheet images, got {len(images)}"

        labels = [b["text"] for b in msg["content"] if b["type"] == "text"]
        joined = "\n".join(labels)
        for n in (1, 2, 3):
            assert f"SHEET {n} OF 3:" in joined

    def test_guidance_reaches_the_model(self, tmp_path):
        """Sheet-handling and unit rules are in the first text block."""
        from app.ai.multi_model_client import build_vision_message

        pdf_path = str(tmp_path / "set4.pdf")
        _make_multi_sheet_pdf(
            pdf_path, ["STOCK 4.000 DIMENSIONS ARE IN INCHES", "HOLES .150"]
        )
        msg = build_vision_message("Model this", image_path=pdf_path)

        head = msg["content"][0]["text"]
        assert "Model this" in head
        assert "MULTI-SHEET DRAWING SET" in head
        assert "inch = 25.4" in head

    def test_single_sheet_pdf_has_no_sheet_labels(self, tmp_path):
        """A one-sheet PDF is presented exactly as before — its single image
        carries no 'SHEET n OF m:' label."""
        from app.ai.multi_model_client import build_vision_message

        pdf_path = str(tmp_path / "one2.pdf")
        _make_vector_pdf(pdf_path)
        msg = build_vision_message("Model this", image_path=pdf_path)

        images = [b for b in msg["content"] if b["type"] == "image_url"]
        assert len(images) == 1
        # Label blocks are the ones after "Reference images:"; none should exist
        head = [b["text"] for b in msg["content"] if b["type"] == "text"]
        after_ref = head[head.index("Reference images:") + 1:]
        assert after_ref == [], f"Unexpected image labels: {after_ref}"

    def test_additional_images_still_appended(self, tmp_path):
        """Reference crops passed alongside a PDF are not dropped."""
        from app.ai.multi_model_client import build_vision_message

        pdf_path = str(tmp_path / "set5.pdf")
        _make_multi_sheet_pdf(pdf_path, ["A 4.000", "B .150"])
        crop = str(tmp_path / "crop.png")
        Image.new("RGB", (40, 40), "white").save(crop)

        msg = build_vision_message("Model this", image_path=pdf_path, additional_images=[crop])
        images = [b for b in msg["content"] if b["type"] == "image_url"]
        assert len(images) == 3, "2 sheets + 1 crop expected"


class TestDrawingFlowSendsEverySheet:
    """The drawing upload path renders only sheet 1 in its crop preview, which
    makes it look as though later sheets are ignored. These pin down that the
    model actually receives all of them."""

    def test_agent_receives_every_sheet(self, tmp_path):
        from unittest.mock import patch

        from app.ai.tool_based_agent import process_with_tools

        pdf_path = str(tmp_path / "set.pdf")
        _make_multi_sheet_pdf(pdf_path, ["STOCK 4.000", "HOLES .150", "POCKET R.313"])

        captured = {}

        def capture(model_key=None, messages=None, **kwargs):
            captured["messages"] = messages
            raise RuntimeError("stop before the network call")

        with patch("app.ai.model_router.openrouter_chat", side_effect=capture):
            process_with_tools(
                user_message="Create an OpenSCAD model from this engineering drawing.",
                image_path=pdf_path,
                model="claude-sonnet-4.6",
            )

        user_msg = next(m for m in captured["messages"] if m["role"] == "user")
        images = [b for b in user_msg["content"] if b["type"] == "image_url"]
        assert len(images) == 3, f"Expected all 3 sheets, got {len(images)}"

        labels = "\n".join(
            b["text"] for b in user_msg["content"] if b["type"] == "text"
        )
        for n in (1, 2, 3):
            assert f"SHEET {n} OF 3:" in labels

    def test_inner_code_agent_also_sees_every_sheet(self, tmp_path):
        """Both agent layers matter: the inner one writes the actual geometry."""
        from unittest.mock import patch

        from app.ai.tool_based_agent import call_inner_agent, build_vision_message

        pdf_path = str(tmp_path / "set2.pdf")
        _make_multi_sheet_pdf(pdf_path, ["STOCK 4.000", "HOLES .150"])

        captured = {}

        def capture(model_key=None, messages=None, **kwargs):
            captured["messages"] = messages
            return {"choices": [{"message": {"content": "cube(1);"}, "finish_reason": "stop"}]}

        vision_msg = build_vision_message("draw it", image_path=pdf_path)
        with patch("app.ai.model_router.openrouter_chat", side_effect=capture):
            call_inner_agent(
                messages_to_send=[vision_msg],
                base_code=None,
                user_text="draw it",
                error=None,
                model_key="claude-sonnet-4.6",
                needs_vision=True,
            )

        user_msg = next(m for m in captured["messages"] if m["role"] == "user")
        images = [b for b in user_msg["content"] if b["type"] == "image_url"]
        assert len(images) == 2
