from io import BytesIO

from docx import Document
import pymupdf
from fastapi import HTTPException, status

MAX_RESUME_BYTES = 5 * 1024 * 1024  # 5 MB
MIN_READABLE_CHARS = 80

PDF_MIMES = {"application/pdf", "application/octet-stream", "", None}
DOCX_MIMES = {
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
    "",
    None,
}


def extract_resume_document(
    filename: str | None,
    content_type: str | None,
    file_bytes: bytes,
) -> tuple[str, str, str]:
    """Validate PDF or DOCX resume (<=5MB) and extract readable text.

    Returns (raw_text, file_extension, canonical_content_type).
    """
    lower_name = (filename or "").lower().strip()
    is_pdf = lower_name.endswith(".pdf")
    is_docx = lower_name.endswith(".docx")

    if not (is_pdf or is_docx):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF (.pdf) or Word (.docx) resumes are accepted.",
        )

    if not file_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded resume file is empty.",
        )

    if len(file_bytes) > MAX_RESUME_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Resume file exceeds the 5MB maximum file size limit.",
        )

    if is_pdf:
        if content_type not in PDF_MIMES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid MIME type for PDF resume.",
            )
        if not file_bytes.lstrip().startswith(b"%PDF"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid PDF header. Please upload a genuine PDF resume.",
            )
        try:
            with pymupdf.open(stream=file_bytes, filetype="pdf") as doc:
                pages = [page.get_text("text") for page in doc]
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Could not read this PDF file. Please export a clean PDF and retry.",
            ) from exc

        raw_text = "\n".join(pages).strip()
        if len(raw_text) < MIN_READABLE_CHARS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "This PDF appears to be a scanned image with no selectable text. "
                    "Please export and upload a standard text-based PDF or DOCX resume."
                ),
            )
        return raw_text, "pdf", "application/pdf"

    # DOCX extraction
    if content_type not in DOCX_MIMES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid MIME type for DOCX resume.",
        )
    try:
        doc = Document(BytesIO(file_bytes))
        chunks: list[str] = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_text = " | ".join(
                    cell.text.strip() for cell in row.cells if cell.text.strip()
                )
                if row_text:
                    chunks.append(row_text)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not read this DOCX file. Please upload a valid .docx or .pdf resume.",
        ) from exc

    raw_text = "\n".join(chunks).strip()
    if len(raw_text) < MIN_READABLE_CHARS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This DOCX document contains insufficient readable resume text.",
        )
    return (
        raw_text,
        "docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )


def validate_and_extract_pdf(
    filename: str | None,
    content_type: str | None,
    pdf_bytes: bytes,
) -> str:
    """Backward-compatible helper returning extracted text from PDF/DOCX."""
    text, _ext, _mime = extract_resume_document(filename, content_type, pdf_bytes)
    return text
