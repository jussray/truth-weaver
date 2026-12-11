import { describe, expect, it, vi } from "vitest";
import { assessOcrQuality, ocrNoticePdf } from "./ocr-notice";
import { extractNoticePdfText } from "./extract-notice-pdf";

const { getDocument } = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ getDocument, GlobalWorkerOptions: {} }));
vi.mock("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url", () => ({ default: "/local-pdf-worker.mjs" }));

const text = "The attached notice requests a response by October twenty fourth and contains several statements requiring independent review.";

describe("scanned notice OCR warnings", () => {
  it("warns when confidence is low or missing", () => {
    expect(assessOcrQuality(text, 40)).toMatch(/blurry, incomplete, or unreadable/);
    expect(assessOcrQuality(text, Number.NaN)).toMatch(/unreadable/);
  });
  it("warns when too few words were detected despite high confidence", () => {
    expect(assessOcrQuality("blurred page", 98)).toMatch(/Retake the photo/);
  });
  it("flags moderate confidence for manual verification", () => {
    expect(assessOcrQuality(text, 76)).toMatch(/Compare names, dates, amounts/);
  });
  it("does not issue an additional quality warning on a legible scan", () => {
    expect(assessOcrQuality(text, 95)).toBeNull();
  });
});


describe("PDF loading-task disposal", () => {
  const fixture = () => new File(["a local test fixture"], "notice.pdf", { type: "application/pdf" });

  it("disposes the task after extracting selectable text", async () => {
    const destroy = vi.fn().mockResolvedValue(undefined);
    getDocument.mockImplementationOnce(() => ({
      destroy,
      promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({ getTextContent: async () => ({ items: [{ str: text }] }) }),
      }),
    }));
    await expect(extractNoticePdfText(fixture())).resolves.toEqual({ text, pages: 1 });
    expect(destroy).toHaveBeenCalledOnce();
  });

  it.each([
    ["selectable text", (file: File) => extractNoticePdfText(file)],
    ["OCR", (file: File) => ocrNoticePdf(file, vi.fn())],
  ] as const)("disposes the task when %s loading fails", async (_name, read) => {
    const destroy = vi.fn().mockResolvedValue(undefined);
    getDocument.mockImplementationOnce(() => ({
      destroy,
      promise: Promise.reject(new Error("Cannot read this PDF")),
    }));
    await expect(read(fixture())).rejects.toThrow("Cannot read this PDF");
    expect(destroy).toHaveBeenCalledOnce();
  });
});
