import crypto from "crypto";

/**
 * Computes a SHA-256 hash of the 6-digit OTP code to ensure
 * zero plaintext OTPs are ever persisted in the database.
 */
export function hashOtp(otp: string): string {
  return crypto.createHash("sha256").update(otp.trim()).digest("hex");
}

/**
 * Computes a SHA-256 hash of the ephemeral single-use password reset token.
 */
export function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token.trim()).digest("hex");
}

/**
 * Generates a high-entropy cryptographically random 64-character hex token (32 bytes).
 */
export function generateResetToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Compares two secret strings in constant time using zero-padded fixed buffers.
 */
export function verifyConstantTimeSecret(
  provided: string,
  expected: string,
): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  const maxLen = Math.max(a.length, b.length, 1);
  const bufA = Buffer.alloc(maxLen);
  const bufB = Buffer.alloc(maxLen);
  a.copy(bufA);
  b.copy(bufB);
  const equal = crypto.timingSafeEqual(bufA, bufB);
  return equal && a.length === b.length && a.length > 0;
}

export interface PasswordPolicyResult {
  valid: boolean;
  errors: string[];
  checks: {
    minLength: boolean;
    hasUppercase: boolean;
    hasLowercase: boolean;
    hasNumber: boolean;
    hasSpecialChar: boolean;
  };
}

/**
 * Validates a password against strong complexity rules:
 * - At least 8 characters
 * - At least 1 uppercase letter (A-Z)
 * - At least 1 lowercase letter (a-z)
 * - At least 1 number (0-9)
 * - At least 1 special character
 */
export function validatePasswordPolicy(password: string): PasswordPolicyResult {
  const minLength = (password || "").length >= 8;
  const hasUppercase = /[A-Z]/.test(password || "");
  const hasLowercase = /[a-z]/.test(password || "");
  const hasNumber = /[0-9]/.test(password || "");
  const hasSpecialChar = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(
    password || "",
  );

  const errors: string[] = [];
  if (!minLength) errors.push("Password must be at least 8 characters long.");
  if (!hasUppercase) errors.push("Password must contain at least one uppercase letter (A-Z).");
  if (!hasLowercase) errors.push("Password must contain at least one lowercase letter (a-z).");
  if (!hasNumber) errors.push("Password must contain at least one numeric digit (0-9).");
  if (!hasSpecialChar) errors.push("Password must contain at least one special character (e.g. !@#$%^&*).");

  return {
    valid: errors.length === 0,
    errors,
    checks: {
      minLength,
      hasUppercase,
      hasLowercase,
      hasNumber,
      hasSpecialChar,
    },
  };
}
