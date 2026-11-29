import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.js?url";
import { db } from "../lib/supabase";
import { detectMaterialType, normalizeIndexedText, uid } from "../lib/format";
import type { Material } from "../domain/types";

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
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const pages: string[] = [];
      for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 100); pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        pages.push(content.items.map((item) => "str" in item ? item.str : "").join(" "));
      }
      await pdf.destroy();
      return normalizeIndexedText(pages.join(" "));
    }
    if (extension === "docx") {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return normalizeIndexedText(result.value);
    }
  } catch {
    return "";
  }
  return "";
}

export async function uploadStorageFile(file: File | null | undefined, courseId: string, userId: string, isPersonal: boolean): Promise<string | null> {
  if (!file?.name) return null;
  if (file.size > 20 * 1024 * 1024) throw new Error("File exceeds the 20 MB upload limit.");
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-120);
  const visibility = isPersonal ? "personal" : "official";
  const path = `${courseId}/${userId}/${visibility}/${uid()}-${safeName}`;
  const { error } = await db.storage.from("lms-materials").upload(path, file, { cacheControl: "3600", upsert: false });
  if (error) throw error;
  return path;
}

export async function signedMaterialUrl(material: Material): Promise<string | null> {
  if (material.external_url) {
    const url = new URL(material.external_url);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS links are allowed.");
    return url.href;
  }
  if (!material.storage_path) return null;
  const { data, error } = await db.storage.from("lms-materials").createSignedUrl(material.storage_path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

export function materialTypeFor(file: File | null, selected: string): string {
  return file?.name ? detectMaterialType(file) : selected || "link";
}
