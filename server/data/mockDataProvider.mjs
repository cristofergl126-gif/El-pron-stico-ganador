/**
 * @file mockDataProvider.mjs
 * Implementacion simulada del DataProvider que lee de seed.mjs.
 *
 * Es la unica pieza del sistema que importa seed.mjs. Para enchufar una API
 * real (API-Football / SportMonks) basta con crear otra clase que extienda
 * DataProvider y pasarla donde hoy se instancia MockDataProvider.
 *
 * Las funciones son deterministas y devuelven copias (evitamos mutaciones del
 * seed por parte de quien consume los datos).
 */

import { DataProvider } from "./dataProvider.mjs";
import {
  leagues as seedLeagues,
  teams as seedTeams,
  matches as seedMatches,
  recentForm as seedRecentForm,
  headToHead as seedHeadToHead,
} from "./seed.mjs";

/** Copia superficial segura de un objeto plano. */
function clone(value) {
  return structuredClone(value);
}

export class MockDataProvider extends DataProvider {
  /**
   * @param {object} [seed] Permite inyectar datos alternativos en los tests.
   */
  constructor(seed = {}) {
    super();
    this._leagues = seed.leagues ?? seedLeagues;
    this._teams = seed.teams ?? seedTeams;
    this._matches = seed.matches ?? seedMatches;
    this._recentForm = seed.recentForm ?? seedRecentForm;
    this._headToHead = seed.headToHead ?? seedHeadToHead;
  }

  /** @returns {import("./dataProvider.mjs").League[]} */
  getLeagues() {
    return clone(this._leagues);
  }

  /**
   * @param {string} [leagueId]
   * @returns {import("./dataProvider.mjs").Team[]}
   */
  getTeams(leagueId) {
    const list = leagueId
      ? this._teams.filter((t) => t.leagueId === leagueId)
      : this._teams;
    return clone(list);
  }

  /**
   * @param {{status?: string, leagueId?: string}} [filters]
   * @returns {import("./dataProvider.mjs").Match[]}
   */
  getMatches(filters = {}) {
    const { status, leagueId } = filters;
    let list = this._matches;
    if (status) list = list.filter((m) => m.status === status);
    if (leagueId) list = list.filter((m) => m.leagueId === leagueId);
    return clone(list);
  }

  /**
   * @param {string} matchId
   * @returns {import("./dataProvider.mjs").Match | null}
   */
  getMatch(matchId) {
    const match = this._matches.find((m) => m.id === matchId);
    return match ? clone(match) : null;
  }

  /**
   * Devuelve la forma reciente del equipo, mas reciente primero.
   * @param {string} teamId
   * @param {number} [limit=5]
   * @returns {import("./dataProvider.mjs").FormResult[]}
   */
  getRecentForm(teamId, limit = 5) {
    const form = this._recentForm[teamId] ?? [];
    return form.slice(0, limit);
  }

  /**
   * Historico entre dos equipos, orientado de modo que homeWins corresponde a
   * victorias de `homeTeamId` y awayWins a victorias de `awayTeamId`,
   * independientemente de quien jugase de local en cada partido historico.
   * @param {string} homeTeamId
   * @param {string} awayTeamId
   * @returns {import("./dataProvider.mjs").HeadToHead}
   */
  /**
   * Actualiza el estado en vivo de un partido del seed (minuto, marcador,
   * estado) para que el REST refleje lo que emite el motor en vivo y no
   * diverja. Opera sobre la copia interna (no sobre el modulo seed importado).
   * Devuelve el partido actualizado (copia) o null si no existe.
   *
   * @param {string} matchId
   * @param {{minute?:number, score?:{home:number,away:number}, status?:string}} patch
   * @returns {import("./dataProvider.mjs").Match | null}
   */
  updateLiveMatch(matchId, patch = {}) {
    const index = this._matches.findIndex((m) => m.id === matchId);
    if (index === -1) return null;

    // Clonar el array/entrada para no mutar objetos que ya entregamos por copia
    // en otras llamadas y evitar tocar el modulo seed cuando se usa por defecto.
    const current = this._matches[index];
    const updated = {
      ...current,
      ...(typeof patch.minute === "number" ? { minute: patch.minute } : {}),
      ...(patch.score ? { score: { home: patch.score.home, away: patch.score.away } } : {}),
      ...(patch.status ? { status: patch.status } : {}),
    };
    this._matches = this._matches.slice();
    this._matches[index] = updated;
    return clone(updated);
  }

  getHeadToHead(homeTeamId, awayTeamId) {
    const entry = this._headToHead.find(
      (h) =>
        (h.teamA === homeTeamId && h.teamB === awayTeamId) ||
        (h.teamA === awayTeamId && h.teamB === homeTeamId),
    );

    const base = {
      played: 0,
      homeWins: 0,
      draws: 0,
      awayWins: 0,
      results: [],
    };

    if (!entry) return base;

    for (const r of entry.results) {
      base.played += 1;
      base.results.push(clone(r));

      // Determinar ganador real del partido historico.
      let winnerTeamId = null;
      if (r.home > r.away) winnerTeamId = r.homeTeamId;
      else if (r.away > r.home) winnerTeamId = r.awayTeamId;

      if (winnerTeamId === null) base.draws += 1;
      else if (winnerTeamId === homeTeamId) base.homeWins += 1;
      else if (winnerTeamId === awayTeamId) base.awayWins += 1;
    }

    return base;
  }
}

export default MockDataProvider;
