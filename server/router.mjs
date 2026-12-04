/**
 * @file router.mjs
 * Router minimo basado en metodo + path, con soporte de parametros simples
 * (p.ej. "/api/predictions/:id"). Sin dependencias externas.
 *
 * Uso:
 *   const router = new Router();
 *   router.get("/api/matches", (req, res) => sendJson(res, 200, data));
 *   router.get("/api/predictions/:id", (req, res, params) => { params.id ... });
 *   const handled = await router.handle(req, res);  // true si hubo match
 */

/** Envia una respuesta JSON con el status indicado. */
export function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

/** Responde 404 en formato JSON (para rutas /api desconocidas). */
export function sendNotFound(res, message = "Recurso no encontrado") {
  sendJson(res, 404, { error: "not_found", message });
}

/** Responde 500 en formato JSON. */
export function sendServerError(res, message = "Error interno del servidor") {
  sendJson(res, 500, { error: "internal_error", message });
}

/**
 * Convierte un patron de ruta ("/api/predictions/:id") en una expresion
 * regular con grupos nombrados para extraer parametros.
 */
function compilePattern(pattern) {
  const paramNames = [];
  const regexSource = pattern
    .split("/")
    .map((segment) => {
      if (segment.startsWith(":")) {
        paramNames.push(segment.slice(1));
        return "([^/]+)";
      }
      // Escapar caracteres especiales de regex en segmentos literales.
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { regex: new RegExp(`^${regexSource}/?$`), paramNames };
}

export class Router {
  constructor() {
    /** @type {Array<{method:string, regex:RegExp, paramNames:string[], handler:Function}>} */
    this._routes = [];
  }

  /**
   * Registra una ruta.
   * @param {string} method  Metodo HTTP ("GET", "POST", ...).
   * @param {string} pattern Patron de ruta con parametros opcionales ":name".
   * @param {(req, res, params:Record<string,string>) => any} handler
   */
  add(method, pattern, handler) {
    const { regex, paramNames } = compilePattern(pattern);
    this._routes.push({ method: method.toUpperCase(), regex, paramNames, handler });
    return this;
  }

  get(pattern, handler) {
    return this.add("GET", pattern, handler);
  }

  post(pattern, handler) {
    return this.add("POST", pattern, handler);
  }

  /**
   * Intenta despachar la peticion. Devuelve true si alguna ruta coincidio
   * (y por tanto ya se respondio o se respondera), false en caso contrario.
   * @param {import("node:http").IncomingMessage} req
   * @param {import("node:http").ServerResponse} res
   * @param {string} pathname  Ruta sin query string.
   * @returns {Promise<boolean>}
   */
  async handle(req, res, pathname) {
    const method = (req.method || "GET").toUpperCase();
    for (const route of this._routes) {
      if (route.method !== method) continue;
      const match = route.regex.exec(pathname);
      if (!match) continue;

      const params = {};
      route.paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(match[i + 1]);
      });

      await route.handler(req, res, params);
      return true;
    }
    return false;
  }
}

export default Router;
