/**
 * @file wsServer.test.mjs
 * Tests del servidor WebSocket hecho a mano, del chat y del motor en vivo.
 *
 * Para las pruebas de integracion usamos el cliente WebSocket NATIVO de Node 22
 * (global WebSocket) conectando contra una instancia real del servidor en un
 * puerto efimero (listen(0)). Asi validamos handshake real, round-trip de
 * mensajes cliente->servidor y broadcast servidor->cliente.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

import {
  createWebSocketServer,
  computeAcceptValue,
  encodeTextFrame,
  parseFrames,
} from "./wsServer.mjs";
import { createChatHub, sanitizeNick, sanitizeText, escapeHtml } from "./chat/chatHub.mjs";
import { nextLiveEvent, createRng, createLiveEngine, FULL_TIME_MINUTE } from "./live/liveEngine.mjs";
import { MockDataProvider } from "./data/mockDataProvider.mjs";

/** Arranca un http.Server + wsServer en un puerto efimero y devuelve la URL ws. */
function startServer(configure) {
  return new Promise((resolve) => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200);
      res.end("ok");
    });
    const wsServer = createWebSocketServer(server);
    if (configure) configure(wsServer);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({ server, wsServer, url: `ws://127.0.0.1:${port}` });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(resolve));
}

// ---------------------------------------------------------------------------
// Handshake / codificacion (unidad)
// ---------------------------------------------------------------------------

test("computeAcceptValue coincide con el ejemplo de RFC6455", () => {
  // Ejemplo canonico de la RFC: key "dGhlIHNhbXBsZSBub25jZQ==" => accept conocido.
  const accept = computeAcceptValue("dGhlIHNhbXBsZSBub25jZQ==");
  assert.equal(accept, "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
});

test("encodeTextFrame / parseFrames round-trip con payload grande (>125 bytes)", () => {
  const text = "x".repeat(300);
  const frame = encodeTextFrame(text);
  // El frame del servidor no esta enmascarado; para parsear simulamos un frame
  // de cliente enmascarando manualmente, pero aqui comprobamos solo cabecera.
  assert.equal(frame[0], 0x81); // FIN + TEXT
  assert.equal(frame[1], 126); // longitud extendida de 16 bits
  assert.equal(frame.readUInt16BE(2), 300);
});

test("parseFrames desenmascara un frame de texto del cliente", () => {
  const payload = Buffer.from("hola mundo", "utf8");
  const mask = Buffer.from([0x01, 0x02, 0x03, 0x04]);
  const masked = Buffer.allocUnsafe(payload.length);
  for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i % 4];
  const frame = Buffer.concat([
    Buffer.from([0x81, 0x80 | payload.length]),
    mask,
    masked,
  ]);
  const { frames, rest } = parseFrames(frame);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].opcode, 0x1);
  assert.equal(frames[0].payload.toString("utf8"), "hola mundo");
  assert.equal(rest.length, 0);
});

// ---------------------------------------------------------------------------
// Integracion con el WebSocket nativo de Node
// ---------------------------------------------------------------------------

test("handshake se completa y onopen dispara con el WebSocket nativo", async () => {
  const { server, url } = await startServer();
  try {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.onopen = () => {
        ws.close();
        resolve();
      };
      ws.onerror = (e) => reject(new Error("fallo la conexion: " + (e.message || "error")));
    });
  } finally {
    await closeServer(server);
  }
});

test("round-trip: mensaje del cliente llega decodificado al servidor", async () => {
  let received = null;
  const { server, wsServer, url } = await startServer((ws) => {
    ws.onMessage((socket, msg) => {
      received = msg;
    });
  });
  try {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.onopen = () => ws.send(JSON.stringify({ type: "ping", valor: 42 }));
      ws.onerror = (e) => reject(new Error("error cliente"));
      const check = setInterval(() => {
        if (received) {
          clearInterval(check);
          ws.close();
          resolve();
        }
      }, 10);
    });
    assert.deepEqual(received, { type: "ping", valor: 42 });
  } finally {
    await closeServer(server);
  }
});

