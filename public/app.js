/*
 * app.js — Frontend vanilla (sin frameworks ni dependencias).
 *
 * Consume la API REST y el WebSocket NATIVO del navegador, servidos ambos
 * desde el mismo origen (mismo host/puerto), por lo que no hace falta CORS.
 *
 * Responsabilidades:
 *   - Cargar ligas y partidos (GET /api/leagues, /api/matches) y pintarlos.
 *   - Al seleccionar un partido, pedir /api/predictions/:id y mostrar las
 *     probabilidades como barras + recomendación + desglose de factores.
 *   - Abrir un WebSocket nativo: chat compartido (unirse con apodo, sin
 *     registro) y ticker de movimientos en vivo (live:update).
 *   - Reconexión simple si la conexión se cae.
 *
 * Defensa en profundidad: aunque el servidor ya escapa nick/texto, el DOM se
 * construye SIEMPRE con textContent (nunca innerHTML con datos dinámicos).
 */

"use strict";

/* ----------------------------------------------------------------------- *
 * Estado global simple.
 * ----------------------------------------------------------------------- */

/** Mapa teamId -> nombre, para mostrar nombres en lugar de ids. */
const teamNames = new Map();
let selectedMatchId = null;
let joinedNick = null;
let socket = null;
let reconnectDelay = 1000; // backoff simple, se resetea al conectar.

/* ----------------------------------------------------------------------- *
 * Utilidades.
 * ----------------------------------------------------------------------- */

const $ = (id) => document.getElementById(id);

function teamName(id) {
  return teamNames.get(id) || id;
}

function pct(n) {
  return `${Math.round((Number(n) || 0) * 100)}%`;
}

function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString("es", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

const STATUS_LABEL = {
  upcoming: "Próximo",
  live: "En vivo",
  finished: "Finalizado",
};

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} en ${url}`);
  }
  return res.json();
}

/* ----------------------------------------------------------------------- *
 * Carga y render de ligas / partidos.
 * ----------------------------------------------------------------------- */

async function loadInitialData() {
  try {
    const [leagues, teams] = await Promise.all([
      fetchJson("/api/leagues"),
      fetchJson("/api/teams"),
    ]);

    for (const t of teams) teamNames.set(t.id, t.name);

    const leagueSelect = $("league-filter");
    for (const lg of leagues) {
      const opt = document.createElement("option");
      opt.value = lg.id;
      opt.textContent = `${lg.name} (${lg.country})`;
      leagueSelect.appendChild(opt);
    }

    await loadMatches();
  } catch (err) {
    const list = $("match-list");
    list.innerHTML = "";
    const li = document.createElement("li");
    li.className = "placeholder";
    li.textContent = "No se pudieron cargar los datos. Reintenta más tarde.";
    list.appendChild(li);
  }
}

async function loadMatches() {
  const leagueId = $("league-filter").value;
  const status = $("status-filter").value;
  const params = new URLSearchParams();
  if (leagueId) params.set("leagueId", leagueId);
  if (status) params.set("status", status);

  const url = "/api/matches" + (params.toString() ? `?${params}` : "");
  const matches = await fetchJson(url);
  renderMatches(matches);
}

function renderMatches(matches) {
  const list = $("match-list");
  list.innerHTML = "";

  if (!matches.length) {
    const li = document.createElement("li");
    li.className = "placeholder";
    li.textContent = "No hay partidos para este filtro.";
    list.appendChild(li);
    return;
  }

  for (const m of matches) {
    const li = document.createElement("li");
    li.className = "match-card";
    li.dataset.matchId = m.id;
    if (m.id === selectedMatchId) li.classList.add("selected");

    const league = document.createElement("div");
    league.className = "match-league";
    league.textContent = m.leagueId;

    const teams = document.createElement("div");
    teams.className = "match-teams";
    const home = document.createElement("span");
    home.textContent = teamName(m.homeTeamId);
    const score = document.createElement("span");
    score.className = "match-score";
    const hasScore = m.score && m.score.home != null && m.score.away != null;
    score.textContent = hasScore ? `${m.score.home} - ${m.score.away}` : "vs";
    const away = document.createElement("span");
    away.textContent = teamName(m.awayTeamId);
    teams.append(home, score, away);

    const meta = document.createElement("div");
    meta.className = "match-meta";
    const badge = document.createElement("span");
    badge.className = `badge badge-${m.status}`;
    badge.textContent =
      m.status === "live" && typeof m.minute === "number"
        ? `En vivo · ${m.minute}'`
        : STATUS_LABEL[m.status] || m.status;
    const when = document.createElement("span");
    when.textContent = m.kickoff
      ? new Date(m.kickoff).toLocaleString("es", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";
    meta.append(badge, when);

    li.append(league, teams, meta);
    li.addEventListener("click", () => selectMatch(m.id));
    list.appendChild(li);
  }
}

