import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extractResumeDocument,
  MAX_RESUME_BYTES,
  ResumeValidationError,
} from "@/lib/server/pdf";

function buildMinimalZipWithDocxXml(xmlContent: string): Buffer {
  const fileName = Buffer.from("word/document.xml", "utf8");
  const data = Buffer.from(xmlContent, "utf8");

  const localHeader = Buffer.alloc(30 + fileName.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0, 8); // store (uncompressed)
  localHeader.writeUInt32LE(data.length, 18);
  localHeader.writeUInt32LE(data.length, 22);
  localHeader.writeUInt16LE(fileName.length, 26);
  fileName.copy(localHeader, 30);

  return Buffer.concat([localHeader, data]);
}

describe("resume ingestion and document validation", () => {
  it("rejects unsupported extensions and empty buffers", () => {
    assert.throws(
      () =>
        extractResumeDocument(
          "resume.txt",
          "text/plain",
          Buffer.from("plain text resume body")
        ),
      (err: unknown) =>
        err instanceof ResumeValidationError &&
        err.message.includes("PDF (.pdf) or Word (.docx)")
    );

    assert.throws(
      () =>
        extractResumeDocument("resume.pdf", "application/pdf", Buffer.alloc(0)),
      (err: unknown) =>
        err instanceof ResumeValidationError && err.message.includes("empty")
    );
  });

  it("enforces the 5MB file size ceiling and genuine %PDF header", () => {
    const oversized = Buffer.alloc(MAX_RESUME_BYTES + 1, 0x25);
    assert.throws(
      () => extractResumeDocument("cv.pdf", "application/pdf", oversized),
      (err: unknown) =>
        err instanceof ResumeValidationError && err.message.includes("5MB")
    );

    assert.throws(
      () =>
        extractResumeDocument(
          "fake.pdf",
          "application/pdf",
          Buffer.from("NOT_A_PDF_HEADER_JUST_TEXT")
        ),
      (err: unknown) =>
        err instanceof ResumeValidationError &&
        err.message.includes("Invalid PDF header")
    );
  });

  it("extracts text from uncompressed PDF streams and rejects scanned image PDFs", () => {
    const scannedPdf = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Page >> endobj");
    assert.throws(
      () => extractResumeDocument("scan.pdf", "application/pdf", scannedPdf),
      (err: unknown) =>
        err instanceof ResumeValidationError &&
        err.message.includes("scanned image")
    );

    const textPdf = Buffer.from(
      "%PDF-1.4\nstream\nBT (Amina Rahman Senior Backend Engineer Python FastAPI PostgreSQL pgvector Redis 5 years experience) Tj ET\nendstream\n%%EOF"
    );
    const extracted = extractResumeDocument(
      "amina.pdf",
      "application/pdf",
      textPdf
    );
    assert.equal(extracted.fileExt, "pdf");
    assert.equal(extracted.canonicalMime, "application/pdf");
    assert.ok(extracted.rawText.includes("FastAPI"));
  });

  it("extracts readable paragraphs from DOCX archives", () => {
    const xml =
      "<w:document><w:body><w:p><w:r><w:t>Tariqul Islam — Senior Distributed Systems Engineer with TypeScript, Next.js, PostgreSQL, Redis, Docker, and Kubernetes production experience.</w:t></w:r></w:p></w:body></w:document>";
    const docxBuffer = buildMinimalZipWithDocxXml(xml);
    const extracted = extractResumeDocument(
      "candidate.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      docxBuffer
    );
    assert.equal(extracted.fileExt, "docx");
    assert.ok(extracted.rawText.includes("Distributed Systems"));
  });

  it("caps ZIP/DOCX decompression to prevent decompression bombs", async () => {
    const zlib = await import("node:zlib");
    const hugeZeros = Buffer.alloc(11 * 1024 * 1024, 0x41);
    const deflated = zlib.deflateRawSync(hugeZeros);
    const fileName = Buffer.from("word/document.xml", "utf8");
    const localHeader = Buffer.alloc(30 + fileName.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt32LE(deflated.length, 18);
    localHeader.writeUInt32LE(hugeZeros.length, 22);
    localHeader.writeUInt16LE(fileName.length, 26);
    fileName.copy(localHeader, 30);

    const zipBomb = Buffer.concat([localHeader, deflated]);
    assert.throws(
      () =>
        extractResumeDocument(
          "bomb.docx",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          zipBomb
        ),
      (err: unknown) => err instanceof ResumeValidationError
    );
  });
});
