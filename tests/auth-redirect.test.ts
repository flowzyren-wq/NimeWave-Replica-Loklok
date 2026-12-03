import { describe, expect, it } from "vitest";
import { ANIRAKU_AUTH_REDIRECT_URL, readCallbackValue, signUpVerificationNotice, verificationResentNotice } from "../lib/auth-redirect";

describe("Aniraku Android email verification redirect", () => {
  it("uses the exact registered Android auth callback and gives actionable inbox plus Spam/Junk guidance", () => {
    expect(ANIRAKU_AUTH_REDIRECT_URL).toBe("nimewave://auth");
    expect(signUpVerificationNotice("member@configured endpoint")).toContain("member@configured endpoint");
    expect(signUpVerificationNotice("member@configured endpoint")).toContain("Spam or Junk");
    expect(signUpVerificationNotice("member@configured endpoint")).toContain("Confirm email address");
    expect(verificationResentNotice("member@configured endpoint")).toContain("another confirmation email");
    expect(verificationResentNotice("member@configured endpoint")).toContain("member@configured endpoint");
  });

  it("reads scalar and repeated Android callback query values safely", () => {
    expect(readCallbackValue("confirmed")).toBe("confirmed");
    expect(readCallbackValue(["confirmed", "ignored"])).toBe("confirmed");
    expect(readCallbackValue(undefined)).toBeUndefined();
  });
});
