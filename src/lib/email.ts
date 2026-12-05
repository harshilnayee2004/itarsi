import nodemailer from "nodemailer";

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
  fromAddress: string;
}

function getSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const secure =
    process.env.SMTP_SECURE === "true" ||
    process.env.SMTP_SECURE === "1" ||
    port === 465;

  // Resolve display name and address cleanly
  let fromName = process.env.SMTP_FROM_NAME?.trim() || "Itarsi VR";
  let fromAddress = user;

  const rawFrom = process.env.SMTP_FROM?.trim();
  if (rawFrom) {
    // Strip accidental backslashes e.g. "\"Name\" <email>"
    const cleaned = rawFrom.replace(/\\"/g, '"').replace(/^"/, "").replace(/"$/, "").trim();
    const match = cleaned.match(/^(?:"?([^"<]+)"?\s*)?<([^>]+)>$/);
    if (match) {
      if (!process.env.SMTP_FROM_NAME && match[1]) {
        fromName = match[1].trim();
      }
      fromAddress = match[2].trim();
    } else if (!cleaned.includes("@")) {
      fromName = cleaned;
    } else {
      fromAddress = cleaned;
    }
  }

  return {
    host,
    port,
    secure,
    user,
    pass,
    fromName,
    fromAddress,
  };
}

export async function sendPasswordResetEmail(
  toEmail: string,
  otpCode: string,
): Promise<{ success: boolean; error?: string; devOnlyLogged?: boolean }> {
  const config = getSmtpConfig();

  // If SMTP is not configured, fallback to console log in development
  if (!config) {
    console.log("\n=======================================================");
    console.log("🔐 [DEV/FALLBACK] ADMIN PASSWORD RESET OTP REQUESTED");
    console.log(`📧 Target Admin Email: ${toEmail}`);
    console.log(`🔢 One-Time Password (OTP): [ ${otpCode} ]`);
    console.log("⏳ Validity: 10 minutes");
    console.log("⚠️  To send real emails, configure SMTP_HOST, SMTP_USER, SMTP_PASS in .env");
    console.log("=======================================================\n");
    return { success: true, devOnlyLogged: true };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.pass,
      },
    });

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8faf9; margin: 0; padding: 20px; color: #0f172a; }
            .container { max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #e2ece5; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.05); }
            .header { background: #2e7d5b; padding: 24px 30px; text-align: center; }
            .header h1 { color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.5px; }
            .header p { color: #d1fae5; margin: 4px 0 0 0; font-size: 12px; font-family: monospace; }
            .content { padding: 32px 30px; }
            .intro { font-size: 14px; line-height: 1.6; color: #334155; margin-bottom: 24px; }
            .otp-box { background: #f0fdf4; border: 2px dashed #86efac; border-radius: 12px; padding: 20px; text-align: center; margin: 24px 0; }
            .otp-code { font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 8px; color: #166534; margin: 0; }
            .expiry { font-size: 12px; color: #64748b; margin-top: 8px; font-weight: 500; }
            .warning { background: #fff1f2; border: 1px solid #fecdd3; border-radius: 8px; padding: 12px 16px; font-size: 12px; color: #9f1239; margin-top: 24px; }
            .footer { border-top: 1px solid #f1f5f9; padding: 18px 30px; background: #f8faf9; text-align: center; font-size: 11px; color: #94a3b8; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Itarsi VR</h1>
              <p>ADMINISTRATOR AUTHENTICATION</p>
            </div>
            <div class="content">
              <p class="intro">
                Hello Administrator,<br><br>
                We received a request to reset the password for your administrator account (<strong>${toEmail}</strong>).
                Use the One-Time Password (OTP) below to complete your password reset:
              </p>
              
              <div class="otp-box">
                <div class="otp-code">${otpCode}</div>
                <div class="expiry">Expires in 10 minutes</div>
              </div>
              
              <div class="warning">
                <strong>Security Notice:</strong> This verification code is strictly intended for administrator access. If you did not initiate this password reset request, please secure your credentials immediately.
              </div>
            </div>
            <div class="footer">
              &copy; ${new Date().getFullYear()} Maharshi Industries Pvt. Ltd. (MIPL) &bull; Railway Systems Division
            </div>
          </div>
        </body>
      </html>
    `;

    const textContent = `Itarsi VR - Administrator Password Reset\n\n` +
      `Your One-Time Password (OTP) for resetting your administrator password is: ${otpCode}\n\n` +
      `This code will expire in 10 minutes.\n\n` +
      `If you did not request this, please ignore this email.`;

    await transporter.sendMail({
      from: {
        name: config.fromName,
        address: config.fromAddress,
      },
      to: toEmail,
      subject: `[${otpCode}] Itarsi VR - Admin Password Reset OTP`,
      text: textContent,
      html: htmlContent,
    });

    return { success: true };
  } catch (error: any) {
    console.error("Failed to send email via Nodemailer:", error);
    return {
      success: false,
      error: error.message || "Failed to dispatch password reset email.",
    };
  }
}
