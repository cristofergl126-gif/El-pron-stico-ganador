# Azul Profundo · Analizador informativo de fútbol

Aplicación web para **investigar y analizar** partidos de fútbol de las
principales **ligas europeas y sudamericanas**. Ofrece datos, pronósticos
estadísticos sencillos, un ticker de movimientos en vivo y un chat recreativo
compartido en tiempo real.

> ⚠️ **Aviso importante.** Esta herramienta es **informativa y recreativa**.
> **No es una casa de apuestas**, no gestiona dinero y no acepta apuestas. Los
> datos son **simulados (demo)** y los pronósticos usan un modelo estadístico
> sencillo: son orientativos, **no garantizan resultados ni evitan pérdidas**.
> Juega siempre con responsabilidad y apuesta solo lo que puedas permitirte
> perder.

## Qué incluye

- **Pronósticos informativos** con probabilidades de victoria local, empate y
  victoria visitante, una recomendación y su nivel de confianza.
- **Modelo estadístico sencillo** basado en tres factores explicables: forma
  reciente de cada equipo, historial directo (head-to-head) y la ventaja de
  jugar como local.
- **Movimientos en vivo** de los partidos en curso, actualizados en tiempo real
  vía WebSocket.
- **Chat compartido sin registro**: cualquiera que abra el enlace entra con un
  apodo (sin contraseña) y conversa con el resto en tiempo real.
- **Ligas cubiertas:** Premier League, LaLiga, Serie A, Bundesliga, Ligue 1
  (Europa) y Brasileirao y Liga Profesional Argentina (Sudamérica).

## Requisitos

- **Node.js 22** o superior. Nada más.
- **No hay que instalar paquetes.** El proyecto tiene **cero dependencias**
  (backend con la librería estándar de Node y frontend vanilla). Esto es
  intencional, en parte porque el registro npm está restringido en este
  entorno. **No ejecutes `npm install`**: no es necesario y no haría nada útil.

## Arranque local

```bash
# Desde la raíz del proyecto
npm start
# equivalente a:
node server/index.mjs
```

Luego abre en el navegador:

```
http://localhost:3000
```

El puerto es configurable con la variable de entorno `PORT`:

```bash
PORT=8080 npm start   # servirá en http://localhost:8080
```

Un **único servidor** sirve la API REST, los archivos estáticos (`public/`) y
el WebSocket en el mismo puerto, así que no hace falta configurar CORS ni
levantar un segundo proceso.

### Varias personas en el chat

Para que varias personas entren al chat recreativo, comparte con ellas el
enlace del servidor (por ejemplo, tu IP o dominio en la red local o pública,
`http://TU_IP:3000`). Cada quien entra con su apodo, sin registro. Al abrir dos
pestañas verás que los mensajes aparecen en ambas en tiempo real.

## Comandos

| Comando         | Descripción                                                        |
| --------------- | ------------------------------------------------------------------ |
| `npm start`     | Arranca el servidor (`node server/index.mjs`).                     |
| `npm run dev`   | Igual que `start` pero recarga al cambiar archivos (`--watch`).    |
| `npm test`      | Ejecuta la batería de pruebas (`node --test` sobre `server/`).     |
| `npm run build` | No-op: no se requiere build, el JS se sirve tal cual.              |

## API REST

Todas las respuestas son JSON. Un id inexistente devuelve `404` con JSON.

| Método y ruta               | Descripción                                             |
| --------------------------- | ------------------------------------------------------- |
| `GET /api/leagues`          | Lista de ligas.                                         |
| `GET /api/teams`            | Lista de equipos (`?leagueId=` para filtrar).           |
| `GET /api/matches`          | Partidos (`?status=upcoming\|live\|finished`, `?leagueId=`). |
| `GET /api/matches/:id`      | Detalle de un partido.                                  |
| `GET /api/teams/:id/form`   | Forma reciente de un equipo (W/D/L).                    |
| `GET /api/predictions/:id`  | Pronóstico de un partido: probabilidades, recomendación y factores. |

El WebSocket vive en el mismo host y puerto. El cliente envía
`{type:"chat:join", nick}` y `{type:"chat:message", text}`; el servidor emite
`chat:message`, `chat:system`, `chat:history` y `live:update`.

## Estructura de carpetas

```
.
├── package.json              # Scripts y metadatos. Sin dependencias.
├── README.md
├── public/                   # Frontend estático (vanilla), servido por el backend.
│   ├── index.html            # UI en español, tema azul y negro.
│   ├── styles.css            # Estilos (sin frameworks).
│   └── app.js                # Lógica: fetch a la API + WebSocket nativo.
└── server/                   # Backend Node (ES Modules, cero dependencias).
    ├── index.mjs             # Punto de entrada: HTTP + WebSocket en un puerto.
    ├── httpServer.mjs        # Servidor HTTP: estáticos + rutas /api/*.
    ├── router.mjs            # Router mínimo con parámetros (:id).
    ├── wsServer.mjs          # Servidor WebSocket RFC6455 hecho a mano.
    ├── data/
    │   ├── dataProvider.mjs  # Interfaz DataProvider (contrato de datos).
    │   ├── mockDataProvider.mjs  # Implementación con datos demo.
    │   └── seed.mjs          # Datos simulados (ligas, equipos, partidos).
    ├── prediction/
    │   └── predictionEngine.mjs  # Modelo estadístico puro (sin IO).
    ├── live/
    │   └── liveEngine.mjs    # Generador de movimientos en vivo.
    └── chat/
        └── chatHub.mjs       # Hub del chat compartido.
```

Los tests (`*.test.mjs`) viven junto al código que prueban dentro de `server/`.

## Conectar una API real

Los datos actuales son **simulados** (`server/data/seed.mjs`). Toda la
aplicación depende de la **interfaz `DataProvider`** definida en
`server/data/dataProvider.mjs`, no de los datos concretos. Para usar datos
reales (por ejemplo [API-Football](https://www.api-football.com/) o
[SportMonks](https://www.sportmonks.com/)):

1. Crea una nueva implementación, p. ej. `server/data/apiFootballProvider.mjs`,
   que cumpla el mismo contrato que `DataProvider`:
   `getLeagues()`, `getTeams(leagueId?)`, `getMatches({status, leagueId})`,
   `getMatch(id)`, `getRecentForm(teamId, limit?)` y
   `getHeadToHead(homeTeamId, awayTeamId)`.
2. En `server/index.mjs`, sustituye
   `const dataProvider = new MockDataProvider();`
   por tu nueva implementación.

No hay que tocar el motor de pronóstico, las rutas, el WebSocket ni el
frontend: todo seguirá funcionando mientras tu proveedor respete la interfaz.
Las rutas REST y el motor en vivo ya consumen el provider con `await`, así que
tu implementación puede devolver **valores síncronos o Promesas**
indistintamente: una API real asíncrona (peticiones HTTP) encaja sin reescribir
esas capas. `MockDataProvider` es síncrono; `await` sobre un valor no-promesa
lo resuelve igual.

Opcionalmente, si tu proveedor mantiene estado en vivo propio, puede
implementar `updateLiveMatch(matchId, patch)`: el motor en vivo la invoca (si
existe) para que las consultas REST reflejen el minuto/marcador en curso y no
diverjan del ticker. Un proveedor que ya exponga el estado real no necesita
definirla.
