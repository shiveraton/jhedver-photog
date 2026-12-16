import type { VercelRequest, VercelResponse } from "@vercel/node";
import { neon } from "@neondatabase/serverless";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { timingSafeEqual } from "node:crypto";

function authorized(req: VercelRequest) {
  const expected = process.env.CURATOR_PASSWORD;
  if (!expected || expected.length < 20) return false;
  const actual = req.headers.authorization?.replace(/^Bearer /, "") || "";
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
type InquiryEmailData = {
  name: string;
  email: string;
  service: string;
  budget: number;
  date: string;
  message: string;
};
export async function sendInquiryNotification(
  inquiry: InquiryEmailData,
): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const recipient = process.env.RESEND_TO_EMAIL;
  if (!apiKey || !recipient) {
    console.error(
      "Inquiry email notification is not configured; set RESEND_API_KEY and RESEND_TO_EMAIL.",
    );
    return false;
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Jhedver Tan Photography <onboarding@resend.dev>",
        to: [recipient],
        reply_to: inquiry.email,
        subject: "New photography inquiry",
        text: [
          `Name: ${inquiry.name}`,
          `Email: ${inquiry.email}`,
          `Service: ${inquiry.service}`,
          `Budget: PHP ${inquiry.budget.toLocaleString("en-PH")}`,
          `Preferred date: ${inquiry.date}`,
          "",
          "Message:",
          inquiry.message || "(No message provided)",
        ].join("\n"),
      }),
    });
    if (!response.ok) {
      console.error(
        `Inquiry email notification failed with status ${response.status}.`,
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error(
      "Inquiry email notification request failed.",
      error instanceof Error ? error.message : "Unknown error",
    );
    return false;
  }
}
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (!process.env.DATABASE_URL)
    return res.status(503).json({ error: "Neon is not connected yet." });
  const sql = neon(process.env.DATABASE_URL);
  try {
    if (req.method === "GET") {
      const rows = await sql`SELECT data FROM studio WHERE id = 'portfolio'`;
      return res.json(rows[0]?.data || {});
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed." });
    }
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host)
      return res.status(403).json({ error: "Origin not allowed." });
    if (JSON.stringify(req.body).length > 500000)
      return res.status(413).json({ error: "Request too large." });
    const { action, data } = req.body || {};
    if (action === "inquire") {
      const { name, email, service, budget, date, message } = data || {};
      if (
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 100 ||
        typeof email !== "string" ||
        email.length > 200 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof service !== "string" ||
        service.length > 100 ||
        !Number.isFinite(budget) ||
        budget < 1000 ||
        budget > 10000000 ||
        typeof date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        typeof message !== "string" ||
        message.length > 3000
      )
        return res
          .status(400)
          .json({ error: "Please check your request details." });
      const ip = String(
        req.headers["x-vercel-forwarded-for"] ||
          req.headers["x-forwarded-for"] ||
          "unknown",
      ).split(",")[0];
      const result =
        await sql`INSERT INTO inquiries (name,email,service,budget,event_date,message,ip) SELECT ${name},${email},${service},${budget},${date},${message},${ip} WHERE (SELECT count(*) FROM inquiries WHERE (ip = ${ip} OR email = ${email}) AND created_at > now() - interval '1 hour') < 5 RETURNING id`;
      if (!result.length)
        return res
          .status(429)
          .json({ error: "Too many requests. Please try again in an hour." });
      const notificationSent = await sendInquiryNotification({
        name,
        email,
        service,
        budget,
        date,
        message,
      });
      return res.status(201).json({ ok: true, notificationSent });
    }
    if (!authorized(req))
      return res
        .status(401)
        .json({ error: "Enter your curator password to continue." });
    if (action === "login") {
      const rows =
        await sql`SELECT id, name, email, service, budget, to_char(event_date,'YYYY-MM-DD') AS date, message, status FROM inquiries ORDER BY created_at DESC LIMIT 200`;
      return res.json({
        inquiries: rows.map((row) => ({ ...row, budget: Number(row.budget) })),
      });
    }
    if (action === "save") {
      if (
        !data?.settings ||
        !Array.isArray(data.photos) ||
        data.photos.length > 500 ||
        data.photos.some(
          (p: Record<string, unknown>) =>
            typeof p.id !== "string" ||
            typeof p.title !== "string" ||
            typeof p.url !== "string" ||
            !p.url.startsWith("https://") ||
            typeof p.category !== "string",
        ) ||
        ["name", "headline", "intro", "email"].some(
          (key) =>
            typeof data.settings[key] !== "string" ||
            data.settings[key].length > 3000,
        )
      )
        return res.status(400).json({ error: "Invalid portfolio details." });
      await sql`INSERT INTO studio (id,data) VALUES ('portfolio',${JSON.stringify(data)}::jsonb) ON CONFLICT (id) DO UPDATE SET data = excluded.data`;
      return res.json({ ok: true });
    }
    if (action === "status") {
      if (
        !["approved", "declined", "pending"].includes(data?.status) ||
        typeof data?.id !== "string"
      )
        return res.status(400).json({ error: "Invalid request status." });
      const rows =
        await sql`UPDATE inquiries SET status = ${data.status} WHERE id::text = ${data.id} RETURNING id`;
      return rows.length
        ? res.json({ ok: true })
        : res.status(404).json({ error: "Request not found." });
    }
    if (action === "upload") {
      if (
        ![
          "image/jpeg",
          "image/png",
          "image/webp",
          "video/mp4",
          "video/webm",
        ].includes(data?.type) ||
        typeof data?.name !== "string"
      )
        return res.status(400).json({ error: "Unsupported file type." });
      const endpoint = process.env.AWS_ENDPOINT_URL_S3;
      const bucket = process.env.STORAGE_BUCKET || "photo-bucket";
      if (
        !endpoint ||
        !process.env.AWS_ACCESS_KEY_ID ||
        !process.env.AWS_SECRET_ACCESS_KEY
      )
        return res
          .status(503)
          .json({
            error:
              "Neon Object Storage is not configured. Add its endpoint and access credentials to Vercel, then redeploy.",
          });
      const extensions: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "video/mp4": "mp4",
        "video/webm": "webm",
      };
      const key = `portfolio/${crypto.randomUUID()}.${extensions[data.type]}`;
      const s3 = new S3Client({
        endpoint,
        credentials: {
          accessKeyId: process.env.AWS_ACCESS_KEY_ID,
          secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        },
        forcePathStyle: true,
        region: process.env.AWS_REGION || "ap-southeast-1",
      });
      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: data.type,
          CacheControl: "public, max-age=31536000, immutable",
        }),
        { expiresIn: 300 },
      );
      return res.json({
        uploadUrl,
        url: `${endpoint.replace(/\/$/, "")}/${bucket}/${key}`,
      });
    }
    return res.status(400).json({ error: "Unknown action." });
  } catch (error) {
    console.error(
      "Studio request failed",
      error instanceof Error ? error.name : "Unknown error",
    );
    return res.status(500).json({
      error: "The studio is temporarily unavailable. Please try again.",
    });
  }
}
