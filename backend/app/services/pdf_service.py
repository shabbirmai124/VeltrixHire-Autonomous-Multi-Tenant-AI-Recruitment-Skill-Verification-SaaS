from __future__ import annotations

import io
import re
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass

MAX_RESUME_BYTES = 5 * 1024 * 1024
MIN_READABLE_CHARS = 80

PDF_MIMES = {
    "application/pdf",
    "application/octet-stream",
    "",
    None,
}

DOCX_MIMES = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
    "",
    None,
}


class ResumeValidationError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(slots=True)
class ExtractedResumeDocument:
    raw_text: str
    file_ext: str
    canonical_mime: str


def _extract_pdf_text(file_bytes: bytes) -> str:
    try:
        import fitz  # PyMuPDF
    except ImportError as exc:
        raise ResumeValidationError(
            "PyMuPDF (fitz) is required for PDF resume parsing.", status_code=500
        ) from exc

    try:
        with fitz.open(stream=file_bytes, filetype="pdf") as doc:
            if doc.is_encrypted:
                raise ResumeValidationError(
                    "Password-protected PDFs cannot be parsed. Upload an unlocked PDF or DOCX."
                )
            pages = [page.get_text("text") for page in doc]
    except ResumeValidationError:
        raise
    except Exception as exc:
        raise ResumeValidationError(
            "Could not parse this PDF file. Please upload a valid text-based PDF or DOCX resume."
        ) from exc

    return re.sub(r"\s+", " ", "\n".join(pages)).strip()


def _extract_docx_text(file_bytes: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(file_bytes)) as archive:
            if "word/document.xml" not in archive.namelist():
                raise ResumeValidationError(
                    "Could not read this DOCX file. Please upload a valid .docx or .pdf resume."
                )
            xml_bytes = archive.read("word/document.xml")
    except ResumeValidationError:
        raise
    except Exception as exc:
        raise ResumeValidationError(
            "Could not read this DOCX file. Please upload a valid .docx or .pdf resume."
        ) from exc

    try:
        root = ET.fromstring(xml_bytes)
        text_nodes = [elem.text for elem in root.iter() if elem.text]
        return re.sub(r"\s+", " ", " ".join(text_nodes)).strip()
    except Exception as exc:
        raise ResumeValidationError("Malformed DOCX XML content.") from exc


def extract_resume_document(
    filename: str | None,
    content_type: str | None,
    file_bytes: bytes,
) -> ExtractedResumeDocument:
    lower_name = (filename or "").lower().strip()
    is_pdf = lower_name.endswith(".pdf")
    is_docx = lower_name.endswith(".docx")

    if not is_pdf and not is_docx:
        raise ResumeValidationError("Only PDF (.pdf) or Word (.docx) resumes are accepted.")

    if not file_bytes:
        raise ResumeValidationError("Uploaded resume file is empty.")

    if len(file_bytes) > MAX_RESUME_BYTES:
        raise ResumeValidationError("Resume file exceeds the 5MB maximum file size limit.")

    if is_pdf:
        if content_type not in PDF_MIMES:
            raise ResumeValidationError("Invalid MIME type for PDF resume.")
        if not file_bytes[:64].lstrip().startswith(b"%PDF"):
            raise ResumeValidationError("Invalid PDF header. Please upload a genuine PDF resume.")
        raw_text = _extract_pdf_text(file_bytes)
        if len(raw_text) < MIN_READABLE_CHARS:
            raise ResumeValidationError(
                "This PDF appears to be a scanned image with no selectable text. Please export and upload a standard text-based PDF or DOCX resume."
            )
        return ExtractedResumeDocument(
            raw_text=raw_text,
            file_ext="pdf",
            canonical_mime="application/pdf",
        )

    if content_type not in DOCX_MIMES:
        raise ResumeValidationError("Invalid MIME type for DOCX resume.")
    raw_text = _extract_docx_text(file_bytes)
    if len(raw_text) < MIN_READABLE_CHARS:
        raise ResumeValidationError("This DOCX document contains insufficient readable resume text.")

    return ExtractedResumeDocument(
        raw_text=raw_text,
        file_ext="docx",
        canonical_mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
