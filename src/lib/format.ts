export function formatDate(
  value?: string | Date | null,
  options: Intl.DateTimeFormatOptions = {},
): string {
  if (!value) return "No date";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return new Intl.DateTimeFormat("en-PH", options).format(date);
}

export function formatDateTime(value?: string | Date | null): string {
  return formatDate(value, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function relativeDate(value?: string | null): string {
  if (!value) return "";
  const diff = new Date(value).getTime() - Date.now();
  const days = Math.ceil(diff / 86400000);
  if (days < 0) {
    const abs = Math.abs(days);
    return `${abs} day${abs === 1 ? "" : "s"} overdue`;
  }
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 7) return `Due in ${days} days`;
  return formatDate(value, { month: "short", day: "numeric" });
}

export function initials(value?: string | null): string {
  return String(value || "U")
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function uid(): string {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function localDateTimeValue(date = new Date()): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

export function displayName(profileName?: string | null, email?: string): string {
  return profileName?.trim() || email?.split("@")[0] || "Student";
}

export function recentSearchesKey(userId?: string): string {
  return `learnspace.recentSearches.${userId || "guest"}`;
}

export function readRecentSearches(userId?: string): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(recentSearchesKey(userId)) || "[]");
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string").slice(0, 6)
      : [];
  } catch {
    return [];
  }
}

export function rememberRecentSearches(
  userId: string | undefined,
  query: string,
  existing: string[],
): string[] {
  const value = query.trim();
  if (!value) return existing;
  const next = [
    value,
    ...existing.filter((item) => item.toLowerCase() !== value.toLowerCase()),
  ].slice(0, 6);
  try {
    localStorage.setItem(recentSearchesKey(userId), JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}

export interface RecentLessonAccess {
  courseId: string;
  lessonId: string;
  accessedAt: string;
}

export function recentLessonsKey(userId?: string): string {
  return `learnspace.recentLessons.${userId || "guest"}`;
}

export function readRecentLessons(userId?: string): RecentLessonAccess[] {
  if (!userId) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(recentLessonsKey(userId)) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(
        (item): item is RecentLessonAccess =>
          Boolean(item?.courseId && item?.lessonId && item?.accessedAt),
      )
      .slice(0, 6);
  } catch {
    return [];
  }
}

export function recordRecentLesson(
  userId: string | undefined,
  courseId: string,
  lessonId: string,
  existing: RecentLessonAccess[],
): RecentLessonAccess[] {
  if (!userId) return existing;
  const next: RecentLessonAccess[] = [
    { courseId, lessonId, accessedAt: new Date().toISOString() },
    ...existing.filter((item) => item.lessonId !== lessonId),
  ].slice(0, 6);
  try {
    localStorage.setItem(recentLessonsKey(userId), JSON.stringify(next));
  } catch {
    return next;
  }
  return next;
}

export function detectMaterialType(file?: File | null): string {
  if (!file) return "other";
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "pdf";
  if (["doc", "docx", "odt", "xls", "xlsx"].includes(extension || "")) return "document";
  if (["ppt", "pptx"].includes(extension || "")) return "presentation";
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(extension || "")) return "image";
  if (["txt", "md", "csv"].includes(extension || "")) return "text";
  return "other";
}

export function normalizeIndexedText(text: string): string {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, 500000);
}

export function courseCoverTone(id: string): string {
  const tones = ["emerald", "sapphire", "amber", "slate", "teal"];
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return tones[Math.abs(hash) % tones.length];
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Weak" | "Fair" | "Good" | "Strong";
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
  valid: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const checks = {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };
  const passed = [
    checks.minLength,
    checks.hasUpper,
    checks.hasLower,
    checks.hasNumber,
    checks.hasSymbol,
  ].filter(Boolean).length;

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  if (password.length > 0 && passed <= 2) score = 1;
  else if (passed === 3) score = 2;
  else if (passed === 4) score = 3;
  else if (passed >= 5) score = 4;

  const label = score <= 1 ? "Weak" : score === 2 ? "Fair" : score === 3 ? "Good" : "Strong";
  const valid = checks.minLength && checks.hasUpper && checks.hasLower && checks.hasNumber;

  return { score, label, checks, valid };
}

export function safeExternalUrl(raw: string): string | null {
  if (!raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}
