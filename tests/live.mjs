import assert from "node:assert/strict";
import { neon } from "@neondatabase/serverless";

const base = process.env.TEST_BASE_URL || "http://127.0.0.1:5174";
if (!process.env.DATABASE_URL || !process.env.CURATOR_PASSWORD) {
  throw new Error("DATABASE_URL and CURATOR_PASSWORD are required.");
}
const sql = neon(process.env.DATABASE_URL);
const email = `verification-${crypto.randomUUID()}@example.com`;
async function post(action, data, authenticated = true) {
  const response = await fetch(`${base}/api/studio`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authenticated ? { Authorization: `Bearer ${process.env.CURATOR_PASSWORD}` } : {}),
    },
    body: JSON.stringify({ action, data }),
  });
  return { status: response.status, body: await response.json() };
}

try {
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Jhedver Tan Photography/);
  console.log("PASS frontend: HTTP 200");

  const portfolio = await fetch(`${base}/api/studio`);
  assert.equal(portfolio.status, 200);
  const publicData = await portfolio.json();
  assert.ok(publicData.settings && Array.isArray(publicData.photos));
  assert.equal(publicData.inquiries, undefined);
  console.log("PASS public portfolio: HTTP 200, reads Neon, no client inquiries exposed");

  for (const action of ["login", "save", "upload", "status"]) {
    assert.equal((await post(action, {}, false)).status, 401);
  }
  console.log("PASS curator protection: all private actions reject anonymous requests");

  const request = await post("inquire", {
    name: "Automated verification",
    email,
    service: "Portraits",
    budget: 5000,
    date: "2027-12-01",
    message: "Temporary end-to-end verification record.",
  }, false);
  assert.equal(request.status, 201, JSON.stringify(request.body));
  const login = await post("login", {});
  assert.equal(login.status, 200);
  const inquiry = login.body.inquiries.find(item => item.email === email);
  assert.ok(inquiry);
  assert.equal(inquiry.status, "pending");
  console.log("PASS inquiry: HTTP 201, persisted in Neon and returned only after curator login");

  for (const status of ["approved", "declined"]) {
    assert.equal((await post("status", { id: inquiry.id, status })).status, 200);
    const rows = await sql`SELECT status FROM inquiries WHERE id = ${inquiry.id}::uuid`;
    assert.equal(rows[0].status, status);
    console.log(`PASS ${status}: HTTP 200, database status verified`);
  }
} finally {
  await sql`DELETE FROM inquiries WHERE email = ${email} AND name = 'Automated verification'`;
  console.log("Temporary verification inquiry removed.");
}
