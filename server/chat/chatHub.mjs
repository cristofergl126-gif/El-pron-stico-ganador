/**
 * @file chatHub.mjs
 * Hub de chat compartido en tiempo real, SIN registro (solo apodo, sin
 * contrasena). Cualquiera que abra el link puede entrar: el objetivo es que
 * varias personas interactuen dentro de la app.
 *
 * Protocolo de mensajes (todos JSON sobre WebSocket):
 *   Entrantes del cliente:
 *     { type: "chat:join",    nick: string }
 *     { type: "chat:message", text: string }
 *   Salientes a los clientes:
 *     { type: "chat:message", nick, text, ts }   // mensaje de un usuario
 *     { type: "chat:system",  text, ts }          // avisos de union/salida
 *     { type: "chat:history", messages: [...] }   // historial al conectarse
 *
 * Saneamiento: el apodo y el texto se recortan y se ESCAPAN para HTML, de modo
 * que el frontend pueda pintarlos sin riesgo de inyeccion. No hay persistencia:
 * el historial vive en memoria y es corto.
 */

/** Limites de longitud para evitar abusos y mantener la UI legible. */
export const MAX_NICK_LENGTH = 24;
export const MAX_TEXT_LENGTH = 500;
/** Cuantos mensajes recientes se guardan y se envian al que se conecta. */
export const HISTORY_LIMIT = 50;
/**
 * Rate-limit simple por socket: ventana deslizante. Permite hasta
 * RATE_LIMIT_MAX mensajes en RATE_LIMIT_WINDOW_MS. Suficiente para una
 * conversacion fluida pero corta el spam/flood en un chat publico sin registro.
 */
export const RATE_LIMIT_MAX = 5;
export const RATE_LIMIT_WINDOW_MS = 3000;

/**
 * Escapa los caracteres peligrosos para que un valor pueda insertarse como
 * texto en HTML sin permitir inyeccion (XSS). Pura, testeable.
 * @param {string} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sanea un apodo: convierte a string, recorta espacios, colapsa espacios
 * internos, limita la longitud y escapa HTML. Devuelve "" si queda vacio.
 * @param {unknown} rawNick
 * @returns {string}
 */
export function sanitizeNick(rawNick) {
  if (typeof rawNick !== "string") return "";
  const trimmed = rawNick.replace(/\s+/g, " ").trim().slice(0, MAX_NICK_LENGTH);
  if (trimmed.length === 0) return "";
  return escapeHtml(trimmed);
}

/**
 * Sanea el texto de un mensaje: recorta, limita longitud y escapa HTML.
 * Devuelve "" si queda vacio.
 * @param {unknown} rawText
 * @returns {string}
 */
export function sanitizeText(rawText) {
  if (typeof rawText !== "string") return "";
  const trimmed = rawText.trim().slice(0, MAX_TEXT_LENGTH);
  if (trimmed.length === 0) return "";
  return escapeHtml(trimmed);
}

/**
 * Crea el hub de chat enlazado a un servidor WebSocket.
 * @param {ReturnType<import("../wsServer.mjs").createWebSocketServer>} wsServer
 * @returns {{
 *   handleJoin: (socket:any, msg:object)=>void,
 *   handleMessage: (socket:any, msg:object)=>void,
 *   handleLeave: (socket:any)=>void,
 *   history: Array<object>,
 * }}
 */
export function createChatHub(wsServer, { now = () => Date.now() } = {}) {
  /** @type {Array<{type:string, nick?:string, text:string, ts:number}>} */
  const history = [];
  /** Apodo actual por socket (quien se ha unido). */
  const nicks = new WeakMap();
  /** Marcas de tiempo recientes de mensajes por socket (para el rate-limit). */
  const recentSends = new WeakMap();

  /**
   * Devuelve true si el socket ha superado el rate-limit en la ventana actual.
   * Registra el envio cuando se permite.
   */
  function isRateLimited(socket) {
    const nowTs = now();
    const windowStart = nowTs - RATE_LIMIT_WINDOW_MS;
    const stamps = (recentSends.get(socket) || []).filter((t) => t > windowStart);
    if (stamps.length >= RATE_LIMIT_MAX) {
      recentSends.set(socket, stamps);
      return true;
    }
    stamps.push(nowTs);
    recentSends.set(socket, stamps);
    return false;
  }

  function remember(message) {
    history.push(message);
    if (history.length > HISTORY_LIMIT) history.shift();
  }

  function systemMessage(text) {
    const message = { type: "chat:system", text, ts: now() };
    remember(message);
    wsServer.broadcast(message);
  }

  function handleJoin(socket, msg) {
    const nick = sanitizeNick(msg && msg.nick);
    if (!nick) {
      wsServer.send(socket, {
        type: "chat:error",
        text: "Apodo invalido. Usa un apodo no vacio.",
        ts: now(),
      });
      return;
    }

    nicks.set(socket, nick);

    // Enviar el historial corto solo al que se acaba de conectar.
    wsServer.send(socket, { type: "chat:history", messages: history.slice() });

    systemMessage(`${nick} se ha unido al chat`);
  }

  function handleMessage(socket, msg) {
    const nick = nicks.get(socket);
    if (!nick) {
      wsServer.send(socket, {
        type: "chat:error",
        text: "Debes unirte con un apodo antes de enviar mensajes.",
        ts: now(),
      });
      return;
    }

    const text = sanitizeText(msg && msg.text);
    if (!text) return; // mensaje vacio: se ignora en silencio

    // Rate-limit: cortar el flood sin tumbar la conexion.
    if (isRateLimited(socket)) {
      wsServer.send(socket, {
        type: "chat:error",
        text: "Vas demasiado rapido. Espera un momento antes de enviar mas mensajes.",
        ts: now(),
      });
      return;
    }

    const message = { type: "chat:message", nick, text, ts: now() };
    remember(message);
    wsServer.broadcast(message);
  }

  function handleLeave(socket) {
    const nick = nicks.get(socket);
    if (!nick) return;
    nicks.delete(socket);
    systemMessage(`${nick} ha salido del chat`);
  }

  return { handleJoin, handleMessage, handleLeave, history };
}

export default createChatHub;