test("broadcast del servidor llega al cliente y se decodifica como JSON", async () => {
  const { server, wsServer, url } = await startServer();
  try {
    const payload = await new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.onmessage = (ev) => {
        ws.close();
        resolve(JSON.parse(ev.data));
      };
      ws.onerror = () => reject(new Error("error cliente"));
      ws.onopen = () => {
        // Difundir tras asegurar que el servidor registro al cliente.
        setTimeout(() => wsServer.broadcast({ type: "saludo", texto: "hola" }), 20);
      };
    });
    assert.deepEqual(payload, { type: "saludo", texto: "hola" });
  } finally {
    await closeServer(server);
  }
});

test("chat compartido: dos clientes reciben el mensaje del otro", async () => {
  const { server, wsServer, url } = await startServer((ws) => {
    const hub = createChatHub(ws);
    ws.onMessage((socket, msg) => {
      if (msg.type === "chat:join") hub.handleJoin(socket, msg);
      else if (msg.type === "chat:message") hub.handleMessage(socket, msg);
    });
  });
  try {
    const got = await new Promise((resolve, reject) => {
      const a = new WebSocket(url);
      const b = new WebSocket(url);
      let bReady = false;
      const timeout = setTimeout(() => reject(new Error("timeout chat")), 3000);

      a.onopen = () => a.send(JSON.stringify({ type: "chat:join", nick: "Ana" }));
      b.onopen = () => b.send(JSON.stringify({ type: "chat:join", nick: "Bruno" }));
      b.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.type === "chat:system") bReady = true;
        if (msg.type === "chat:message" && msg.text === "hola a todos") {
          clearTimeout(timeout);
          a.close();
          b.close();
          resolve(msg);
        }
      };
      // Cuando B ya esta dentro, A envia un mensaje que B debe recibir.
      const t = setInterval(() => {
        if (bReady) {
          clearInterval(t);
          a.send(JSON.stringify({ type: "chat:message", text: "hola a todos" }));
        }
      }, 20);
    });
    assert.equal(got.type, "chat:message");
    assert.equal(got.nick, "Ana");
    assert.equal(got.text, "hola a todos");
    assert.equal(typeof got.ts, "number");
  } finally {
    await closeServer(server);
  }
});

test("clientes conectados reciben un live:update del motor en vivo", async () => {
  const { server, wsServer, url } = await startServer();
  const dataProvider = new MockDataProvider();
  const engine = createLiveEngine({ dataProvider, wsServer, tickMs: 50, rng: createRng(7) });
  try {
    const update = await new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const timeout = setTimeout(() => reject(new Error("timeout live")), 3000);
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.type === "live:update") {
          clearTimeout(timeout);
          ws.close();
          resolve(msg);
        }
      };
      ws.onerror = () => reject(new Error("error cliente"));
    });
    assert.equal(update.type, "live:update");
    assert.ok(typeof update.matchId === "string");
    assert.ok(typeof update.minute === "number");
    assert.ok(update.score && typeof update.score.home === "number");
    assert.ok(update.event && typeof update.event.kind === "string");
  } finally {
    engine.stop();
    await closeServer(server);
  }
});

// ---------------------------------------------------------------------------
// Motor en vivo sostenible (issue #1/#5): el ticker nunca se queda mudo
// ---------------------------------------------------------------------------

test("el motor en vivo recicla los partidos terminados y sigue emitiendo", async () => {
  // wsServer falso: solo registra cada broadcast para inspeccionarlo.
  const broadcasts = [];
  const fakeWs = { broadcast: (obj) => broadcasts.push(obj), clients: new Set() };
  const dataProvider = new MockDataProvider();
  const engine = createLiveEngine({
    dataProvider,
    wsServer: fakeWs,
    tickMs: 1000,
    rng: createRng(3),
    autoStart: false,
  });
  await engine.ready;

  // Avanzar muchos ticks: suficientes para que ambos partidos (min 57 y 73)
  // crucen el minuto 90, queden 'finished' unos ticks y luego se reinicien.
  for (let i = 0; i < 120; i++) engine.tick();

  // Debe haber emitido al menos un 'fulltime' y, despues, un 'kickoff' de
  // reinicio: prueba de que el ticker NO se queda permanentemente mudo.
  const kinds = broadcasts.map((b) => b.event && b.event.kind);
  assert.ok(kinds.includes("fulltime"), "debe emitir el final de un partido");
  assert.ok(kinds.includes("kickoff"), "debe reiniciar un partido terminado");

  // Tras muchos ticks, un tick nuevo sigue produciendo actualizaciones.
  const updates = engine.tick();
  assert.ok(updates.length > 0, "el ticker sigue emitiendo tras reiniciar");
  engine.stop();
});

