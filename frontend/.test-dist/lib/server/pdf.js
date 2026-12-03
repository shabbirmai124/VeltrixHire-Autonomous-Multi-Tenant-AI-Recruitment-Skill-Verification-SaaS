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
function parseToUnicodeCmap(content, cmap) {
    var _a;
    if (!content.includes("beginbfchar") && !content.includes("beginbfrange")) {
        return;
    }
    const bfcharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
    let m;
    while ((m = bfcharRegex.exec(content)) !== null) {
        const pairRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
        let pm;
        while ((pm = pairRegex.exec(m[1])) !== null) {
            const src = pm[1].toUpperCase();
            const dstHex = pm[2];
            const decoded = decodeUtf16Hex(dstHex);
            if (decoded)
                cmap.set(src, decoded);
        }
    }
    const bfrangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((m = bfrangeRegex.exec(content)) !== null) {
        const rangeRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]+)\])/g;
        let rm;
        while ((rm = rangeRegex.exec(m[1])) !== null) {
            const startCode = parseInt(rm[1], 16);
            const endCode = parseInt(rm[2], 16);
            const width = rm[1].length;
            if (!Number.isFinite(startCode) || !Number.isFinite(endCode) || endCode - startCode > 1024) {
                continue;
            }
            if (rm[3]) {
                const dstStart = parseInt(rm[3], 16);
                for (let code = startCode; code <= endCode; code += 1) {
                    const srcHex = code.toString(16).toUpperCase().padStart(width, "0");
                    const charCode = dstStart + (code - startCode);
                    if (charCode > 0 && charCode <= 0x10ffff) {
                        cmap.set(srcHex, String.fromCodePoint(charCode));
                    }
                }
            }
            else if (rm[4]) {
                const dstItems = (_a = rm[4].match(/<([0-9a-fA-F]+)>/g)) !== null && _a !== void 0 ? _a : [];
                for (let idx = 0; idx < dstItems.length && startCode + idx <= endCode; idx += 1) {
                    const srcHex = (startCode + idx).toString(16).toUpperCase().padStart(width, "0");
                    const decoded = decodeUtf16Hex(dstItems[idx].slice(1, -1));
                    if (decoded)
                        cmap.set(srcHex, decoded);
                }
            }
        }
    }
}
function decodeUtf16Hex(hex) {
    const clean = hex.replace(/\s+/g, "");
    if (clean.length === 0)
        return "";
    if (clean.length % 4 === 0) {
        let out = "";
        for (let i = 0; i < clean.length; i += 4) {
            const code = parseInt(clean.slice(i, i + 4), 16);
            if (code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) {
                out += String.fromCharCode(code);
            }
        }
        return out;
    }
    let out = "";
    for (let i = 0; i + 1 < clean.length; i += 2) {
        const code = parseInt(clean.slice(i, i + 2), 16);
        if (code >= 0x20 && code <= 0x7e) {
            out += String.fromCharCode(code);
        }
    }
    return out;
}
function decodePdfHexString(rawHex, cmap) {
    const hex = rawHex.replace(/\s+/g, "").toUpperCase();
    if (!hex)
        return "";
    if (cmap.size > 0) {
        let out = "";
        let i = 0;
        let matched = 0;
        while (i < hex.length) {
            const four = hex.slice(i, i + 4);
            if (four.length === 4 && cmap.has(four)) {
                out += cmap.get(four);
                i += 4;
                matched += 1;
                continue;
            }
            const two = hex.slice(i, i + 2);
            if (two.length === 2 && cmap.has(two)) {
                out += cmap.get(two);
                i += 2;
                matched += 1;
                continue;
            }
            i += 2;
        }
        if (matched > 0) {
            return out;
        }
    }
    if (hex.startsWith("FEFF")) {
        return decodeUtf16Hex(hex.slice(4));
    }
    // Try printable ASCII pairs first
    let ascii = "";
    let printableCount = 0;
    let totalPairs = 0;
    for (let i = 0; i + 1 < hex.length; i += 2) {
        const code = parseInt(hex.slice(i, i + 2), 16);
        totalPairs += 1;
        if ((code >= 0x20 && code <= 0x7e) || code === 0x09 || code === 0x0a) {
            ascii += String.fromCharCode(code);
            printableCount += 1;
        }
    }
    if (totalPairs > 0 && printableCount / totalPairs >= 0.7) {
        return ascii;
    }
    return decodeUtf16Hex(hex);
}
function extractTextFromPdfStreamText(content, cmap) {
    const tokens = [];
    const tjArrayRegex = /\[([^\]]*)\]\s*TJ/g;
    const tjSingleRegex = /(?:\((?:\\.|[^\\()])*\)|<([0-9a-fA-F\s]+)>)\s*(?:Tj|'|")/g;
    const lineBreakRegex = /(?:^|[\s\])])(T\*|Td|TD|ET)(?=$|\s)/g;
    let m;
    while ((m = tjSingleRegex.exec(content)) !== null) {
        if (m[1] !== undefined) {
            const decoded = decodePdfHexString(m[1], cmap);
            if (decoded)
                tokens.push({ index: m.index, text: decoded });
        }
        else {
            const raw = m[0].replace(/\)\s*(?:Tj|'|")$/, "");
            const openIdx = raw.indexOf("(");
            if (openIdx !== -1) {
                tokens.push({
                    index: m.index,
                    text: decodePdfLiteralString(raw.slice(openIdx + 1)),
                });
            }
        }
    }
    while ((m = tjArrayRegex.exec(content)) !== null) {
        const arrayBody = m[1];
        const elemRegex = /\((?:\\.|[^\\()])*\)|<([0-9a-fA-F\s]+)>/g;
        let sm;
        const joined = [];
        while ((sm = elemRegex.exec(arrayBody)) !== null) {
            if (sm[1] !== undefined) {
                joined.push(decodePdfHexString(sm[1], cmap));
            }
            else {
                joined.push(decodePdfLiteralString(sm[0].slice(1, -1)));
            }
        }
        const line = joined.join("");
        if (line) {
            tokens.push({ index: m.index, text: line });
        }
    }
    while ((m = lineBreakRegex.exec(content)) !== null) {
        tokens.push({ index: m.index + m[0].indexOf(m[1]), text: "\n", isNewline: true });
    }
    tokens.sort((a, b) => a.index - b.index);
    let out = "";
    for (const tok of tokens) {
        if (tok.isNewline) {
            if (out && !out.endsWith("\n")) {
                out += "\n";
            }
        }
        else {
            if (out && !out.endsWith("\n") && !out.endsWith(" ")) {
                out += " ";
            }
            out += tok.text;
        }
    }
    return out
        .split("\n")
        .map((line) => line.replace(/[ \t]+/g, " ").trim())
        .filter((line) => line.length > 0)
        .join("\n");
}
function inflatePdfStream(streamBytes) {
    try {
        return (0, node_zlib_1.inflateSync)(streamBytes, {
            maxOutputLength: exports.MAX_DECOMPRESSED_BYTES,
        }).toString("latin1");
    }
    catch (_a) {
        try {
            return (0, node_zlib_1.inflateRawSync)(streamBytes, {
                maxOutputLength: exports.MAX_DECOMPRESSED_BYTES,
            }).toString("latin1");
        }
        catch (_b) {
            return streamBytes.toString("latin1");
        }
    }
}
function extractPdfText(buf) {
    var _a;
    const rawLatin = buf.toString("latin1");
    const decodedStreams = [];
    const cmap = new Map();
    const streamRegex = /stream[ \t]*\r?\n([\s\S]*?)\r?\n?endstream/g;
    let match;
    while ((match = streamRegex.exec(rawLatin)) !== null) {
        const streamOffset = match.index + match[0].indexOf(match[1]);
        const streamBytes = buf.subarray(streamOffset, streamOffset + match[1].length);
        const decoded = inflatePdfStream(streamBytes);
        decodedStreams.push(decoded);
        parseToUnicodeCmap(decoded, cmap);
    }
    parseToUnicodeCmap(rawLatin, cmap);
    const chunks = [];
    for (const decoded of decodedStreams) {
        const extracted = extractTextFromPdfStreamText(decoded, cmap);
        if (extracted.length > 0) {
            chunks.push(extracted);
        }
    }
    if (chunks.join("\n").trim().length < exports.MIN_READABLE_CHARS) {
        const direct = extractTextFromPdfStreamText(rawLatin, cmap);
        if (direct.length > 0) {
            chunks.push(direct);
        }
    }
    if (chunks.join("\n").trim().length < exports.MIN_READABLE_CHARS) {
        // Fallback for plain ASCII text embedded inside uncompressed PDFs
        const readableRuns = (_a = rawLatin.match(/[A-Za-z0-9@.,:;+\-/#() ]{12,}/g)) !== null && _a !== void 0 ? _a : [];
        const filtered = readableRuns.filter((r) => !/^(obj|endobj|stream|endstream|FlateDecode|Type|Font|Catalog|Pages)/i.test(r.trim()));
        if (filtered.length > 0) {
            chunks.push(filtered.join("\n"));
        }
    }
    return chunks
        .join("\n")
        .split("\n")
        .map((line) => line.replace(/[ \t]+/g, " ").trim())
        .filter((line) => line.length > 0)
        .join("\n")
        .trim();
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
