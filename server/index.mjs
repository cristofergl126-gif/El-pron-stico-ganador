/**
 * @file index.mjs
 * Punto de entrada de la aplicacion. Instancia el proveedor de datos simulado,
 * crea el servidor HTTP, monta el WebSocket (chat + movimientos en vivo) sobre
 * el MISMO http.Server y escucha en el puerto configurado.
 *
 * El puerto se toma de process.env.PORT (default 3000). Un unico servidor
 * sirve API REST, estaticos y el WebSocket, por lo que no hace falta CORS ni
 * un segundo proceso.
 */

import { MockDataProvider } from "./data/mockDataProvider.mjs";
import { createHttpServer } from "./httpServer.mjs";
import { createWebSocketServer } from "./wsServer.mjs";
import { createChatHub } from "./chat/chatHub.mjs";
import { createLiveEngine } from "./live/liveEngine.mjs";

const PORT = Number(process.env.PORT) || 3000;

const dataProvider = new MockDataProvider();
const server = createHttpServer({ dataProvider });

// WebSocket sobre el mismo http.Server (comparte puerto con HTTP + estaticos).
const wsServer = createWebSocketServer(server);
const chatHub = createChatHub(wsServer);

// Enrutar los mensajes entrantes por su campo 'type' hacia el chat.
wsServer.onMessage((socket, msg) => {
  const type = msg && msg.type;
  if (type === "chat:join") chatHub.handleJoin(socket, msg);
  else if (type === "chat:message") chatHub.handleMessage(socket, msg);
});

// Al desconectarse un cliente, avisar al chat (mensaje de sistema de salida).
wsServer.onConnection((socket) => {
  socket.on("ws:close", () => chatHub.handleLeave(socket));
});

// Motor de movimientos en vivo: difunde 'live:update' por el mismo wsServer.
const liveEngine = createLiveEngine({ dataProvider, wsServer });

server.listen(PORT, () => {
  console.log(`Analizador de Apuestas de Futbol escuchando en http://127.0.0.1:${PORT}`);
  console.log("Pronosticos informativos. Juega con responsabilidad.");
});

// Cierre limpio: detener el intervalo del motor en vivo y cerrar sockets.
function shutdown() {
  liveEngine.stop();
  wsServer.close();
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

export { server, dataProvider, wsServer, chatHub, liveEngine };