test("el estado en vivo del motor se refleja en el provider (REST no diverge)", async () => {
  const broadcasts = [];
  const fakeWs = { broadcast: (obj) => broadcasts.push(obj), clients: new Set() };
  const dataProvider = new MockDataProvider();
  const engine = createLiveEngine({
    dataProvider,
    wsServer: fakeWs,
    tickMs: 1000,
    rng: createRng(5),
    autoStart: false,
  });
  await engine.ready;

  engine.tick();
  const engineStates = engine.getStates();
  assert.ok(engineStates.length > 0);

  // Para cada partido del motor, el provider debe reflejar su minuto actual.
  for (const st of engineStates) {
    const match = await dataProvider.getMatch(st.matchId);
    assert.equal(match.minute, st.minute, `minuto REST alineado para ${st.matchId}`);
    assert.equal(match.score.home, st.score.home);
    assert.equal(match.score.away, st.score.away);
  }
  engine.stop();
});

// ---------------------------------------------------------------------------
// Topes de recursos del WebSocket (issue #2/#4)
// ---------------------------------------------------------------------------

test("parseFrames senala overflow cuando el payload declarado excede el tope", () => {
  // Frame de cliente con longitud extendida de 64 bits que anuncia 10 MiB.
  const header = Buffer.alloc(2 + 8 + 4);
  header[0] = 0x81; // FIN + TEXT
  header[1] = 0x80 | 127; // masked + longitud de 64 bits
  header.writeBigUInt64BE(BigInt(10 * 1024 * 1024), 2);
  // mask key (4 bytes) en 10..14; sin payload real (el cliente lo mandaria luego).
  const { frames, overflow } = parseFrames(header, 1 << 20);
  assert.equal(overflow, true, "debe senalar overflow");
  assert.equal(frames.length, 0, "no debe producir frames");
});

test("un cliente que anuncia un payload gigante es desconectado", async () => {
  const { server, url } = await startServer();
  try {
    const net = await import("node:net");
    const { port } = server.address();
    const closed = await new Promise((resolve, reject) => {
      const raw = net.connect(port, "127.0.0.1", () => {
        // Handshake minimo.
        raw.write(
          "GET / HTTP/1.1\r\n" +
            "Host: 127.0.0.1\r\n" +
            "Upgrade: websocket\r\n" +
            "Connection: Upgrade\r\n" +
            "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n" +
            "Sec-WebSocket-Version: 13\r\n\r\n",
        );
      });
      let handshakeDone = false;
      raw.on("data", () => {
        if (!handshakeDone) {
          handshakeDone = true;
          // Frame enmascarado que ANUNCIA un payload de 100 MiB.
          const frame = Buffer.alloc(2 + 8 + 4);
          frame[0] = 0x81;
          frame[1] = 0x80 | 127;
          frame.writeBigUInt64BE(BigInt(100 * 1024 * 1024), 2);
          raw.write(frame);
        }
      });
      raw.on("close", () => resolve(true));
      raw.on("error", () => resolve(true));
      setTimeout(() => reject(new Error("el servidor no cerro al cliente abusivo")), 3000);
    });
    assert.equal(closed, true);
  } finally {
    await closeServer(server);
  }
});

test("rate-limit del chat: corta el flood con chat:error tras varios mensajes", () => {
  const sent = [];
  const fakeWs = {
    send: (socket, obj) => sent.push({ to: "one", obj }),
    broadcast: (obj) => sent.push({ to: "all", obj }),
  };
  // Reloj controlado para no depender del tiempo real.
  let clock = 1000;
  const hub = createChatHub(fakeWs, { now: () => clock });
  const socket = {};
  hub.handleJoin(socket, { type: "chat:join", nick: "Flooder" });

  sent.length = 0;
  // Enviar mas mensajes que el tope dentro de la ventana.
  const broadcastsBefore = [];
  for (let i = 0; i < 8; i++) {
    hub.handleMessage(socket, { type: "chat:message", text: `msg ${i}` });
  }
  const broadcasted = sent.filter((s) => s.to === "all" && s.obj.type === "chat:message");
  const errors = sent.filter((s) => s.obj.type === "chat:error");
  assert.ok(broadcasted.length <= 5, "no debe difundir mas alla del tope");
  assert.ok(errors.length >= 1, "debe avisar con chat:error al superar el tope");

  // Tras avanzar la ventana, vuelve a permitir mensajes.
  clock += 5000;
  sent.length = 0;
  hub.handleMessage(socket, { type: "chat:message", text: "de nuevo" });
  const after = sent.filter((s) => s.to === "all" && s.obj.type === "chat:message");
  assert.equal(after.length, 1, "pasada la ventana, vuelve a difundir");
});

