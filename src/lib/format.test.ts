import { describe, expect, it } from "vitest";
import {
  evaluatePasswordStrength,
  initials,
  isValidEmail,
  safeExternalUrl,
} from "./format";

describe("Authentication & Input Validation Helpers", () => {
  it("validates email syntax correctly", () => {
    expect(isValidEmail("juan.delacruz@qcu.edu.ph")).toBe(true);
    expect(isValidEmail("student@eduvance.app")).toBe(true);
    expect(isValidEmail("invalid-email")).toBe(false);
    expect(isValidEmail("missing@domain")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });

  it("enforces strong student registration passwords", () => {
    const weak = evaluatePasswordStrength("123456");
    expect(weak.valid).toBe(false);
    expect(weak.label).toBe("Weak");

    const missingUpper = evaluatePasswordStrength("student1234");
    expect(missingUpper.valid).toBe(false);

    const missingNumber = evaluatePasswordStrength("StudentPass");
    expect(missingNumber.valid).toBe(false);

    const good = evaluatePasswordStrength("StudentPass1");
    expect(good.valid).toBe(true);
    expect(good.checks.minLength).toBe(true);
    expect(good.checks.hasUpper).toBe(true);
    expect(good.checks.hasLower).toBe(true);
    expect(good.checks.hasNumber).toBe(true);

    const strong = evaluatePasswordStrength("StudentPass1!");
    expect(strong.valid).toBe(true);
    expect(strong.label).toBe("Strong");
  });

  it("blocks unsafe javascript: and data: URLs while allowing HTTP/HTTPS", () => {
    expect(safeExternalUrl("https://qcu.edu.ph/syllabus.pdf")).toBe(
      "https://qcu.edu.ph/syllabus.pdf",
    );
    expect(safeExternalUrl("http://example.com/resource")).toBe(
      "http://example.com/resource",
    );
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(safeExternalUrl("not a url")).toBeNull();
  });

  it("computes user initials reliably", () => {
    expect(initials("Ana Maria Santos")).toBe("AM");
    expect(initials("EduVance")).toBe("E");
    expect(initials("")).toBe("U");
  });
});
