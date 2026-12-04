/**
 * @file dataProvider.mjs
 * Interfaz (contrato) que debe cumplir cualquier proveedor de datos, sea
 * simulado (MockDataProvider) o real (una futura implementacion sobre
 * API-Football, SportMonks, etc.).
 *
 * El resto de la aplicacion (router, motor de prediccion, motor en vivo)
 * depende UNICAMENTE de esta interfaz, nunca de los datos simulados
 * (seed.mjs). Asi se puede sustituir la fuente de datos sin tocar la logica.
 *
 * Convencion: los metodos pueden ser sincronos o devolver Promesas. Para dejar
 * la puerta abierta a una API real (asincrona) se recomienda consumirlos con
 * `await`; MockDataProvider los implementa de forma sincrona y determinista.
 */

/**
 * @typedef {Object} League
 * @property {string} id            Identificador unico de la liga (p.ej. "epl").
 * @property {string} name          Nombre legible (p.ej. "Premier League").
 * @property {string} country       Pais o region.
 * @property {"europa"|"sudamerica"} region  Region a la que pertenece.
 */

/**
 * @typedef {Object} Team
 * @property {string} id        Identificador unico del equipo.
 * @property {string} name      Nombre del equipo.
 * @property {string} leagueId  Liga a la que pertenece.
 */

/**
 * @typedef {Object} Score
 * @property {number|null} home  Goles del local (null si aun no empieza).
 * @property {number|null} away  Goles del visitante (null si aun no empieza).
 */

/**
 * @typedef {Object} Match
 * @property {string} id            Identificador unico del partido.
 * @property {string} leagueId      Liga del partido.
 * @property {string} homeTeamId    Equipo local.
 * @property {string} awayTeamId    Equipo visitante.
 * @property {string} kickoff       Fecha/hora ISO 8601 del inicio.
 * @property {"upcoming"|"live"|"finished"} status  Estado del partido.
 * @property {Score} score          Marcador actual.
 * @property {number} [minute]      Minuto de juego (solo si status === "live").
 */

/**
 * @typedef {"W"|"D"|"L"} FormResult
 * W = victoria, D = empate, L = derrota.
 */

/**
 * @typedef {Object} HeadToHead
 * @property {number} played      Partidos jugados entre ambos equipos.
 * @property {number} homeWins    Victorias del primer equipo (homeTeamId).
 * @property {number} draws       Empates.
 * @property {number} awayWins    Victorias del segundo equipo (awayTeamId).
 * @property {Array<{matchId:string,homeTeamId:string,awayTeamId:string,home:number,away:number}>} results
 */

/**
 * Interfaz DataProvider.
 *
 * Cualquier implementacion debe exponer estos metodos:
 *
 *   getLeagues()                         => League[]
 *   getTeams(leagueId?)                  => Team[]   (todas si no se pasa liga)
 *   getMatches({ status, leagueId })     => Match[]  (filtros opcionales)
 *   getMatch(matchId)                    => Match | null
 *   getRecentForm(teamId, limit?)        => FormResult[]  (mas reciente primero)
 *   getHeadToHead(homeTeamId, awayTeamId)=> HeadToHead
 *
 * Esta clase base documenta el contrato y lanza si no se sobreescribe, para
 * detectar implementaciones incompletas durante el desarrollo.
 */
export class DataProvider {
  /** @returns {League[]} */
  getLeagues() {
    throw new Error("DataProvider.getLeagues() no implementado");
  }

  /**
   * @param {string} [leagueId]
   * @returns {Team[]}
   */
  getTeams(leagueId) {
    throw new Error("DataProvider.getTeams() no implementado");
  }

  /**
   * @param {{status?: Match["status"], leagueId?: string}} [filters]
   * @returns {Match[]}
   */
  getMatches(filters) {
    throw new Error("DataProvider.getMatches() no implementado");
  }

  /**
   * @param {string} matchId
   * @returns {Match | null}
   */
  getMatch(matchId) {
    throw new Error("DataProvider.getMatch() no implementado");
  }

  /**
   * @param {string} teamId
   * @param {number} [limit]
   * @returns {FormResult[]}
   */
  getRecentForm(teamId, limit) {
    throw new Error("DataProvider.getRecentForm() no implementado");
  }

  /**
   * @param {string} homeTeamId
   * @param {string} awayTeamId
   * @returns {HeadToHead}
   */
  getHeadToHead(homeTeamId, awayTeamId) {
    throw new Error("DataProvider.getHeadToHead() no implementado");
  }

  /**
   * OPCIONAL. Refleja el estado en vivo de un partido (minuto, marcador,
   * estado) para que las consultas REST no diverjan del motor en vivo. El motor
   * la invoca si existe; una implementacion que no mantenga estado en vivo
   * (p.ej. una API real que ya expone el estado real) puede no definirla.
   *
   * @param {string} matchId
   * @param {{minute?:number, score?:Score, status?:Match["status"]}} patch
   * @returns {Match | null | Promise<Match | null>}
   */
  updateLiveMatch(matchId, patch) {
    throw new Error("DataProvider.updateLiveMatch() no implementado");
  }
}

export default DataProvider;
