/**
 * @file liveEngine.mjs
 * Motor de "movimientos en vivo" de los partidos simulados. Toma los partidos
 * en estado 'live' del DataProvider y, mediante un setInterval, genera eventos
 * ficticios (avance de minuto, goles ocasionales, tarjetas, tiros) que emite a
 * todos los clientes por WebSocket:
 *
 *   { type:"live:update", matchId, minute, score:{home,away}, event:{...} }
 *
 * Los datos son DEMO: no representan partidos reales. La generacion de eventos
 * esta encapsulada en una funcion PURA (nextLiveEvent) para poder testearla sin
 * temporizadores ni efectos secundarios. El intervalo se detiene limpiamente al
 * cerrar el servidor.
 */

/** Minuto en el que un partido en vivo se considera terminado. */
export const FULL_TIME_MINUTE = 90;
/** Cuantos minutos de juego avanza cada tick del intervalo. */
export const MINUTES_PER_TICK = 1;
/**
 * Cuantos ticks permanece un partido en 'finished' (mostrando el marcador
 * final) antes de reciclarse a un nuevo partido en vivo (minuto 0, 0-0). Asi la
 * demo "en vivo" nunca se queda muda: los partidos terminan y vuelven a
 * empezar en bucle. Con tickMs=4000 son ~8s de pausa tras el final.
 */
export const FINISHED_LINGER_TICKS = 2;

/**
 * Generador pseudo-aleatorio determinista (mulberry32). Permite semilla para
 * que los tests sean reproducibles. Devuelve floats en [0, 1).
 * @param {number} seed
 * @returns {() => number}
 */
export function createRng(seed = 1) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Calcula el siguiente estado de un partido en vivo y el evento ocurrido en ese
 * minuto. Funcion PURA: no muta la entrada ni usa estado global; la aleatoriedad
 * se inyecta mediante `rng` (por defecto Math.random).
 *
 * @param {{ matchId:string, minute:number, score:{home:number,away:number}, status?:string }} state
 * @param {() => number} [rng] Fuente de aleatoriedad en [0,1).
 * @returns {{ state: typeof state, event: {kind:string, team:("home"|"away"|null), minute:number, text:string} }}
 */
export function nextLiveEvent(state, rng = Math.random) {
  const minute = Math.min(state.minute + MINUTES_PER_TICK, FULL_TIME_MINUTE);
  const score = { home: state.score.home, away: state.score.away };

  // El partido ya estaba en el minuto final: marcar como terminado.
  if (state.minute >= FULL_TIME_MINUTE) {
    return {
      state: { ...state, minute: FULL_TIME_MINUTE, score, status: "finished" },
      event: { kind: "fulltime", team: null, minute: FULL_TIME_MINUTE, text: "Final del partido" },
    };
  }

  const roll = rng();
  const team = rng() < 0.5 ? "home" : "away";

  let event;
  if (roll < 0.08) {
    // Gol.
    score[team] += 1;
    event = {
      kind: "goal",
      team,
      minute,
      text: `Gol del equipo ${team === "home" ? "local" : "visitante"} (min ${minute})`,
    };
  } else if (roll < 0.14) {
    // Tarjeta.
    event = {
      kind: "card",
      team,
      minute,
      text: `Tarjeta para el equipo ${team === "home" ? "local" : "visitante"} (min ${minute})`,
    };
  } else if (roll < 0.34) {
    // Tiro a puerta.
    event = {
      kind: "shot",
      team,
      minute,
      text: `Tiro del equipo ${team === "home" ? "local" : "visitante"} (min ${minute})`,
    };
  } else {
    // Nada relevante en este minuto.
    event = { kind: "none", team: null, minute, text: `Minuto ${minute}` };
  }

  const status = minute >= FULL_TIME_MINUTE ? "finished" : "live";
  return { state: { ...state, minute, score, status }, event };
}

/**
 * Crea y arranca el motor en vivo. Lee los partidos 'live' del provider, y cada
 * `tickMs` genera un evento por partido activo y lo difunde por el wsServer.
 *
 * @param {object} opts
 * @param {import("../data/dataProvider.mjs").DataProvider} opts.dataProvider
 * @param {ReturnType<import("../wsServer.mjs").createWebSocketServer>} opts.wsServer
 * @param {number} [opts.tickMs=4000] Periodo del intervalo en ms.
 * @param {() => number} [opts.rng] Fuente de aleatoriedad (para tests).
 * @param {boolean} [opts.autoStart=true]
 * @returns {{ start:()=>void, stop:()=>void, tick:()=>Array<object>, getStates:()=>object[], ready:Promise<void>, isSeeded:()=>boolean }}
 *
 * Diseno sostenible: los partidos que llegan al minuto final (fulltime) no
 * paran el ticker; tras FINISHED_LINGER_TICKS ticks se reinician a un nuevo
 * partido en vivo (minuto 0, 0-0), de modo que la demo "en vivo" nunca se queda
 * muda. El estado de cada partido se refleja en el provider (updateLiveMatch,
 * si existe) para que el REST no diverja del ticker.
 */
