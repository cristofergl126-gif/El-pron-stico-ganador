/**
 * @file httpServer.mjs
 * Factory que crea el http.Server. Un unico servidor:
 *   - Sirve archivos estaticos desde public/ (html, css, js, etc.).
 *   - Delega rutas /api/* a un Router.
 *
 * Expone el objeto http.Server (lo devuelve) para que una feature posterior
 * (FEAT-003) pueda adjuntar el evento 'upgrade' y montar el WebSocket en el
 * mismo puerto, evitando CORS y un segundo servidor.
 *
 * Sin dependencias externas: solo node:http, node:fs, node:path, node:url.
 */

import http from "node:http";
import { createReadStream, promises as fsp } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { Router, sendJson, sendNotFound, sendServerError } from "./router.mjs";
import { predictMatch } from "./prediction/predictionEngine.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

/** Mapa de extension => content-type. */
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function contentTypeFor(filePath) {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

/**
 * Resuelve de forma segura una ruta de URL a un archivo dentro de PUBLIC_DIR,
 * evitando path traversal. Devuelve null si la ruta escapa del directorio.
 */
function resolveStaticPath(pathname) {
  // "/" => index.html
  const relative = pathname === "/" ? "/index.html" : pathname;
  // Normalizar y anclar dentro de PUBLIC_DIR.
  const safePath = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(relative)));
  if (safePath !== PUBLIC_DIR && !safePath.startsWith(PUBLIC_DIR + path.sep)) {
    return null;
  }
  return safePath;
}

/** Sirve un archivo estatico; responde 404 si no existe. */
async function serveStatic(req, res, pathname) {
  const filePath = resolveStaticPath(pathname);
  if (!filePath) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Acceso denegado");
    return;
  }

  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error("No es un archivo");

    res.writeHead(200, {
      "Content-Type": contentTypeFor(filePath),
      "Content-Length": stat.size,
    });
    createReadStream(filePath).pipe(res);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("404 - Archivo no encontrado");
  }
}

/**
 * Registra las rutas REST base. Features posteriores pueden anadir mas rutas
 * (predicciones, en vivo, chat) sobre el mismo router.
 * @param {Router} router
 * @param {import("./data/dataProvider.mjs").DataProvider} dataProvider
 */
export function registerRoutes(router, dataProvider) {
  // GET /api/matches?status=live&leagueId=epl
  // Nota: todas las rutas consumen el provider con `await`. MockDataProvider es
  // sincrono (await sobre un valor no-promesa lo resuelve igual), pero asi un
  // proveedor REAL asincrono (API-Football/SportMonks) encaja sin reescribir
  // estas rutas: es la promesa del README cumplida de verdad.
  router.get("/api/matches", async (req, res, _params) => {
    const url = new URL(req.url, "http://localhost");
    const status = url.searchParams.get("status") || undefined;
    const leagueId = url.searchParams.get("leagueId") || undefined;
    sendJson(res, 200, await dataProvider.getMatches({ status, leagueId }));
  });

  // GET /api/matches/:id
  router.get("/api/matches/:id", async (req, res, params) => {
    const match = await dataProvider.getMatch(params.id);
    if (!match) return sendNotFound(res, `Partido ${params.id} no encontrado`);
    sendJson(res, 200, match);
  });

  // GET /api/leagues
  router.get("/api/leagues", async (_req, res) => {
    sendJson(res, 200, await dataProvider.getLeagues());
  });

  // GET /api/teams?leagueId=epl
  router.get("/api/teams", async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const leagueId = url.searchParams.get("leagueId") || undefined;
    sendJson(res, 200, await dataProvider.getTeams(leagueId));
  });

  // GET /api/teams/:id/form  => forma reciente del equipo (W/D/L).
  router.get("/api/teams/:id/form", async (req, res, params) => {
    const url = new URL(req.url, "http://localhost");
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
    const form = await dataProvider.getRecentForm(
      params.id,
      Number.isFinite(limit) ? limit : undefined,
    );
    if (!Array.isArray(form) || form.length === 0) {
      return sendNotFound(res, `Sin forma reciente para el equipo ${params.id}`);
    }
    sendJson(res, 200, { teamId: params.id, form });
  });

  // GET /api/predictions/:id  => pronostico informativo de un partido.
  // Resuelve el partido, su forma y h2h via el provider y llama al motor puro.
  router.get("/api/predictions/:id", async (req, res, params) => {
    const match = await dataProvider.getMatch(params.id);
    if (!match) return sendNotFound(res, `Partido ${params.id} no encontrado`);

    const homeForm = await dataProvider.getRecentForm(match.homeTeamId);
    const awayForm = await dataProvider.getRecentForm(match.awayTeamId);
    const h2h = await dataProvider.getHeadToHead(match.homeTeamId, match.awayTeamId);

    const prediction = predictMatch(match, { homeForm, awayForm, h2h });

    sendJson(res, 200, {
      matchId: match.id,
      match,
      inputs: { homeForm, awayForm, h2h },
      ...prediction,
    });
  });

  return router;
}

/**
 * Crea el servidor HTTP.
 * @param {{ dataProvider: import("./data/dataProvider.mjs").DataProvider, router?: Router }} options
 * @returns {import("node:http").Server}
 */
export function createHttpServer({ dataProvider, router } = {}) {
  if (!dataProvider) {
    throw new Error("createHttpServer requiere un dataProvider");
  }

  const appRouter = router || new Router();
  registerRoutes(appRouter, dataProvider);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://localhost");
      const pathname = url.pathname;

      if (pathname.startsWith("/api/")) {
        const handled = await appRouter.handle(req, res, pathname);
        if (!handled) {
          sendNotFound(res, `Ruta de API no encontrada: ${pathname}`);
        }
        return;
      }

      await serveStatic(req, res, pathname);
    } catch (err) {
      // Evitar doble escritura si ya se enviaron cabeceras.
      if (!res.headersSent) {
        sendServerError(res, "Ocurrio un error procesando la peticion");
      } else {
        res.end();
      }
    }
  });

  // Exponer el router para que otras features anadan rutas si lo necesitan.
  server.router = appRouter;
  return server;
}

export default createHttpServer;
