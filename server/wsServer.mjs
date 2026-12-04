/**
 * @file wsServer.mjs
 * Servidor WebSocket minimo RFC6455 hecho A MANO, sin dependencias externas.
 * Solo usa node:crypto (handshake sha1) y el evento 'upgrade' de un http.Server
 * ya existente, de modo que HTTP + estaticos + WebSocket comparten un unico
 * puerto (no hace falta CORS ni un segundo servidor).
 *
 * Motivo: el registro npm esta bloqueado (403) en este entorno, asi que no
 * podemos usar 'ws' ni socket.io. Implementamos lo imprescindible del
 * protocolo: handshake, decodificacion de frames de texto enmascarados del
 * cliente, codificacion de frames de texto del servidor (con longitud extendida
 * de 16 bits para payloads > 125 bytes), ping/pong y frame de cierre.
 *
 * API publica:
 *   const ws = createWebSocketServer(httpServer);
 *   ws.onConnection((socket) => { ... });      // registrar callback de conexion
 *   ws.onMessage((socket, obj) => { ... });     // mensaje JSON entrante
 *   ws.send(socket, obj);                        // enviar JSON a un cliente
 *   ws.broadcast(obj);                           // enviar JSON a todos
 *   ws.clients;                                  // Set de sockets conectados
 *   ws.close();                                  // cerrar todas las conexiones
 */

import crypto from "node:crypto";

/** GUID magico definido por RFC6455 para el handshake. */
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/**
 * Topes de recursos (defensa contra agotamiento de memoria desde un cliente).
 * El chat y el ticker envian mensajes JSON pequenos; estos limites son muy
 * holgados para uso legitimo pero cortan abusos (p.ej. un cliente que anuncia
 * un payload gigante o acumula bytes sin cerrar frame).
 */
/** Tamano maximo del payload de UN frame del cliente (bytes). */
export const MAX_FRAME_PAYLOAD = 1 << 20; // 1 MiB
/** Tamano maximo del buffer acumulado sin completar frames (bytes). */
export const MAX_BUFFER_SIZE = 1 << 21; // 2 MiB
/** Numero maximo de conexiones WebSocket simultaneas. */
export const MAX_CONNECTIONS = 200;

/** Opcodes del protocolo WebSocket. */
const OPCODE = {
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0xa,
};

/**
 * Calcula el valor de la cabecera Sec-WebSocket-Accept a partir de la clave
 * enviada por el cliente: base64(sha1(key + GUID)).
 * @param {string} secWebSocketKey
 * @returns {string}
 */
export function computeAcceptValue(secWebSocketKey) {
  return crypto
    .createHash("sha1")
    .update(secWebSocketKey + WS_GUID)
    .digest("base64");
}

/**
 * Codifica un payload de texto en un frame WebSocket del servidor (sin mascara).
 * Soporta payloads mayores a 125 bytes usando la longitud extendida de 16 bits.
 * @param {string} text
 * @returns {Buffer}
 */
export function encodeTextFrame(text) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;

  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    // Longitud extendida de 64 bits (8 bytes). writeBigUInt64BE evita perdida
    // de precision para payloads muy grandes.
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  // FIN (0x80) + opcode TEXT (0x1). El servidor nunca enmascara (bit 0 en len).
  header[0] = 0x80 | OPCODE.TEXT;

  return Buffer.concat([header, payload]);
}

/** Codifica un frame de control simple (close/ping/pong) sin payload. */
function encodeControlFrame(opcode) {
  return Buffer.from([0x80 | opcode, 0x00]);
}

/**
 * Parsea los frames presentes en un buffer acumulado. Devuelve los mensajes
 * completos y lo que queda sin consumir (frame parcial que espera mas datos).
 *
 * Solo manejamos frames de un unico fragmento (FIN=1) para texto/close/ping/
 * pong, suficiente para nuestro chat y ticker. Los frames del cliente DEBEN
 * venir enmascarados (lo exige el protocolo); desenmascaramos con XOR.
 *
 * Si un frame anuncia un payload mayor que `maxPayloadLen`, devuelve
 * `overflow:true` para que el llamador cierre la conexion en vez de seguir
 * acumulando memoria a la espera de un frame imposible.
 *
 * @param {Buffer} buffer
 * @param {number} [maxPayloadLen=MAX_FRAME_PAYLOAD] Tope de payload por frame.
 * @returns {{ frames: Array<{opcode:number, payload:Buffer}>, rest: Buffer, overflow: boolean }}
 */
export function parseFrames(buffer, maxPayloadLen = MAX_FRAME_PAYLOAD) {
  const frames = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const byte0 = buffer[offset];
    const byte1 = buffer[offset + 1];

    const opcode = byte0 & 0x0f;
    const masked = (byte1 & 0x80) !== 0;
    let payloadLen = byte1 & 0x7f;

    let cursor = offset + 2;

    if (payloadLen === 126) {
      if (cursor + 2 > buffer.length) break; // esperar mas datos
      payloadLen = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (payloadLen === 127) {
      if (cursor + 8 > buffer.length) break;
      const big = buffer.readBigUInt64BE(cursor);
      payloadLen = Number(big);
      cursor += 8;
    }

    // Tope de tamano: un payload declarado mayor al maximo no se acumula.
    if (payloadLen > maxPayloadLen) {
      return { frames, rest: buffer.subarray(offset), overflow: true };
    }

    let maskKey = null;
    if (masked) {
      if (cursor + 4 > buffer.length) break;
      maskKey = buffer.subarray(cursor, cursor + 4);
      cursor += 4;
    }

    if (cursor + payloadLen > buffer.length) break; // frame incompleto

    let payload = buffer.subarray(cursor, cursor + payloadLen);
    if (masked && maskKey) {
      const unmasked = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        unmasked[i] = payload[i] ^ maskKey[i % 4];
      }
      payload = unmasked;
    }

    frames.push({ opcode, payload });
    offset = cursor + payloadLen;
  }

  return { frames, rest: buffer.subarray(offset), overflow: false };
}