// ---------------------------------------------------------------------------
// Unidad: nextLiveEvent (pura) y sanitizacion del nick
// ---------------------------------------------------------------------------

test("nextLiveEvent es puro y avanza el minuto sin mutar la entrada", () => {
  const state = { matchId: "m1", minute: 10, score: { home: 0, away: 0 }, status: "live" };
  const { state: next, event } = nextLiveEvent(state, createRng(1));
  assert.equal(state.minute, 10, "no debe mutar el estado original");
  assert.equal(next.minute, 11);
  assert.ok(["goal", "card", "shot", "none", "fulltime"].includes(event.kind));
  // Los marcadores no bajan nunca.
  assert.ok(next.score.home >= state.score.home);
  assert.ok(next.score.away >= state.score.away);
});

test("nextLiveEvent marca 'finished' al llegar al minuto final", () => {
  const state = { matchId: "m1", minute: FULL_TIME_MINUTE, score: { home: 1, away: 0 }, status: "live" };
  const { state: next, event } = nextLiveEvent(state, createRng(1));
  assert.equal(next.status, "finished");
  assert.equal(event.kind, "fulltime");
});

test("nextLiveEvent con semilla de gol incrementa el marcador", () => {
  // Buscamos una semilla cuyo primer roll caiga en el rango de gol (<0.08).
  let seed = 1;
  let scored = false;
  for (; seed < 500; seed++) {
    const { state: next } = nextLiveEvent(
      { matchId: "m", minute: 20, score: { home: 0, away: 0 }, status: "live" },
      createRng(seed),
    );
    if (next.score.home + next.score.away === 1) {
      scored = true;
      break;
    }
  }
  assert.ok(scored, "debe existir alguna semilla que produzca un gol");
});

test("sanitizeNick escapa HTML y recorta; rechaza vacios", () => {
  assert.equal(sanitizeNick("  Ana  "), "Ana");
  // "<script>" (8) escapa a entidad completa sin truncarse por longitud.
  assert.equal(sanitizeNick("<script>"), "&lt;script&gt;");
  assert.equal(sanitizeNick(""), "");
  assert.equal(sanitizeNick("   "), "");
  assert.equal(sanitizeNick(123), "");
  assert.ok(sanitizeNick("a".repeat(100)).length <= 24);
});

test("sanitizeText escapa HTML e ignora vacios", () => {
  assert.equal(sanitizeText("<b>hola</b>"), "&lt;b&gt;hola&lt;/b&gt;");
  assert.equal(sanitizeText("   "), "");
  assert.equal(escapeHtml("a & b"), "a &amp; b");
});

test("chatHub no acepta mensajes antes del join y envia historial al unirse", () => {
  const sent = [];
  const fakeWs = {
    send: (socket, obj) => sent.push({ to: "one", obj }),
    broadcast: (obj) => sent.push({ to: "all", obj }),
  };
  const hub = createChatHub(fakeWs);
  const socket = {};

  // Mensaje antes de unirse: debe recibir un error, nada de broadcast.
  hub.handleMessage(socket, { type: "chat:message", text: "hola" });
  assert.equal(sent.filter((s) => s.to === "all").length, 0);
  assert.equal(sent[0].obj.type, "chat:error");

  // Unirse: recibe historial (privado) y se difunde mensaje de sistema.
  sent.length = 0;
  hub.handleJoin(socket, { type: "chat:join", nick: "Ana" });
  assert.equal(sent[0].obj.type, "chat:history");
  assert.equal(sent[1].obj.type, "chat:system");

  // Ahora si puede enviar; se difunde a todos con su nick saneado.
  sent.length = 0;
  hub.handleMessage(socket, { type: "chat:message", text: "<i>hola</i>" });
  const broadcasted = sent.find((s) => s.to === "all");
  assert.equal(broadcasted.obj.type, "chat:message");
  assert.equal(broadcasted.obj.nick, "Ana");
  assert.equal(broadcasted.obj.text, "&lt;i&gt;hola&lt;/i&gt;");
});
