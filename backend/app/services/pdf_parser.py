from __future__ import annotations

import io
import os
import re
import zipfile
import zlib
from dataclasses import dataclass
from xml.etree import ElementTree

MAX_RESUME_BYTES = 5 * 1024 * 1024
ALLOWED_EXTENSIONS = {"pdf", "docx"}

try:
    import fitz  # type: ignore[import-not-found]
except ImportError:  # pragma: no cover - stdlib fallback active when PyMuPDF is absent
    fitz = None  # type: ignore[assignment]


class ResumeValidationError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass
class ExtractedResume:
    raw_text: str
    file_ext: str
    canonical_mime: str


def _decode_pdf_literal(raw: str) -> str:
    return (
        raw.replace(r"\(", "(")
        .replace(r"\)", ")")
        .replace(r"\\n", "\n")
        .replace(r"\n", "\n")
        .replace(r"\r", " ")
        .replace(r"\t", " ")
        .replace(r"\\", "\\")
    )


def _extract_pdf_operators(content: str) -> list[str]:
    chunks: list[str] = []
    for match in re.finditer(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj", content):
        chunks.append(_decode_pdf_literal(match.group(1)))
    for array_match in re.finditer(r"\[(.*?)\]\s*TJ", content, re.DOTALL):
        for lit in re.finditer(
            r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", array_match.group(1)
        ):
            chunks.append(_decode_pdf_literal(lit.group(1)))
    return chunks


def _extract_pdf_text_stdlib(file_bytes: bytes) -> str:
    collected: list[str] = []
    pos = 0
    while True:
        idx = file_bytes.find(b"stream", pos)
        if idx == -1:
            break
        start = idx + 6
        if file_bytes[start : start + 2] == b"\r\n":
            start += 2
        elif file_bytes[start : start + 1] in (b"\n", b"\r"):
            start += 1
        end = file_bytes.find(b"endstream", start)
        if end == -1:
            break
        raw_stream = file_bytes[start:end].rstrip(b"\r\n")
        decoded = ""
        try:
            decoded = zlib.decompress(raw_stream).decode("latin-1", errors="ignore")
        except Exception:
            decoded = raw_stream.decode("latin-1", errors="ignore")
        collected.extend(_extract_pdf_operators(decoded))
        pos = end + 9

    if not collected:
        collected.extend(
            _extract_pdf_operators(file_bytes.decode("latin-1", errors="ignore"))
        )
    return re.sub(r"\s+", " ", " ".join(collected)).strip()


def extract_pdf_text(file_bytes: bytes) -> str:
    if fitz is not None:
        try:
            with fitz.open(stream=file_bytes, filetype="pdf") as doc:
                parts = [page.get_text("text") for page in doc]
            text = re.sub(r"\s+", " ", " ".join(parts)).strip()
            if text:
                return text
        except Exception:
            pass
    return _extract_pdf_text_stdlib(file_bytes)


def extract_docx_text(file_bytes: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            if "word/document.xml" not in archive.namelist():
                raise ResumeValidationError(
                    "Invalid DOCX archive: missing word/document.xml."
                )
            xml_bytes = archive.read("word/document.xml")
    except ResumeValidationError:
        raise
    except Exception as exc:
        raise ResumeValidationError(
            "Unable to parse DOCX archive. Please upload a valid .docx or .pdf resume."
        ) from exc

    try:
        root = ElementTree.fromstring(xml_bytes)
        texts = [node.text.strip() for node in root.iter() if node.text and node.text.strip()]
        return re.sub(r"\s+", " ", " ".join(texts)).strip()
    except Exception as exc:
        raise ResumeValidationError(
            "Unable to extract text from DOCX document."
        ) from exc


def extract_resume_document(
    filename: str, content_type: str | None, file_bytes: bytes
) -> ExtractedResume:
    ext = os.path.splitext((filename or "").lower())[1].lstrip(".")
    if ext not in ALLOWED_EXTENSIONS:
        raise ResumeValidationError(
            "Unsupported file type. Please upload a .pdf or .docx resume."
        )
    if not file_bytes:
        raise ResumeValidationError("Uploaded resume file is empty.")
    if len(file_bytes) > MAX_RESUME_BYTES:
        raise ResumeValidationError(
            "Resume exceeds the maximum allowed size of 5 MB."
        )

    if ext == "pdf":
        if not file_bytes.startswith(b"%PDF-"):
            raise ResumeValidationError(
                "Invalid PDF file header. Please export a genuine PDF resume."
            )
        raw_text = extract_pdf_text(file_bytes)
        if len(raw_text) < 40:
            raise ResumeValidationError(
                "Could not extract readable text from this PDF. Please upload a text-based PDF (not a scanned image) or DOCX file.",
                status=422,
            )
        return ExtractedResume(
            raw_text=raw_text[:24000],
            file_ext="pdf",
            canonical_mime="application/pdf",
        )

    if not file_bytes.startswith(b"PK"):
        raise ResumeValidationError(
            "Invalid DOCX archive signature. Please upload a valid .docx file."
        )
    raw_text = extract_docx_text(file_bytes)
    if len(raw_text) < 40:
        raise ResumeValidationError(
            "Uploaded DOCX file appears empty. Please ensure your resume contains selectable text.",
            status=422,
        )
    return ExtractedResume(
        raw_text=raw_text[:24000],
        file_ext="docx",
        canonical_mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
