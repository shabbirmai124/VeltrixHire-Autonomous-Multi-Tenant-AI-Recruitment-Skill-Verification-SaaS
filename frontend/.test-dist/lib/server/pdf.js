"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ResumeValidationError = exports.MIN_READABLE_CHARS = exports.MAX_DECOMPRESSED_BYTES = exports.MAX_RESUME_BYTES = void 0;
exports.extractResumeDocument = extractResumeDocument;
const node_zlib_1 = require("node:zlib");
exports.MAX_RESUME_BYTES = 5 * 1024 * 1024;
exports.MAX_DECOMPRESSED_BYTES = 10 * 1024 * 1024;
exports.MIN_READABLE_CHARS = 80;
const PDF_MIMES = new Set([
    "application/pdf",
    "application/octet-stream",
    "",
    null,
    undefined,
]);
const DOCX_MIMES = new Set([
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/octet-stream",
    "",
    null,
    undefined,
]);
class ResumeValidationError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}
exports.ResumeValidationError = ResumeValidationError;
function decodePdfLiteralString(raw) {
    return raw
        .replace(/\\n/g, "\n")
        .replace(/\\r/g, "\r")
        .replace(/\\t/g, "\t")
        .replace(/\\\(/g, "(")
        .replace(/\\\)/g, ")")
        .replace(/\\\\/g, "\\")
        .replace(/\\([0-7]{1,3})/g, (_m, oct) => String.fromCharCode(parseInt(oct, 8)));
}
function extractTextFromPdfStreamText(content) {
    const parts = [];
    const tjArrayRegex = /\[([^\]]*)\]\s*TJ/g;
    const tjSingleRegex = /\((?:\\.|[^\\()])*\)\s*Tj/g;
    let m;
    const matches = [];
    while ((m = tjSingleRegex.exec(content)) !== null) {
        const inner = m[0].replace(/\)\s*Tj$/, "").slice(1);
        matches.push({ index: m.index, text: decodePdfLiteralString(inner) });
    }
    while ((m = tjArrayRegex.exec(content)) !== null) {
        const arrayBody = m[1];
        const strRegex = /\((?:\\.|[^\\()])*\)/g;
        let sm;
        const joined = [];
        while ((sm = strRegex.exec(arrayBody)) !== null) {
            joined.push(decodePdfLiteralString(sm[0].slice(1, -1)));
        }
        if (joined.length > 0) {
            matches.push({ index: m.index, text: joined.join("") });
        }
    }
    matches.sort((a, b) => a.index - b.index);
    for (const item of matches) {
        parts.push(item.text);
    }
    return parts.join(" ").replace(/\s+/g, " ").trim();
}
function extractPdfText(buf) {
    var _a;
    const rawLatin = buf.toString("latin1");
    const chunks = [];
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match;
    while ((match = streamRegex.exec(rawLatin)) !== null) {
        const streamOffset = match.index + match[0].indexOf(match[1]);
        const streamBytes = buf.subarray(streamOffset, streamOffset + match[1].length);
        let decoded = "";
        try {
            decoded = (0, node_zlib_1.inflateSync)(streamBytes, {
                maxOutputLength: exports.MAX_DECOMPRESSED_BYTES,
            }).toString("latin1");
        }
        catch (_b) {
            try {
                decoded = (0, node_zlib_1.inflateRawSync)(streamBytes, {
                    maxOutputLength: exports.MAX_DECOMPRESSED_BYTES,
                }).toString("latin1");
            }
            catch (_c) {
                decoded = streamBytes.toString("latin1");
            }
        }
        const extracted = extractTextFromPdfStreamText(decoded);
        if (extracted.length > 0) {
            chunks.push(extracted);
        }
    }
    if (chunks.join(" ").trim().length < exports.MIN_READABLE_CHARS) {
        const direct = extractTextFromPdfStreamText(rawLatin);
        if (direct.length > 0) {
            chunks.push(direct);
        }
    }
    if (chunks.join(" ").trim().length < exports.MIN_READABLE_CHARS) {
        // Fallback for plain ASCII text embedded inside uncompressed PDFs
        const readableRuns = (_a = rawLatin.match(/[A-Za-z0-9@.,:;+\-/#() ]{12,}/g)) !== null && _a !== void 0 ? _a : [];
        const filtered = readableRuns.filter((r) => !/^(obj|endobj|stream|endstream|FlateDecode|Type|Font|Catalog|Pages)/i.test(r.trim()));
        if (filtered.length > 0) {
            chunks.push(filtered.join(" "));
        }
    }
    return chunks.join("\n").replace(/\s+/g, " ").trim();
}
function safeInflateZipEntry(slice, method) {
    if (method === 0) {
        return slice.length <= exports.MAX_DECOMPRESSED_BYTES ? slice : null;
    }
    if (method === 8) {
        try {
            return (0, node_zlib_1.inflateRawSync)(slice, {
                maxOutputLength: exports.MAX_DECOMPRESSED_BYTES,
            });
        }
        catch (_a) {
            return null;
        }
    }
    return null;
}
function extractZipEntry(buf, targetPath) {
    // Scan local file headers (PK\x03\x04)
    let offset = 0;
    while (offset + 30 <= buf.length) {
        if (buf.readUInt32LE(offset) !== 0x04034b50) {
            break;
        }
        const compressionMethod = buf.readUInt16LE(offset + 8);
        const compressedSize = buf.readUInt32LE(offset + 18);
        const fileNameLen = buf.readUInt16LE(offset + 26);
        const extraLen = buf.readUInt16LE(offset + 28);
        const nameStart = offset + 30;
        const dataStart = nameStart + fileNameLen + extraLen;
        if (nameStart + fileNameLen > buf.length || dataStart > buf.length) {
            break;
        }
        const fileName = buf.toString("utf8", nameStart, nameStart + fileNameLen);
        if (fileName === targetPath && compressedSize > 0) {
            if (dataStart + compressedSize > buf.length) {
                return null;
            }
            const slice = buf.subarray(dataStart, dataStart + compressedSize);
            return safeInflateZipEntry(slice, compressionMethod);
        }
        if (compressedSize === 0 || dataStart + compressedSize > buf.length) {
            // Fallback: search central directory if data descriptor used
            break;
        }
        offset = dataStart + compressedSize;
    }
    // Central directory fallback (PK\x01\x02)
    const eocdSig = 0x06054b50;
    let eocdOffset = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
        if (buf.readUInt32LE(i) === eocdSig) {
            eocdOffset = i;
            break;
        }
    }
    if (eocdOffset === -1)
        return null;
    const cdOffset = buf.readUInt32LE(eocdOffset + 16);
    const totalEntries = buf.readUInt16LE(eocdOffset + 10);
    if (cdOffset >= buf.length)
        return null;
    let ptr = cdOffset;
    for (let i = 0; i < totalEntries && ptr + 46 <= buf.length; i += 1) {
        if (buf.readUInt32LE(ptr) !== 0x02014b50)
            break;
        const method = buf.readUInt16LE(ptr + 10);
        const compSize = buf.readUInt32LE(ptr + 20);
        const nameLen = buf.readUInt16LE(ptr + 28);
        const extraLen = buf.readUInt16LE(ptr + 30);
        const commentLen = buf.readUInt16LE(ptr + 32);
        const localHeaderOffset = buf.readUInt32LE(ptr + 42);
        if (ptr + 46 + nameLen > buf.length)
            break;
        const name = buf.toString("utf8", ptr + 46, ptr + 46 + nameLen);
        if (name === targetPath) {
            if (localHeaderOffset + 30 > buf.length)
                return null;
            const lNameLen = buf.readUInt16LE(localHeaderOffset + 26);
            const lExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
            const dStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
            if (dStart + compSize > buf.length)
                return null;
            const slice = buf.subarray(dStart, dStart + compSize);
            return safeInflateZipEntry(slice, method);
        }
        ptr += 46 + nameLen + extraLen + commentLen;
    }
    return null;
}
function extractDocxText(buf) {
    const xmlBuf = extractZipEntry(buf, "word/document.xml");
    if (!xmlBuf) {
        throw new ResumeValidationError("Could not read this DOCX file. Please upload a valid .docx or .pdf resume.");
    }
    const xml = xmlBuf.toString("utf8");
    return xml
        .replace(/<\/w:p>/g, "\n")
        .replace(/<w:tab\/>/g, " ")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/[ \t]+/g, " ")
        .replace(/\n{2,}/g, "\n")
        .trim();
}
function extractResumeDocument(filename, contentType, fileBytes) {
    const lowerName = (filename !== null && filename !== void 0 ? filename : "").toLowerCase().trim();
    const isPdf = lowerName.endsWith(".pdf");
    const isDocx = lowerName.endsWith(".docx");
    if (!isPdf && !isDocx) {
        throw new ResumeValidationError("Only PDF (.pdf) or Word (.docx) resumes are accepted.");
    }
    if (fileBytes.length === 0) {
        throw new ResumeValidationError("Uploaded resume file is empty.");
    }
    if (fileBytes.length > exports.MAX_RESUME_BYTES) {
        throw new ResumeValidationError("Resume file exceeds the 5MB maximum file size limit.");
    }
    if (isPdf) {
        if (!PDF_MIMES.has(contentType)) {
            throw new ResumeValidationError("Invalid MIME type for PDF resume.");
        }
        const trimmedHead = fileBytes.subarray(0, 64).toString("latin1").trimStart();
        if (!trimmedHead.startsWith("%PDF")) {
            throw new ResumeValidationError("Invalid PDF header. Please upload a genuine PDF resume.");
        }
        const rawText = extractPdfText(fileBytes);
        if (rawText.length < exports.MIN_READABLE_CHARS) {
            throw new ResumeValidationError("This PDF appears to be a scanned image with no selectable text. Please export and upload a standard text-based PDF or DOCX resume.");
        }
        return {
            rawText,
            fileExt: "pdf",
            canonicalMime: "application/pdf",
        };
    }
    if (!DOCX_MIMES.has(contentType)) {
        throw new ResumeValidationError("Invalid MIME type for DOCX resume.");
    }
    const rawText = extractDocxText(fileBytes);
    if (rawText.length < exports.MIN_READABLE_CHARS) {
        throw new ResumeValidationError("This DOCX document contains insufficient readable resume text.");
    }
    return {
        rawText,
        fileExt: "docx",
        canonicalMime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
}