/* ----------------------------------------------------------------------- *
 * Pronóstico de un partido.
 * ----------------------------------------------------------------------- */

async function selectMatch(matchId) {
  selectedMatchId = matchId;
  // Marcar la tarjeta seleccionada.
  for (const card of document.querySelectorAll(".match-card")) {
    card.classList.toggle("selected", card.dataset.matchId === matchId);
  }

  const container = $("prediction-content");
  container.innerHTML = "";
  const loading = document.createElement("p");
  loading.className = "placeholder";
  loading.textContent = "Calculando pronóstico informativo…";
  container.appendChild(loading);

  try {
    const data = await fetchJson(`/api/predictions/${encodeURIComponent(matchId)}`);
    renderPrediction(data);
  } catch (err) {
    container.innerHTML = "";
    const p = document.createElement("p");
    p.className = "placeholder";
    p.textContent = "No se pudo obtener el pronóstico de este partido.";
    container.appendChild(p);
  }
}

function probRow(labelText, cssClass, value) {
  const row = document.createElement("div");
  row.className = "prob-row";

  const label = document.createElement("div");
  label.className = "prob-label";
  const name = document.createElement("span");
  name.textContent = labelText;
  const p = document.createElement("span");
  p.className = "pct";
  p.textContent = pct(value);
  label.append(name, p);

  const bar = document.createElement("div");
  bar.className = "prob-bar";
  const fill = document.createElement("div");
  fill.className = `prob-fill ${cssClass}`;
  fill.style.width = pct(value);
  bar.appendChild(fill);

  row.append(label, bar);
  return row;
}

function factorRow(key, value) {
  const k = document.createElement("div");
  k.className = "fk";
  k.textContent = key;
  const v = document.createElement("div");
  v.className = "fv";
  v.textContent = value;
  return [k, v];
}

