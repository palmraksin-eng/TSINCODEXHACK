import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import express from "express";
import { WebSocketServer } from "ws";
import { finishCall, FinishCallBodySchema } from "./call/finish.js";
import { createBrowserSession } from "./call/session.js";
import { loadEnv } from "./env.js";

loadEnv();

const port = Number(process.env.VOICE_PORT || "8081");
const app = express();

app.get("/health", (_request, response) => {
  response.json({ ok: true });
});

app.post("/twilio/voice", (_request, response) => {
  response.type("text/xml").send('<?xml version="1.0" encoding="UTF-8"?><Response/>');
});

const browserScript = buildSync({
  entryPoints: [fileURLToPath(new URL("./call/browser.ts", import.meta.url))],
  bundle: true,
  write: false,
}).outputFiles[0].text;

app.get("/call", (_request, response) => {
  response.sendFile(fileURLToPath(new URL("../public/call.html", import.meta.url)));
});

app.get("/call/client.js", (_request, response) => {
  response.type("js").send(browserScript);
});

app.post("/browser/session", async (request, response) => {
  if (!request.is("application/json")) {
    response.status(415).json({ error: "Send an application/json request." });
    return;
  }

  response.set("Cache-Control", "no-store");
  try {
    response.json(await createBrowserSession(request.query.fresh === "1", request.query.pace === "fast"));
  } catch {
    response.status(502).json({ error: "Could not start a Realtime session. Check the server's OpenAI configuration." });
  }
});

app.post("/calls/:id/finish", express.json({ limit: "128kb" }), async (request, response) => {
  const callId = request.params.id;
  const input = FinishCallBodySchema.safeParse(request.body);
  if (!input.success || !/^[a-zA-Z0-9_-]{1,128}$/.test(callId)) {
    response.status(400).json({ error: "Invalid call details." });
    return;
  }

  try {
    const { endReason, ...call } = input.data;
    if (endReason) console.info("Call ended", { callId, reason: endReason });
    const record = await finishCall({ callId, ...call });
    response.set("Cache-Control", "no-store").json({ extraction: record.extraction });
  } catch {
    response.status(502).json({ error: "Could not finish the check-in. Check the voice server and retry." });
  }
});

const server = createServer(app);
const mediaStream = new WebSocketServer({ server, path: "/media-stream" });

mediaStream.on("connection", (socket) => {
  socket.on("message", (data, isBinary) => {
    if (isBinary) return;

    let message: unknown;
    try {
      message = JSON.parse(data.toString());
    } catch {
      return;
    }

    if (
      message &&
      typeof message === "object" &&
      "event" in message &&
      typeof message.event === "string"
    ) {
      console.log("Media stream event:", message.event);
    }
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Voice server listening on port ${port}`);
});
