"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const ai_1 = require("@/lib/server/ai");
const pdf_1 = require("@/lib/server/pdf");
function buildMinimalZipWithDocxXml(xmlContent) {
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
(0, node_test_1.describe)("resume ingestion and document validation", () => {
    (0, node_test_1.it)("rejects unsupported extensions and empty buffers", () => {
        strict_1.default.throws(() => (0, pdf_1.extractResumeDocument)("resume.txt", "text/plain", Buffer.from("plain text resume body")), (err) => err instanceof pdf_1.ResumeValidationError &&
            err.message.includes("PDF (.pdf) or Word (.docx)"));
        strict_1.default.throws(() => (0, pdf_1.extractResumeDocument)("resume.pdf", "application/pdf", Buffer.alloc(0)), (err) => err instanceof pdf_1.ResumeValidationError && err.message.includes("empty"));
    });
    (0, node_test_1.it)("enforces the 5MB file size ceiling and genuine %PDF header", () => {
        const oversized = Buffer.alloc(pdf_1.MAX_RESUME_BYTES + 1, 0x25);
        strict_1.default.throws(() => (0, pdf_1.extractResumeDocument)("cv.pdf", "application/pdf", oversized), (err) => err instanceof pdf_1.ResumeValidationError && err.message.includes("5MB"));
        strict_1.default.throws(() => (0, pdf_1.extractResumeDocument)("fake.pdf", "application/pdf", Buffer.from("NOT_A_PDF_HEADER_JUST_TEXT")), (err) => err instanceof pdf_1.ResumeValidationError &&
            err.message.includes("Invalid PDF header"));
    });
    (0, node_test_1.it)("extracts text from uncompressed PDF streams and rejects scanned image PDFs", () => {
        const scannedPdf = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Page >> endobj");
        strict_1.default.throws(() => (0, pdf_1.extractResumeDocument)("scan.pdf", "application/pdf", scannedPdf), (err) => err instanceof pdf_1.ResumeValidationError &&
            err.message.includes("scanned image"));
        const textPdf = Buffer.from("%PDF-1.4\nstream\nBT (Amina Rahman Senior Backend Engineer Python FastAPI PostgreSQL pgvector Redis 5 years experience) Tj ET\nendstream\n%%EOF");
        const extracted = (0, pdf_1.extractResumeDocument)("amina.pdf", "application/pdf", textPdf);
        strict_1.default.equal(extracted.fileExt, "pdf");
        strict_1.default.equal(extracted.canonicalMime, "application/pdf");
        strict_1.default.ok(extracted.rawText.includes("FastAPI"));
    });
    (0, node_test_1.it)("extracts hex-encoded PDF text via ToUnicode CMap and preserves lines", () => {
        const cmap = "beginbfchar\n<0001> <0053>\n<0002> <0068>\n<0003> <0061>\n<0004> <0062>\n<0005> <0069>\n<0006> <0072>\nendbfchar";
        const line1Hex = "0001000200030004000400050006"; // Shabbir
        const asciiHex = Buffer.from("Used GitHub for 4 years building TypeScript and Next.js personal projects", "utf8")
            .toString("hex")
            .toUpperCase();
        const hexPdf = Buffer.from(`%PDF-1.4\nstream\n${cmap}\nendstream\nstream\nBT <${line1Hex}> Tj T* <${asciiHex}> Tj ET\nendstream\n%%EOF`);
        const extracted = (0, pdf_1.extractResumeDocument)("shabbir.pdf", "application/pdf", hexPdf);
        strict_1.default.ok(extracted.rawText.includes("Shabbir"));
        strict_1.default.ok(extracted.rawText.includes("Used GitHub for 4 years"));
        strict_1.default.ok(extracted.rawText.includes("\n"));
    });
    (0, node_test_1.it)("extracts readable paragraphs from DOCX archives", () => {
        const xml = "<w:document><w:body><w:p><w:r><w:t>Tariqul Islam — Senior Distributed Systems Engineer with TypeScript, Next.js, PostgreSQL, Redis, Docker, and Kubernetes production experience.</w:t></w:r></w:p></w:body></w:document>";
        const docxBuffer = buildMinimalZipWithDocxXml(xml);
        const extracted = (0, pdf_1.extractResumeDocument)("candidate.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docxBuffer);
        strict_1.default.equal(extracted.fileExt, "docx");
        strict_1.default.ok(extracted.rawText.includes("Distributed Systems"));
    });
    (0, node_test_1.it)("caps ZIP/DOCX decompression to prevent decompression bombs", async () => {
        const zlib = await Promise.resolve().then(() => __importStar(require("node:zlib")));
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
        strict_1.default.throws(() => (0, pdf_1.extractResumeDocument)("bomb.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", zipBomb), (err) => err instanceof pdf_1.ResumeValidationError);
    });
    (0, node_test_1.it)("does not fabricate work experience years when CV only mentions GitHub duration", async () => {
        const res = await (0, ai_1.evaluateResume)({
            resumeText: [
                "Shabbir Mia",
                "shabbir@example.com",
                "B.Sc in Computer Science",
                "Used GitHub for 4 years for open-source learning projects.",
                "Skills: GitHub, HTML, CSS, JavaScript",
            ].join("\n"),
            jobTitle: "Full-Stack Next.js Product Engineer",
            jobDescription: "Build Next.js and TypeScript web applications.",
            requiredSkills: ["TypeScript", "Next.js", "React"],
        });
        strict_1.default.equal(res.data.years_of_experience, 0);
        strict_1.default.ok(res.data.matched_strengths.some((s) => s.includes("4 years of GitHub")), `Expected GitHub strength note, got: ${JSON.stringify(res.data.matched_strengths)}`);
        strict_1.default.ok(!res.data.matched_strengths.some((s) => s.includes("3+ years")), "Must never fabricate 3+ years of experience");
        strict_1.default.ok(res.data.missing_gaps.some((g) => g.includes("No formal industry work experience")));
    });
});
