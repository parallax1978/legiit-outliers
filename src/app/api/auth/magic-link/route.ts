import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/server";

const MagicLinkSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").max(254),
  next: z.string().max(300).optional(),
});

// Lightweight in-memory cooldown per email to prevent rapid accidental double-sends
const recentSends = new Map<string, number>();
const COOLDOWN_MS = 20_000;

function safeNextPath(raw: string | undefined): string {
  if (!raw) return "/search";
  if (raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/login")) {
    return raw;
  }
  return "/search";
}

function resolveAppOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  const reqOrigin = request.nextUrl.origin;
  if (reqOrigin && !reqOrigin.includes("localhost")) {
    return reqOrigin;
  }
  return configured || reqOrigin || "https://legiit-outliers.vercel.app";
}

function buildEmailHtml(signInUrl: string, isNewUser: boolean): string {
  const heading = isNewUser ? "Welcome to Legiit Outliers" : "Sign in to Legiit Outliers";
  const bodyCopy = isNewUser
    ? "Click the button below to confirm your email and open Legiit Outliers right away."
    : "Click the button below to sign in directly to your Legiit Outliers search page.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${heading}</title>
</head>
<body style="margin:0;padding:0;background-color:#F7F7FB;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0F172A;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;padding:32px 28px;">
          <tr>
            <td style="padding-bottom:24px;">
              <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#0F172A;">Legiit</span><span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#8A12DC;">Outliers</span>
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:10px;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#0F172A;">
              ${heading}
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:24px;font-size:14px;line-height:1.6;color:#64748B;">
              ${bodyCopy} This one-time link expires in 1 hour.
            </td>
          </tr>
          <tr>
            <td style="padding-bottom:24px;">
              <a href="${signInUrl}" style="display:inline-block;padding:12px 28px;border-radius:9999px;background-color:#8A12DC;color:#FFFFFF;font-size:14px;font-weight:600;text-decoration:none;">
                Sign In to Legiit Outliers
              </a>
            </td>
          </tr>
          <tr>
            <td style="border-top:1px solid #E5E7EB;padding-top:16px;font-size:12px;line-height:1.5;color:#94A3B8;">
              If the button doesn&rsquo;t work, copy and paste this link into your browser:<br />
              <a href="${signInUrl}" style="color:#8A12DC;word-break:break-all;">${signInUrl}</a>
            </td>
          </tr>
          <tr>
            <td style="padding-top:16px;font-size:12px;line-height:1.5;color:#94A3B8;">
              If you didn&rsquo;t request this sign-in link, you can safely ignore this email.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function POST(request: NextRequest) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    return NextResponse.json({ error: "Email delivery is not configured." }, { status: 500 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = MagicLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Please enter a valid email address." },
      { status: 400 },
    );
  }

  const email = parsed.data.email.toLowerCase();
  const nextPath = safeNextPath(parsed.data.next);

  const now = Date.now();
  const lastSent = recentSends.get(email);
  if (lastSent && now - lastSent < COOLDOWN_MS) {
    const waitSec = Math.ceil((COOLDOWN_MS - (now - lastSent)) / 1000);
    return NextResponse.json(
      { error: `We just sent a sign-in link to this email. Please wait ${waitSec}s before requesting another.` },
      { status: 429 },
    );
  }

  try {
    const admin = createAdminClient();
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });

    if (linkError || !linkData?.properties?.hashed_token) {
      console.error("Failed to generate magic link token:", linkError);
      return NextResponse.json(
        { error: linkError?.message || "Could not create a sign-in link." },
        { status: 500 },
      );
    }

    const hashedToken = linkData.properties.hashed_token;
    const verificationType = linkData.properties.verification_type || "magiclink";
    const isNewUser = verificationType === "signup";

    const origin = resolveAppOrigin(request);
    const signInUrl = new URL("/auth/callback", origin);
    signInUrl.searchParams.set("token_hash", hashedToken);
    signInUrl.searchParams.set("type", verificationType);
    if (nextPath !== "/search") {
      signInUrl.searchParams.set("next", nextPath);
    }

    const fromAddress =
      process.env.RESEND_FROM_EMAIL?.trim() || "Legiit Outliers <noreply@legiitkeywords.com>";
    const subject = isNewUser
      ? "Welcome to Legiit Outliers — Your Sign-In Link"
      : "Your Legiit Outliers sign-in link";

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [email],
        subject,
        html: buildEmailHtml(signInUrl.toString(), isNewUser),
        text: `${isNewUser ? "Welcome to Legiit Outliers!" : "Sign in to Legiit Outliers"}\n\nOpen this one-time link to go straight to your search page (expires in 1 hour):\n${signInUrl.toString()}\n\nIf you did not request this email, you can safely ignore it.`,
      }),
      cache: "no-store",
    });

    if (!resendRes.ok) {
      const errText = await resendRes.text().catch(() => "");
      console.error("Resend API error:", resendRes.status, errText);
      return NextResponse.json(
        { error: "Could not deliver sign-in email via Resend. Please try again." },
        { status: 502 },
      );
    }

    recentSends.set(email, now);
    // Keep map bounded
    if (recentSends.size > 500) {
      for (const [k, ts] of recentSends.entries()) {
        if (now - ts > COOLDOWN_MS) recentSends.delete(k);
      }
    }

    return NextResponse.json({ sent: true });
  } catch (err) {
    console.error("Magic link error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not send sign-in link." },
      { status: 500 },
    );
  }
}
