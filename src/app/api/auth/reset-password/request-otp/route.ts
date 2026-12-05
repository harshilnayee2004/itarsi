import { NextResponse } from "next/server";
import crypto from "crypto";
import {
  getUserByEmail,
  createPasswordResetOtp,
  checkPasswordResetRateLimit,
} from "@/lib/db";
import { sendPasswordResetEmail } from "@/lib/email";
import { hashOtp } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { email } = body;

    if (!email || typeof email !== "string" || !email.trim()) {
      return NextResponse.json(
        { error: "Please provide a valid administrator email address." },
        { status: 400 },
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const user = await getUserByEmail(cleanEmail);

    if (!user) {
      return NextResponse.json(
        { error: "No account found matching this email address." },
        { status: 404 },
      );
    }

    // STRICT: Only allow password reset for Administrator role
    if (user.role !== "admin") {
      return NextResponse.json(
        {
          error:
            "Password reset is restricted to administrator accounts only. Crew members must contact an administrator for assistance.",
        },
        { status: 403 },
      );
    }

    if (!user.status) {
      return NextResponse.json(
        {
          error:
            "This administrator account is currently deactivated. Please contact system support.",
        },
        { status: 403 },
      );
    }

    // 1. Rate Limiting Check (60-second cooldown & max 3 requests per 15 minutes)
    const rateCheck = await checkPasswordResetRateLimit(user.email);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error:
            rateCheck.reason ||
            "Too many requests. Please wait before requesting another verification code.",
          retryAfter: rateCheck.retryAfterSeconds,
        },
        {
          status: 429,
          headers: rateCheck.retryAfterSeconds
            ? { "Retry-After": String(rateCheck.retryAfterSeconds) }
            : undefined,
        },
      );
    }

    // 2. Generate secure 6-digit numeric OTP
    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = hashOtp(otp); // Cryptographic SHA-256 hash
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes TTL

    // 3. Persist ONLY the SHA-256 hash in database (Zero Plaintext OTPs)
    await createPasswordResetOtp(user.email, otpHash, expiresAt);

    // 4. Send email containing the OTP via Nodemailer
    const emailResult = await sendPasswordResetEmail(user.email, otp);

    if (!emailResult.success) {
      return NextResponse.json(
        {
          error:
            emailResult.error ||
            "Failed to deliver OTP email. Please verify SMTP settings.",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      message:
        "A 6-digit verification code has been dispatched to your email address.",
      devOnlyLogged: emailResult.devOnlyLogged,
    });
  } catch (error: any) {
    console.error("Error in request-otp handler:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