function renderPrediction(data) {
  const match = data.match || {};
  const home = teamName(match.homeTeamId);
  const away = teamName(match.awayTeamId);
  const rec = data.recommendation || { team: "none", confidence: "baja" };
  const factors = data.factors || {};

  const container = $("prediction-content");
  container.innerHTML = "";

  const title = document.createElement("p");
  title.className = "pred-title";
  title.textContent = `${home} vs ${away}`;
  const sub = document.createElement("p");
  sub.className = "pred-sub";
  sub.textContent = "Probabilidades estimadas (modelo informativo)";
  container.append(title, sub);

  container.appendChild(probRow(`Gana ${home} (local)`, "home", data.probHome));
  container.appendChild(probRow("Empate", "draw", data.probDraw));
  container.appendChild(probRow(`Gana ${away} (visitante)`, "away", data.probAway));

  // Recomendación.
  const recBox = document.createElement("div");
  recBox.className = "recommendation";
  const recHead = document.createElement("div");
  recHead.className = "rec-head";
  recHead.textContent = "Recomendación informativa";
  const recMain = document.createElement("div");
  recMain.className = "rec-main";
  let recText;
  if (rec.team === "home") recText = `Ligera ventaja para ${home}`;
  else if (rec.team === "away") recText = `Ligera ventaja para ${away}`;
  else recText = "Partido muy parejo: sin lado recomendado";
  recMain.textContent = recText;
  const recConf = document.createElement("div");
  const confClass =
    rec.confidence === "alta"
      ? "conf-alta"
      : rec.confidence === "media"
        ? "conf-media"
        : "conf-baja";
  const confLabel = document.createElement("span");
  confLabel.textContent = "Confianza: ";
  const confValue = document.createElement("span");
  confValue.className = `conf ${confClass}`;
  confValue.textContent = rec.confidence;
  recConf.append(confLabel, confValue);
  recBox.append(recHead, recMain, recConf);
  container.appendChild(recBox);

  // Desglose de factores.
  const fWrap = document.createElement("div");
  fWrap.className = "factors";
  const fh = document.createElement("h3");
  fh.textContent = "Desglose de factores";
  fWrap.appendChild(fh);

  const grid = document.createElement("div");
  grid.className = "factor-grid";
  grid.append(...factorRow("Forma reciente (local)", pct(factors.homeFormScore)));
  grid.append(...factorRow("Forma reciente (visitante)", pct(factors.awayFormScore)));
  grid.append(...factorRow("Historial directo (local)", pct(factors.h2hHomeScore)));
  grid.append(...factorRow("Historial directo (visitante)", pct(factors.h2hAwayScore)));
  grid.append(
    ...factorRow("Ventaja de localía", String(factors.homeAdvantage ?? "—")),
  );
  fWrap.appendChild(grid);
  container.appendChild(fWrap);

  const note = document.createElement("p");
  note.className = "pred-note";
  note.textContent =
    factors.note ||
    "Modelo sencillo e informativo. Los pronósticos no garantizan resultados.";
  container.appendChild(note);
}

/* ----------------------------------------------------------------------- *
 * WebSocket: chat + ticker en vivo.
 * ----------------------------------------------------------------------- */

function setConnectionStatus(text, cls) {
  const el = $("connection-status");
  el.textContent = text;
  el.className = "connection-status" + (cls ? " " + cls : "");
}

function connectWebSocket() {
  const proto = location.protocol === "https:" ? "wss://" : "ws://";
  socket = new WebSocket(proto + location.host);

  socket.addEventListener("open", () => {
    reconnectDelay = 1000;
    setConnectionStatus(joinedNick ? `Conectado como ${joinedNick}` : "Conectado", "online");
    // Si ya se había elegido apodo (p.ej. tras reconexión), re-unirse.
    if (joinedNick) {
      sendMessage({ type: "chat:join", nick: joinedNick });
    }
  });

  socket.addEventListener("message", (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    handleServerMessage(msg);
  });

  socket.addEventListener("close", () => {
    setConnectionStatus("Desconectado. Reconectando…", "offline");
    scheduleReconnect();
  });

  socket.addEventListener("error", () => {
    // 'close' se disparará a continuación y gestionará la reconexión.
    try {
      socket.close();
    } catch {
      /* no-op */
    }
  });
}

function scheduleReconnect() {
  setTimeout(() => {
    reconnectDelay = Math.min(reconnectDelay * 2, 15000);
    connectWebSocket();
  }, reconnectDelay);
}

function sendMessage(obj) {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(obj));
    return true;
  }
  return false;
}

function handleServerMessage(msg) {
  switch (msg.type) {
    case "chat:history":
      for (const m of msg.messages || []) handleServerMessage(m);
      break;
    case "chat:message":
      addChatMessage(msg.nick, msg.text, msg.ts, "user");
      break;
    case "chat:system":
      addChatMessage(null, msg.text, msg.ts, "system");
      break;
    case "chat:error":
      addChatMessage(null, msg.text, msg.ts, "error");
      break;
    case "live:update":
      addLiveUpdate(msg);
      break;
    default:
      break;
  }
}

/* ----------------------------------------------------------------------- *
 * Render del chat (siempre con textContent para evitar inyección).
 * ----------------------------------------------------------------------- */

