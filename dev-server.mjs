import { createServer } from "node:http";
import { createServer as createViteServer } from "vite";
import studio from "./api/studio.ts";

const server = createServer();
const port = Number(process.env.PORT || 5173);
const vite = await createViteServer({
  server: { middlewareMode: true, hmr: { server } },
  appType: "spa",
});

server.on("request", async (req, res) => {
  if (req.url?.split("?")[0] !== "/api/studio") {
    vite.middlewares(req, res);
    return;
  }

  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (body) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body));
    return res;
  };

  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (Buffer.byteLength(body) > 500000) {
        res.status(413).json({ error: "Request too large." });
        return;
      }
    }
    try {
      req.body = body ? JSON.parse(body) : {};
    } catch {
      res.status(400).json({ error: "Invalid JSON." });
      return;
    }
    await studio(req, res);
  } catch {
    if (!res.writableEnded) {
      res.status(500).json({ error: "The studio is temporarily unavailable." });
    }
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Photography app: http://127.0.0.1:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    await vite.close();
    server.close(() => process.exit(0));
  });
}
