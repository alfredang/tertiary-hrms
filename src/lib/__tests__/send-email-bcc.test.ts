import { expect, it, vi } from "vitest";

const sendMail = vi.hoisted(() => vi.fn());
const gmailSend = vi.hoisted(() => vi.fn());
const creds = vi.hoisted(() => ({ rows: [] as { keyName: string; keyValue: string }[] }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  companySettings: { findUnique: async () => ({ name: "Co" }) },
  companyCredential: { findMany: async ({ where }: { where: { keyName: { in: string[] } } }) => creds.rows.filter((r) => where.keyName.in.includes(r.keyName)) },
} }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));
vi.mock("googleapis", () => ({ google: {
  auth: { OAuth2: class { setCredentials() {} async getAccessToken() {} } },
  gmail: () => ({ users: { messages: { send: gmailSend } } }),
} }));

import { sendEmail } from "@/lib/send-email";

// The payslip email is Bcc the directors (Alfred, 26 Dec 2026), on both ways of sending.
const mail = { to: "a@x.com", bcc: ["b@x.com", "c@x.com"], subject: "s", html: "<p>h</p>", attachments: [{ filename: "p.pdf", content: Buffer.from("x"), contentType: "application/pdf" }] };
const keys = (o: Record<string, string>) => Object.entries(o).map(([keyName, keyValue]) => ({ keyName, keyValue }));

it("SMTP gets the Bcc list, and no Cc", async () => {
  creds.rows = keys({ SMTP_HOST: "h", SMTP_USER: "u", SMTP_PASS: "p" });
  await sendEmail(mail);
  expect(sendMail.mock.calls[0][0]).toMatchObject({ to: "a@x.com", bcc: "b@x.com, c@x.com", cc: undefined });
});

it("so does Gmail when SMTP fails", async () => {
  creds.rows = keys({ SMTP_HOST: "h", SMTP_USER: "u", SMTP_PASS: "p", GMAIL_EMAIL_USER: "g", GMAIL_CLIENT_ID: "i", GMAIL_CLIENT_SECRET: "s", GMAIL_REFRESH_TOKEN: "t" });
  sendMail.mockRejectedValueOnce(new Error("down"));
  await sendEmail(mail);
  const raw = Buffer.from(gmailSend.mock.calls[0][0].requestBody.raw, "base64url").toString();
  expect(raw).toContain("\r\nBcc: b@x.com, c@x.com\r\n");
  expect(raw).not.toMatch(/\r\nCc:/);
});
