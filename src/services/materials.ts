import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { db } from "../lib/supabase";
import { detectMaterialType, normalizeIndexedText, safeExternalUrl, uid } from "../lib/format";
import { isValidUuid } from "../server/security";
import type { Material } from "../domain/types";

const ALLOWED_EXTENSIONS = new Set([
  "pdf",
  "doc",
  "docx",
  "ppt",
  "pptx",
  "xls",
  "xlsx",
  "txt",
  "md",
  "csv",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
]);

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;

export function validateUploadFile(file: File): void {
  if (file.size <= 0) {
    throw new Error("Empty files cannot be uploaded.");
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("File exceeds the 20 MB upload limit.");
  }
  if (file.name.includes("..") || file.name.includes("/") || file.name.includes("\\")) {
    throw new Error("Invalid file name.");
  }
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(
      "Unsupported file type. Upload PDF, Office documents, TXT/MD/CSV, or PNG/JPG/WEBP/GIF images.",
    );
  }
}

export async function extractMaterialText(file?: File | null): Promise<string> {
  if (!file?.name) return "";
  const extension = file.name.split(".").pop()?.toLowerCase();
  try {
    if (["txt", "md", "csv"].includes(extension || "")) {
      return normalizeIndexedText(await file.slice(0, 5 * 1024 * 1024).text());
    }
    if (extension === "pdf") {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(await file.arrayBuffer()),
      });
      const pdf = await loadingTask.promise;
      const pages: string[] = [];
      for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 100); pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        pages.push(
          content.items.map((item) => ("str" in item ? item.str : "")).join(" "),
        );
      }
      await loadingTask.destroy();
      return normalizeIndexedText(pages.join(" "));
    }
    if (extension === "docx") {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({
        arrayBuffer: await file.arrayBuffer(),
      });
      return normalizeIndexedText(result.value);
    }
  } catch {
    return "";
  }
  return "";
}

export async function uploadStorageFile(
  file: File | null | undefined,
  courseId: string,
  userId: string,
): Promise<string | null> {
  if (!file?.name) return null;
  if (!isValidUuid(courseId) || !isValidUuid(userId)) {
    throw new Error("Invalid subject or user storage target.");
  }
  validateUploadFile(file);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-120);
  // Student uploads are strictly confined to their personal folder inside the private bucket
  const path = `${courseId}/${userId}/personal/${uid()}-${safeName}`;
  const { error } = await db.storage
    .from("lms-materials")
    .upload(path, file, { cacheControl: "3600", upsert: false });
  if (error) throw error;
  return path;
}

export async function signedMaterialUrl(material: Material): Promise<string | null> {
  if (material.external_url) {
    const valid = safeExternalUrl(material.external_url);
    if (!valid) throw new Error("Only HTTP and HTTPS links are allowed.");
    return valid;
  }
  if (!material.storage_path) return null;
  const cleanPath = material.storage_path.replace(/^\/+/, "").trim();
  const parts = cleanPath.split("/");
  if (
    parts.length !== 4 ||
    !isValidUuid(parts[0]) ||
    !isValidUuid(parts[1]) ||
    (parts[2] !== "personal" && parts[2] !== "official")
  ) {
    throw new Error("Blocked invalid storage path.");
  }
  const { data, error } = await db.storage
    .from("lms-materials")
    .createSignedUrl(cleanPath, 3600);
  if (error) {
    if (/not found/i.test(error.message)) {
      throw new Error(
        "File is missing from cloud storage (Object not found). Re-upload the attachment or view the saved text notes below.",
      );
    }
    throw error;
  }
  return data.signedUrl;
}

export function materialTypeFor(file: File | null, selected: string): string {
  return file?.name ? detectMaterialType(file) : selected || "link";
}
