const socket = io();
const $ = (id) => document.getElementById(id);
function addLog(entry) {
  const logs = $("logs");
  if (logs.querySelector(".muted")) logs.innerHTML = "";
  const row = document.createElement("div");
  row.className = `log ${entry.type || ""}`;
  const time = document.createElement("span");
  time.className = "time";
  time.textContent = new Date(entry.time).toLocaleTimeString();
  const msg = document.createElement("span");
  msg.textContent = entry.message;
  row.append(time, msg);
  logs.append(row);
  logs.scrollTop = logs.scrollHeight;
}
function update(s) {
  $("server").textContent = `${s.host}:${s.port}`;
  $("username").textContent = s.username;
  $("state").textContent = s.state;
  $("health").textContent = s.health ?? "—";
  $("food").textContent = s.food ?? "—";
  $("dimension").textContent = s.dimension ?? "—";
  $("error").textContent = s.lastError || "";
  $("pill").textContent = s.state.toUpperCase();
  $("pill").className = `pill ${s.state === "online" ? "online" : s.state === "error" ? "error" : ""}`;
  $("connect").disabled = ["connecting","online"].includes(s.state);
  $("disconnect").disabled = s.state === "disconnected";
}
async function post(url, body) {
  const response = await fetch(url, {
    method: "POST", headers: {"Content-Type":"application/json"},
    body: JSON.stringify(body || {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
$("connect").onclick = async () => {
  $("connect").disabled = true;
  try { await post("/api/connect"); } catch (e) { alert(e.message); }
};
$("disconnect").onclick = async () => {
  try { await post("/api/disconnect"); } catch (e) { alert(e.message); }
};
$("chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("chatInput");
  const message = input.value.trim();
  if (!message) return;
  try { await post("/api/chat", {message}); input.value = ""; }
  catch (err) { alert(err.message); }
});
socket.on("status", update);
socket.on("log", addLog);
socket.on("history", (items) => { $("logs").innerHTML = ""; items.forEach(addLog); });
fetch("/api/status").then(r => r.json()).then(update).catch(() => {});
