"use strict";

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const mineflayer = require("mineflayer");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = Number(process.env.PORT || 10000);
const MC_HOST = process.env.MC_HOST || "team-10.playmc.world";
const MC_PORT = Number(process.env.MC_PORT || 25565);
const BOT_USERNAME = String(process.env.BOT_USERNAME || "PGNR_Bot").slice(0, 16);

app.use(express.json({ limit: "10kb" }));
app.use(express.static("public"));

let bot = null;
let state = "disconnected";
let lastError = "";
let logs = [];
let lastChatAt = 0;
let lastConnectAt = 0;

function addLog(type, message) {
  const entry = { time: new Date().toISOString(), type, message: String(message).slice(0, 500) };
  logs.push(entry);
  if (logs.length > 100) logs.shift();
  io.emit("log", entry);
}
function setState(next) {
  state = next;
  io.emit("status", status());
}
function status() {
  return {
    state,
    username: bot?.username || BOT_USERNAME,
    host: MC_HOST,
    port: MC_PORT,
    health: bot?.health ?? null,
    food: bot?.food ?? null,
    dimension: bot?.game?.dimension || null,
    lastError
  };
}

app.get("/api/status", (_req, res) => res.json(status()));
app.get("/api/logs", (_req, res) => res.json(logs));

app.post("/api/connect", (_req, res) => {
  if (bot && ["connecting", "online"].includes(state)) {
    return res.status(409).json({ error: "Bot is already connecting or online." });
  }
  if (Date.now() - lastConnectAt < 15000) {
    return res.status(429).json({ error: "Please wait 15 seconds before trying again." });
  }
  lastConnectAt = Date.now();
  lastError = "";
  addLog("system", `Connecting to ${MC_HOST}:${MC_PORT} as ${BOT_USERNAME}...`);
  setState("connecting");

  try {
    bot = mineflayer.createBot({
      host: MC_HOST,
      port: MC_PORT,
      username: BOT_USERNAME,
      version: "26.2",
      auth: process.env.MC_AUTH || "offline",
      hideErrors: false
    });
    bot.once("login", () => {
      addLog("success", `Logged in as ${bot.username}.`);
      setState("online");
    });
    bot.on("spawn", () => addLog("success", "Bot spawned in the world."));
    bot.on("message", (jsonMsg) => addLog("chat", jsonMsg.toString()));
    bot.on("kicked", (reason) => addLog("warning", `Kicked: ${String(reason)}`));
    bot.on("error", (err) => {
      lastError = err.message || String(err);
      addLog("error", lastError);
      setState("error");
    });
    bot.on("end", (reason) => {
      addLog("warning", `Connection ended: ${reason || "connection closed"}`);
      bot = null;
      setState("disconnected");
    });
  } catch (err) {
    lastError = err.message || String(err);
    addLog("error", lastError);
    bot = null;
    setState("error");
  }
  res.json({ ok: true, message: "Connection attempt started." });
});

app.post("/api/disconnect", (_req, res) => {
  if (bot) {
    const current = bot;
    bot = null;
    try { current.quit("Disconnected from public web panel"); } catch {}
  }
  addLog("system", "Disconnect requested from public panel.");
  setState("disconnected");
  res.json({ ok: true });
});

app.post("/api/chat", (req, res) => {
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!bot || state !== "online") return res.status(409).json({ error: "Bot is not online." });
  if (!message || message.length > 160) return res.status(400).json({ error: "Message must be 1–160 characters." });
  if (message.startsWith("/")) return res.status(400).json({ error: "Slash commands are disabled." });
  if (Date.now() - lastChatAt < 3000) return res.status(429).json({ error: "Please wait 3 seconds between messages." });
  lastChatAt = Date.now();
  bot.chat(message);
  addLog("sent", `${bot.username}: ${message}`);
  res.json({ ok: true });
});

io.on("connection", (socket) => {
  socket.emit("status", status());
  socket.emit("history", logs);
});

app.get("/health", (_req, res) => res.json({ ok: true }));

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Public panel listening on ${PORT}`);
});
