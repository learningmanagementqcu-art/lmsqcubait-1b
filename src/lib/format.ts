export function formatDate(value?: string | Date | null, options: Intl.DateTimeFormatOptions = {}): string {
  if (!value) return "No date";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return new Intl.DateTimeFormat("en-PH", options).format(date);
}

export function formatDateTime(value?: string | Date | null): string {
  return formatDate(value, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function relativeDate(value?: string | null): string {
  if (!value) return "";
  const diff = new Date(value).getTime() - Date.now();
  const days = Math.ceil(diff / 86400000);
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 7) return `Due in ${days} days`;
  return formatDate(value, { month: "short", day: "numeric" });
}

export function initials(value?: string | null): string {
  return String(value || "U").trim().split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
}

export function uid(): string {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function localDateTimeValue(date = new Date()): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function displayName(profileName?: string | null, email?: string): string {
  return profileName || email?.split("@")[0] || "Student";
}

export function recentSearchesKey(userId?: string): string {
  return `learnspace.recentSearches.${userId || "guest"}`;
}

export function readRecentSearches(userId?: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(recentSearchesKey(userId)) || "[]");
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberRecentSearches(userId: string | undefined, query: string, existing: string[]): string[] {
  const value = query.trim();
  if (!value) return existing;
  const next = [value, ...existing.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, 6);
  try {
    localStorage.setItem(recentSearchesKey(userId), JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}

export function detectMaterialType(file?: File | null): string {
  if (!file) return "other";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "pdf";
  if (["doc", "docx", "odt"].includes(extension || "")) return "document";
  if (["ppt", "pptx"].includes(extension || "")) return "presentation";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(extension || "")) return "image";
  if (["txt", "md"].includes(extension || "")) return "text";
  return "other";
}

export function normalizeIndexedText(text: string): string {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, 500000);
}

export function courseCoverClass(id: string): string {
  const classes = ["", "blue", "amber", "rose", "lilac"];
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return classes[Math.abs(hash) % classes.length];
}