export function createLiveEngine({ dataProvider, wsServer, tickMs = 4000, rng = Math.random, autoStart = true }) {
  /** @type {Map<string, {matchId:string, minute:number, score:{home:number,away:number}, status:string, lingerTicks:number}>} */
  const states = new Map();
  /** Marca cuando la siembra inicial (asincrona) ya termino. */
  let seeded = false;
  let timer = null;

  /**
   * Siembra el estado interno a partir de los partidos 'live' del provider.
   * El provider puede ser sincrono o asincrono (una API real); por eso usamos
   * `await`. MockDataProvider resuelve de inmediato.
   */
  async function seed() {
    const liveMatches = await dataProvider.getMatches({ status: "live" });
    for (const m of liveMatches) {
      states.set(m.id, {
        matchId: m.id,
        minute: typeof m.minute === "number" ? m.minute : 0,
        score: { home: m.score?.home ?? 0, away: m.score?.away ?? 0 },
        status: "live",
        lingerTicks: 0,
      });
    }
    seeded = true;
  }

  /**
   * Refleja el estado en vivo de un partido en el provider para que el REST
   * (/api/matches?status=live y /api/matches/:id) no diverja del ticker. Si el
   * provider no soporta la actualizacion, se ignora silenciosamente (opcional
   * en el contrato). Puede ser sincrono o asincrono.
   */
  function syncToProvider(state) {
    if (typeof dataProvider.updateLiveMatch !== "function") return;
    try {
      const result = dataProvider.updateLiveMatch(state.matchId, {
        minute: state.minute,
        score: { ...state.score },
        status: state.status,
      });
      // Si devuelve una promesa, no la esperamos (best-effort) pero evitamos
      // un rechazo no manejado.
      if (result && typeof result.then === "function") result.catch(() => {});
    } catch {
      /* el REST seguira mostrando el ultimo estado conocido */
    }
  }

  /**
   * Ejecuta un tick: avanza cada partido, difunde su actualizacion y recicla
   * los partidos terminados para que la demo en vivo nunca se quede muda.
   */
  function tick() {
    const updates = [];
    for (const [matchId, state] of states) {
      // Partido terminado: esperar unos ticks mostrando el marcador final y
      // luego reiniciarlo como un nuevo partido en vivo (minuto 0, 0-0).
      if (state.status === "finished") {
        if (state.lingerTicks > 0) {
          state.lingerTicks -= 1;
          continue;
        }
        const restarted = {
          matchId,
          minute: 0,
          score: { home: 0, away: 0 },
          status: "live",
          lingerTicks: 0,
        };
        states.set(matchId, restarted);
        syncToProvider(restarted);

        const kickoff = {
          type: "live:update",
          matchId,
          minute: 0,
          score: { home: 0, away: 0 },
          event: { kind: "kickoff", team: null, minute: 0, text: "Comienza un nuevo partido" },
        };
        updates.push(kickoff);
        wsServer.broadcast(kickoff);
        continue;
      }

      const { state: nextState, event } = nextLiveEvent(state, rng);
      const merged = { ...nextState };
      const justFinished = merged.status === "finished";
      // Al terminar, arrancar el contador de permanencia antes de reciclar.
      merged.lingerTicks = justFinished ? FINISHED_LINGER_TICKS : 0;
      states.set(matchId, merged);
      syncToProvider(merged);

      // Al cruzar el minuto final, el evento del tick es el pitido final, no un
      // lance mas; asi el cliente sabe que el partido termino.
      const outEvent = justFinished
        ? { kind: "fulltime", team: null, minute: nextState.minute, text: "Final del partido" }
        : event;

      const update = {
        type: "live:update",
        matchId,
        minute: nextState.minute,
        score: nextState.score,
        event: outEvent,
      };
      updates.push(update);
      wsServer.broadcast(update);
    }
    return updates;
  }

  function start() {
    if (timer) return;
    timer = setInterval(tick, tickMs);
    // No mantener vivo el proceso solo por este intervalo (importante en tests).
    if (typeof timer.unref === "function") timer.unref();
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  // Siembra asincrona; arranca el intervalo cuando el estado esta listo.
  const ready = seed().then(() => {
    if (autoStart) start();
  });

  return {
    start,
    stop,
    tick,
    ready,
    isSeeded: () => seeded,
    getStates: () =>
      Array.from(states.values()).map((s) => ({
        matchId: s.matchId,
        minute: s.minute,
        score: { ...s.score },
        status: s.status,
      })),
  };
}

export default createLiveEngine;
