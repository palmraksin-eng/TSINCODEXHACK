import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import express from "express";
import { WebSocketServer } from "ws";

config({
  path: fileURLToPath(new URL("../../.env", import.meta.url)),
  quiet: true,
});

const port = Number(process.env.VOICE_PORT || "8081");
const app = express();

app.get("/health", (_request, response) => {
  response.json({ ok: true });
});

app.post("/twilio/voice", (_request, response) => {
  response.type("text/xml").send('<?xml version="1.0" encoding="UTF-8"?><Response/>');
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

server.listen(port, () => {
  console.log(`Voice server listening on port ${port}`);
});
