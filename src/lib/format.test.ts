import { describe, expect, it } from "vitest";
import { courseCoverClass, detectMaterialType, formatDate, initials, normalizeIndexedText, relativeDate } from "./format";

describe("formatting and material helpers", () => {
  it("formats safe initials and invalid dates", () => {
    expect(initials("Student One")).toBe("SO");
    expect(initials(null)).toBe("U");
    expect(formatDate("invalid")).toBe("No date");
  });

  it("normalizes indexed text and enforces the size cap", () => {
    expect(normalizeIndexedText("  hello\n world  ")).toBe("hello world");
    expect(normalizeIndexedText("x".repeat(500001))).toHaveLength(500000);
  });

  it("detects supported material types", () => {
    expect(detectMaterialType(new File(["x"], "lesson.PDF"))).toBe("pdf");
    expect(detectMaterialType(new File(["x"], "notes.docx"))).toBe("document");
    expect(detectMaterialType(new File(["x"], "archive.zip"))).toBe("other");
    expect(detectMaterialType(null)).toBe("other");
  });

  it("keeps cover classes deterministic and bounded", () => {
    expect(courseCoverClass("course-1")).toBe(courseCoverClass("course-1"));
    expect(["", "blue", "amber", "rose", "lilac"]).toContain(courseCoverClass("course-1"));
    expect(relativeDate(null)).toBe("");
  });
});
