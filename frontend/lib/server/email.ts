const RESEND_ENDPOINT = "https://api.resend.com/emails";

export interface EmailSendResult {
  sent: boolean;
  reason?: string;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getResendConfig(): { apiKey: string; fromEmail: string } | null {
  const apiKey = process.env.RESEND_API_KEY?.trim() || "";
  if (!apiKey) return null;
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() || "VeltrixHire <onboarding@resend.dev>";
  return { apiKey, fromEmail };
}

async function sendResendEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<EmailSendResult> {
  const cfg = getResendConfig();
  if (!cfg) {
    return { sent: false, reason: "resend_not_configured" };
  }

  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: cfg.fromEmail,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });
    if (!res.ok) {
      console.warn("Resend delivery failed", res.status);
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch {
    console.warn("Resend delivery unavailable");
    return { sent: false, reason: "network_error" };
  }
}

export async function sendAssessmentInviteEmail(params: {
  candidateEmail: string;
  candidateName: string;
  companyName: string;
  jobTitle: string;
  matchScore: number;
  assessmentUrl: string;
  minutes?: number;
}): Promise<EmailSendResult> {
  const publicBase =
    process.env.APP_PUBLIC_URL?.trim().replace(/\/+$/, "") || "";
  const fullUrl = publicBase
    ? `${publicBase}${params.assessmentUrl}`
    : params.assessmentUrl;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0a2540; max-width: 560px;">
      <p style="font-size: 12px; font-weight: 600; color: #1e40af; text-transform: uppercase; letter-spacing: 0.04em;">${escapeHtml(
        params.companyName
      )} · VeltrixHire</p>
      <h2 style="margin: 8px 0 12px;">Technical Verification Unlocked</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #425466;">
        Hi ${escapeHtml(params.candidateName)}, your resume scored
        <strong>${params.matchScore.toFixed(1)}/100</strong> for
        <strong>${escapeHtml(params.jobTitle)}</strong>.
      </p>
      <p style="font-size: 14px; line-height: 1.6; color: #425466;">
        Complete your ${params.minutes ?? 12}-minute tailored engineering verification room to enter the hiring shortlist:
      </p>
      <p style="margin: 20px 0;">
        <a href="${escapeHtml(
          fullUrl
        )}" style="display: inline-block; background: #1e40af; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-size: 14px; font-weight: 600;">
          Enter Verification Room
        </a>
      </p>
    </div>
  `;

  return sendResendEmail({
    to: params.candidateEmail,
    subject: `Action Required: ${params.minutes ?? 12}-Min Technical Verification for ${params.jobTitle}`,
    html,
  });
}

export async function sendShortlistAlertEmail(params: {
  employerEmail: string;
  companyName: string;
  jobTitle: string;
  candidateName: string;
  finalScore: number;
  technicalScore: number;
}): Promise<EmailSendResult> {
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0a2540; max-width: 560px;">
      <p style="font-size: 12px; font-weight: 600; color: #1e40af;">VeltrixHire Shortlist Alert · ${escapeHtml(
        params.companyName
      )}</p>
      <h2 style="margin: 8px 0 12px;">Top Candidate Verified (${params.finalScore.toFixed(
        1
      )}/100)</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #425466;">
        <strong>${escapeHtml(
          params.candidateName
        )}</strong> completed technical verification for <strong>${escapeHtml(
    params.jobTitle
  )}</strong> with a technical score of <strong>${params.technicalScore.toFixed(
    1
  )}/100</strong> and composite score of <strong>${params.finalScore.toFixed(
    1
  )}/100</strong>.
      </p>
      <p style="font-size: 13px; color: #697386;">
        Open your VeltrixHire employer leaderboard to inspect the full Q&amp;A transcript and book an interview.
      </p>
    </div>
  `;

  return sendResendEmail({
    to: params.employerEmail,
    subject: `Top Candidate Verified (${params.finalScore.toFixed(1)}/100): ${
      params.candidateName
    } — ${params.jobTitle}`,
    html,
  });
}
