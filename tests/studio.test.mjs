import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import handler, { sendInquiryNotification } from "../api/studio.ts";
const password = "a-test-password-at-least-20-characters";
beforeEach(() => {
  process.env.DATABASE_URL = "postgresql://test:test@example.com/test";
  process.env.CURATOR_PASSWORD = password;
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_TO_EMAIL;
  delete process.env.AWS_ENDPOINT_URL_S3;
});
async function request(method, body, headers = {}) {
  const response = {
    code: 200,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  await handler(
    { method, body, headers: { host: "studio.example.com", ...headers } },
    response,
  );
  return response;
}
test("missing Neon configuration returns an explicit unavailable error", async () => {
  delete process.env.DATABASE_URL;
  assert.equal((await request("GET")).code, 503);
});
test("unsupported methods are rejected before database access", async () => {
  const result = await request("DELETE");
  assert.equal(result.code, 405);
  assert.equal(result.headers.Allow, "GET, POST");
});
test("cross-origin writes are rejected", async () => {
  assert.equal(
    (
      await request(
        "POST",
        { action: "save", data: {} },
        { origin: "https://other.example.com" },
      )
    ).code,
    403,
  );
});
test("curator changes require the password", async () => {
  for (const action of ["login", "save", "upload", "status"]) {
    assert.equal((await request("POST", { action, data: {} })).code, 401);
    assert.equal(
      (
        await request(
          "POST",
          { action, data: {} },
          {
            authorization: "Bearer incorrect-password",
          },
        )
      ).code,
      401,
    );
  }
});
test("short curator passwords fail closed", async () => {
  process.env.CURATOR_PASSWORD = "short";
  assert.equal(
    (
      await request(
        "POST",
        { action: "save", data: {} },
        { authorization: "Bearer short" },
      )
    ).code,
    401,
  );
});
test("invalid inquiry fields are rejected without accessing Neon", async () => {
  const data = {
    name: "Client",
    email: "invalid",
    service: "Weddings",
    budget: 5000,
    date: "2027-01-01",
    message: "",
  };
  assert.equal((await request("POST", { action: "inquire", data })).code, 400);
  data.email = "client@example.com";
  data.budget = -1;
  assert.equal((await request("POST", { action: "inquire", data })).code, 400);
});
test("inquiry notification emails the configured Resend account", async () => {
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.RESEND_TO_EMAIL = "owner@example.com";
  const originalFetch = globalThis.fetch;
  let email;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(options.headers.Authorization, "Bearer test-resend-key");
    email = JSON.parse(options.body);
    return new Response(null, { status: 200 });
  };
  try {
    assert.equal(
      await sendInquiryNotification({
        name: "Client",
        email: "client@example.com",
        service: "Portraits",
        budget: 5000,
        date: "2027-01-01",
        message: "A family session",
      }),
      true,
    );
    assert.deepEqual(email.to, ["owner@example.com"]);
    assert.equal(email.from, "Jhedver Tan Photography <onboarding@resend.dev>");
    assert.equal(email.reply_to, "client@example.com");
    assert.match(email.text, /A family session/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test("Resend delivery errors are reported without throwing", async () => {
  process.env.RESEND_API_KEY = "test-resend-key";
  process.env.RESEND_TO_EMAIL = "owner@example.com";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 403 });
  try {
    assert.equal(
      await sendInquiryNotification({
        name: "Client",
        email: "client@example.com",
        service: "Portraits",
        budget: 5000,
        date: "2027-01-01",
        message: "",
      }),
      false,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
test("invalid status transitions are rejected", async () => {
  const result = await request(
    "POST",
    { action: "status", data: { id: "anything", status: "paid" } },
    { authorization: `Bearer ${password}` },
  );
  assert.equal(result.code, 400);
});
test("active content cannot be uploaded as a portfolio asset", async () => {
  const result = await request(
    "POST",
    { action: "upload", data: { name: "page.html", type: "text/html" } },
    { authorization: `Bearer ${password}` },
  );
  assert.equal(result.code, 400);
});
test("uploads explain missing storage configuration", async () => {
  const result = await request(
    "POST",
    { action: "upload", data: { name: "image.jpg", type: "image/jpeg" } },
    { authorization: `Bearer ${password}` },
  );
  assert.equal(result.code, 503);
});
test("portfolio saves reject non-HTTPS asset URLs", async () => {
  const result = await request(
    "POST",
    {
      action: "save",
      data: {
        settings: {
          name: "Test",
          headline: "Hello",
          intro: "Intro",
          email: "hello@example.com",
        },
        photos: [
          {
            id: "1",
            title: "Photo",
            category: "Weddings",
            url: "javascript:alert(1)",
          },
        ],
      },
    },
    { authorization: `Bearer ${password}` },
  );
  assert.equal(result.code, 400);
});