function addChatMessage(nick, text, ts, kind) {
  const list = $("chat-messages");
  const li = document.createElement("li");

  if (kind === "system") li.className = "msg-system";
  else if (kind === "error") li.className = "msg-error";

  if (kind === "user" && nick) {
    const nickSpan = document.createElement("span");
    nickSpan.className = "chat-nick";
    nickSpan.textContent = nick + ":";
    const textSpan = document.createElement("span");
    textSpan.textContent = " " + (text || "");
    const tsSpan = document.createElement("span");
    tsSpan.className = "chat-ts";
    tsSpan.textContent = formatTime(ts);
    li.append(nickSpan, textSpan, tsSpan);
  } else {
    li.textContent = text || "";
  }

  list.appendChild(li);
  list.scrollTop = list.scrollHeight;

  // Limitar el histórico visible para no crecer sin fin.
  while (list.children.length > 200) list.removeChild(list.firstChild);
}

/* ----------------------------------------------------------------------- *
 * Render del ticker en vivo.
 * ----------------------------------------------------------------------- */

function addLiveUpdate(update) {
  const list = $("live-ticker");
  // Quitar el placeholder inicial si sigue.
  const ph = list.querySelector(".placeholder");
  if (ph) ph.remove();

  const ev = update.event || {};
  const li = document.createElement("li");
  li.className = "live-ev " + (ev.kind ? "ev-" + ev.kind : "");

  const matchSpan = document.createElement("span");
  matchSpan.className = "live-ev-match";
  matchSpan.textContent = liveMatchLabel(update.matchId) + " ";

  const scoreSpan = document.createElement("span");
  scoreSpan.className = "live-ev-score";
  const sc = update.score || {};
  scoreSpan.textContent = `(${sc.home ?? 0}-${sc.away ?? 0}) `;

  const textSpan = document.createElement("span");
  textSpan.textContent = ev.text || `Minuto ${update.minute ?? ""}`;

  li.append(matchSpan, scoreSpan, textSpan);
  list.insertBefore(li, list.firstChild);

  while (list.children.length > 40) list.removeChild(list.lastChild);
}

/** Etiqueta legible de un partido en vivo a partir de su id (si lo conocemos). */
const liveMatchTeams = new Map();
function liveMatchLabel(matchId) {
  if (liveMatchTeams.has(matchId)) return liveMatchTeams.get(matchId);
  return matchId;
}

/** Precargar nombres de los partidos en vivo para etiquetar el ticker. */
async function preloadLiveLabels() {
  try {
    const live = await fetchJson("/api/matches?status=live");
    for (const m of live) {
      liveMatchTeams.set(
        m.id,
        `${teamName(m.homeTeamId)} vs ${teamName(m.awayTeamId)}`,
      );
    }
  } catch {
    /* si falla, el ticker usa el id como etiqueta */
  }
}

/* ----------------------------------------------------------------------- *
 * Arranque.
 * ----------------------------------------------------------------------- */

function wireUi() {
  $("league-filter").addEventListener("change", () => loadMatches());
  $("status-filter").addEventListener("change", () => loadMatches());

  $("join-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("nick-input");
    const nick = input.value.trim();
    if (!nick) return;
    joinedNick = nick;
    if (sendMessage({ type: "chat:join", nick })) {
      $("join-form").classList.add("hidden");
      $("chat-box").classList.remove("hidden");
      setConnectionStatus(`Conectado como ${joinedNick}`, "online");
      $("message-input").focus();
    } else {
      setConnectionStatus("Aún conectando… inténtalo de nuevo en un momento.", "offline");
    }
  });

  $("message-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("message-input");
    const text = input.value.trim();
    if (!text) return;
    if (sendMessage({ type: "chat:message", text })) {
      input.value = "";
    }
  });
}

async function init() {
  wireUi();
  await loadInitialData();
  await preloadLiveLabels();
  connectWebSocket();
}

document.addEventListener("DOMContentLoaded", init);