/**
 * Crea el servidor WebSocket sobre un http.Server existente.
 * @param {import("node:http").Server} httpServer
 * @returns {{
 *   clients: Set<import("node:net").Socket>,
 *   onConnection: (cb:(socket:import("node:net").Socket)=>void)=>void,
 *   onMessage: (cb:(socket:import("node:net").Socket, msg:object)=>void)=>void,
 *   send: (socket:import("node:net").Socket, obj:object)=>void,
 *   broadcast: (obj:object)=>void,
 *   close: ()=>void,
 * }}
 */
export function createWebSocketServer(httpServer) {
  /** @type {Set<import("node:net").Socket>} */
  const clients = new Set();
  /** @type {Array<(socket:any)=>void>} */
  const connectionHandlers = [];
  /** @type {Array<(socket:any, msg:object)=>void>} */
  const messageHandlers = [];

  function removeClient(socket) {
    if (clients.has(socket)) {
      clients.delete(socket);
      socket.emit("ws:close");
    }
  }

  function send(socket, obj) {
    if (!clients.has(socket)) return;
    try {
      socket.write(encodeTextFrame(JSON.stringify(obj)));
    } catch {
      removeClient(socket);
    }
  }

  function broadcast(obj) {
    const frame = encodeTextFrame(JSON.stringify(obj));
    for (const socket of clients) {
      try {
        socket.write(frame);
      } catch {
        removeClient(socket);
      }
    }
  }

  /** Cierra un socket abusivo: frame de cierre best-effort + destroy. */
  function closeAbusive(socket) {
    try {
      socket.write(encodeControlFrame(OPCODE.CLOSE));
    } catch {
      /* ignorar */
    }
    try {
      socket.destroy();
    } catch {
      /* ignorar */
    }
    removeClient(socket);
  }

  httpServer.on("upgrade", (req, socket) => {
    const key = req.headers["sec-websocket-key"];
    const upgradeHeader = String(req.headers["upgrade"] || "").toLowerCase();

    if (upgradeHeader !== "websocket" || !key) {
      socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
      socket.destroy();
      return;
    }

    // Tope de conexiones simultaneas: rechazar si ya estamos al limite.
    if (clients.size >= MAX_CONNECTIONS) {
      socket.write("HTTP/1.1 503 Service Unavailable\r\n\r\n");
      socket.destroy();
      return;
    }

    const acceptValue = computeAcceptValue(key);
    const responseHeaders = [
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${acceptValue}`,
      "\r\n",
    ];
    socket.write(responseHeaders.join("\r\n"));

    socket.setNoDelay(true);
    clients.add(socket);

    let buffer = Buffer.alloc(0);

    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);

      // Tope de buffer acumulado: si crece sin completar frames, cerrar.
      if (buffer.length > MAX_BUFFER_SIZE) {
        closeAbusive(socket);
        return;
      }

      const { frames, rest, overflow } = parseFrames(buffer);
      buffer = rest;

      // Un frame anuncio un payload mayor al tope: cerrar la conexion.
      if (overflow) {
        closeAbusive(socket);
        return;
      }

      for (const { opcode, payload } of frames) {
        if (opcode === OPCODE.CLOSE) {
          try {
            socket.write(encodeControlFrame(OPCODE.CLOSE));
          } catch {
            /* ignorar */
          }
          socket.end();
          removeClient(socket);
          return;
        }

        if (opcode === OPCODE.PING) {
          try {
            socket.write(Buffer.concat([Buffer.from([0x80 | OPCODE.PONG, payload.length]), payload]));
          } catch {
            /* ignorar */
          }
          continue;
        }

        if (opcode === OPCODE.PONG) continue;

        if (opcode === OPCODE.TEXT) {
          const text = payload.toString("utf8");
          let msg;
          try {
            msg = JSON.parse(text);
          } catch {
            continue; // ignorar mensajes no-JSON
          }
          for (const handler of messageHandlers) {
            try {
              handler(socket, msg);
            } catch {
              /* un handler no debe tumbar el bucle */
            }
          }
        }
      }
    });

    socket.on("close", () => removeClient(socket));
    socket.on("error", () => removeClient(socket));

    for (const handler of connectionHandlers) {
      try {
        handler(socket);
      } catch {
        /* ignorar */
      }
    }
  });

  return {
    clients,
    onConnection(cb) {
      connectionHandlers.push(cb);
    },
    onMessage(cb) {
      messageHandlers.push(cb);
    },
    send,
    broadcast,
    close() {
      for (const socket of clients) {
        try {
          socket.write(encodeControlFrame(OPCODE.CLOSE));
          socket.end();
        } catch {
          /* ignorar */
        }
      }
      clients.clear();
    },
  };
}

export { OPCODE, WS_GUID };
export default createWebSocketServer;
