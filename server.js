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
let autoReconnect = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let intentionalDisconnect = false;
const MAX_RECONNECT_ATTEMPTS = 12;
const BASE_RECONNECT_DELAY_MS = 5000;
const MAX_RECONNECT_DELAY_MS = 60000;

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

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(reason) {
  if (!autoReconnect || intentionalDisconnect) return;
  if (reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
    autoReconnect = false;
    addLog("error", "Automatic reconnect stopped after 12 attempts. Press Connect to try again.");
    setState("disconnected");
    return;
  }

  clearReconnectTimer();
  reconnectAttempts += 1;
  const delay = Math.min(
    BASE_RECONNECT_DELAY_MS * Math.pow(2, reconnectAttempts - 1),
    MAX_RECONNECT_DELAY_MS
  );
  addLog("warning", `${reason} Reconnecting in ${Math.round(delay / 1000)}s (attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}).`);
  setState("reconnecting");
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (autoReconnect && !intentionalDisconnect) createBotConnection();
  }, delay);
}

function createBotConnection() {
  if (!autoReconnect || intentionalDisconnect) return;
  if (bot) {
    try { bot.removeAllListeners(); bot.quit("Replacing connection"); } catch {}
    bot = null;
  }

  lastError = "";
  addLog("system", `Connecting to ${MC_HOST}:${MC_PORT} as ${BOT_USERNAME}...`);
  setState("connecting");

  try {
    const currentBot = mineflayer.createBot({
      host: MC_HOST,
      port: MC_PORT,
      username: BOT_USERNAME,
      version: "26.2",
      auth: process.env.MC_AUTH || "offline",
      hideErrors: false
    });
    bot = currentBot;

    currentBot.once("login", () => {
      if (bot !== currentBot) return;
      reconnectAttempts = 0;
      addLog("success", `Logged in as ${currentBot.username}.`);
      setState("online");
    });
    currentBot.on("spawn", () => {
      if (bot === currentBot) addLog("success", "Bot spawned in the world.");
    });
    currentBot.on("message", (jsonMsg) => {
      if (bot === currentBot) addLog("chat", jsonMsg.toString());
    });
    currentBot.on("kicked", (reason) => {
      if (bot === currentBot) addLog("warning", `Kicked: ${String(reason)}`);
    });
    currentBot.on("error", (err) => {
      if (bot !== currentBot) return;
      lastError = err.message || String(err);
      addLog("error", lastError);
      setState("error");
      // Mineflayer normally emits "end" after a connection error.
      // The end handler schedules the retry to avoid duplicate attempts.
    });
    currentBot.on("end", (reason) => {
      if (bot !== currentBot) return;
      bot = null;
      if (intentionalDisconnect || !autoReconnect) {
        addLog("system", "Bot disconnected.");
        setState("disconnected");
      } else {
        scheduleReconnect(`Connection ended: ${reason || "connection closed"}.`);
      }
    });
  } catch (err) {
    lastError = err.message || String(err);
    addLog("error", lastError);
    bot = null;
    scheduleReconnect("Could not create the bot connection.");
  }
}

app.post("/api/connect", (_req, res) => {
  if (bot && ["connecting", "online"].includes(state)) {
    return res.status(409).json({ error: "Bot is already connecting or online." });
  }
  if (Date.now() - lastConnectAt < 15000) {
    return res.status(429).json({ error: "Please wait 15 seconds before trying again." });
  }
  lastConnectAt = Date.now();
  intentionalDisconnect = false;
  autoReconnect = true;
  reconnectAttempts = 0;
  clearReconnectTimer();
  createBotConnection();
  res.json({ ok: true, message: "Connection and automatic reconnect enabled." });
});

app.post("/api/disconnect", (_req, res) => {
  intentionalDisconnect = true;
  autoReconnect = false;
  reconnectAttempts = 0;
  clearReconnectTimer();
  const current = bot;
  bot = null;
  if (current) {
    try { current.quit("Disconnected from public web panel"); } catch {}
  }
  addLog("system", "Manual disconnect: automatic reconnect disabled.");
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
