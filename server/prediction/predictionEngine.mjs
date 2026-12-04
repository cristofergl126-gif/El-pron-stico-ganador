/**
 * @file predictionEngine.mjs
 * Motor de prediccion estadistico SENCILLO e INFORMATIVO.
 *
 * IMPORTANTE (tono de producto): esta aplicacion NO es una casa de apuestas.
 * El modelo es deliberadamente simple y orientativo: combina senales publicas
 * y faciles de explicar (forma reciente, historial head-to-head y la ventaja
 * de jugar como local) para dar una referencia. Los pronosticos son
 * informativos y NO garantizan resultados. Sirven para investigar, no para
 * asegurar ganancias ni evitar perdidas.
 *
 * Todas las funciones de este modulo son PURAS: no hacen IO, no leen archivos
 * ni red, no dependen de la hora. Reciben los datos ya resueltos por el
 * DataProvider y devuelven objetos nuevos. Esto las hace triviales de testear
 * de forma aislada.
 *
 * Los PESOS del modelo son constantes nombradas y configurables: ajustarlos
 * cambia el peso relativo de cada factor sin tocar la logica.
 */

/* ------------------------------------------------------------------------- *
 * Pesos y constantes del modelo (configurables).
 * ------------------------------------------------------------------------- */

/** Puntos por resultado al calcular la forma reciente. */
export const FORM_POINTS = Object.freeze({ W: 3, D: 1, L: 0 });

/**
 * Peso relativo de cada factor en el puntaje de "fuerza" de un lado.
 * No necesitan sumar 1: lo que importa es su proporcion relativa.
 */
export const WEIGHTS = Object.freeze({
  form: 1.0, // forma reciente de cada equipo
  headToHead: 0.6, // historial directo entre ambos
  homeAdvantage: 0.5, // bonificacion fija por jugar en casa
});

/**
 * Parte de la probabilidad reservada al empate. El resto (1 - DRAW_BASE) se
 * reparte entre local y visitante segun su fuerza relativa. Es un modelo
 * sencillo; un modelo real estimaria el empate de forma mas fina.
 */
export const DRAW_BASE = 0.26;

/**
 * Umbrales sobre la diferencia |probHome - probAway| para traducir la ventaja
 * en un nivel de confianza legible. Por debajo de CONFIDENCE_MIN la
 * recomendacion es "none" (demasiado parejo para sugerir un lado).
 */
export const CONFIDENCE_MIN = 0.08; // por debajo => sin recomendacion clara
export const CONFIDENCE_MEDIUM = 0.16; // a partir de aqui => media
export const CONFIDENCE_HIGH = 0.3; // a partir de aqui => alta

/* ------------------------------------------------------------------------- *
 * Funciones puras auxiliares.
 * ------------------------------------------------------------------------- */

/**
 * Puntaje de forma reciente a partir de resultados W/D/L. Los partidos mas
 * recientes (primeros en el array, por convencion del DataProvider) pesan mas.
 * Se normaliza al rango [0, 1] dividiendo por el maximo posible.
 *
 * @param {Array<"W"|"D"|"L">} [results=[]] Resultados, mas reciente primero.
 * @returns {number} Puntaje normalizado en [0, 1]. 0.5 si no hay datos.
 */
export function formScore(results = []) {
  if (!Array.isArray(results) || results.length === 0) return 0.5;

  let weighted = 0;
  let maxWeighted = 0;
  results.forEach((r, i) => {
    // El indice 0 es el mas reciente => mayor peso. Peso lineal decreciente.
    const recencyWeight = results.length - i;
    const points = FORM_POINTS[r] ?? 0;
    weighted += points * recencyWeight;
    maxWeighted += FORM_POINTS.W * recencyWeight;
  });

  if (maxWeighted === 0) return 0.5;
  return weighted / maxWeighted;
}

/**
 * Puntaje head-to-head desde la perspectiva del equipo local, en [0, 1].
 * 0.5 significa historial parejo o sin datos. Mayor que 0.5 favorece al local.
 *
 * @param {{played?:number, homeWins?:number, draws?:number, awayWins?:number}} [h2h]
 *   Historial orientado: homeWins = victorias del local, awayWins = del visitante.
 * @returns {number} Puntaje normalizado en [0, 1].
 */
export function headToHeadScore(h2h) {
  if (!h2h || !h2h.played) return 0.5;
  const homeWins = h2h.homeWins ?? 0;
  const draws = h2h.draws ?? 0;
  const awayWins = h2h.awayWins ?? 0;
  const total = homeWins + draws + awayWins;
  if (total === 0) return 0.5;
  // Los empates cuentan como medio punto para ambos lados.
  return (homeWins + draws * 0.5) / total;
}

/** Limita un valor al rango [min, max]. */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Traduce la diferencia de probabilidad entre el lado favorito y el otro en un
 * nivel de confianza legible.
 * @param {number} edge  Diferencia absoluta |probHome - probAway|.
 * @returns {"alta"|"media"|"baja"}
 */
function confidenceFromEdge(edge) {
  if (edge >= CONFIDENCE_HIGH) return "alta";
  if (edge >= CONFIDENCE_MEDIUM) return "media";
  return "baja";
}

/* ------------------------------------------------------------------------- *
 * Funcion principal.
 * ------------------------------------------------------------------------- */

/**
 * Calcula el pronostico informativo de un partido.
 *
 * Funcion pura: no hace IO. Recibe el partido y los datos ya resueltos
 * (forma de ambos equipos y head-to-head orientado al local). Degrada con
 * elegancia ante datos faltantes (devuelve probabilidades razonables, nunca
 * lanza por entradas vacias).
 *
 * @param {{homeTeamId?:string, awayTeamId?:string}} [match] Partido (opcional).
 * @param {{
 *   homeForm?: Array<"W"|"D"|"L">,
 *   awayForm?: Array<"W"|"D"|"L">,
 *   h2h?: {played?:number, homeWins?:number, draws?:number, awayWins?:number}
 * }} [data]
 * @returns {{
 *   probHome:number, probDraw:number, probAway:number,
 *   recommendation:{team:"home"|"away"|"none", confidence:"alta"|"media"|"baja"},
 *   factors:object
 * }}
 */
export function predictMatch(match = {}, data = {}) {
  const { homeForm = [], awayForm = [], h2h = null } = data || {};

  // 1. Senales normalizadas en [0, 1] para cada lado.
  const homeFormScore = formScore(homeForm);
  const awayFormScore = formScore(awayForm);
  const h2hHomeScore = headToHeadScore(h2h);
  const h2hAwayScore = 1 - h2hHomeScore;

  // 2. Fuerza ponderada de cada lado. El local suma la ventaja de localia.
  const homeStrength =
    WEIGHTS.form * homeFormScore +
    WEIGHTS.headToHead * h2hHomeScore +
    WEIGHTS.homeAdvantage;
  const awayStrength =
    WEIGHTS.form * awayFormScore + WEIGHTS.headToHead * h2hAwayScore;

  // 3. Repartir la probabilidad no reservada al empate entre ambos lados
  //    segun su fuerza relativa.
  const totalStrength = homeStrength + awayStrength;
  const homeShare = totalStrength > 0 ? homeStrength / totalStrength : 0.5;

  const nonDraw = 1 - DRAW_BASE;
  let probHome = nonDraw * homeShare;
  let probAway = nonDraw * (1 - homeShare);
  let probDraw = DRAW_BASE;

  // 4. Normalizar por seguridad (deben sumar exactamente 1.0).
  const sum = probHome + probDraw + probAway;
  probHome /= sum;
  probDraw /= sum;
  probAway /= sum;

  // 5. Recomendacion informativa segun la ventaja entre local y visitante.
  const edge = Math.abs(probHome - probAway);
  let team = "none";
  let confidence = "baja";
  if (edge >= CONFIDENCE_MIN) {
    team = probHome >= probAway ? "home" : "away";
    confidence = confidenceFromEdge(edge);
  }

  return {
    probHome: clamp(probHome, 0, 1),
    probDraw: clamp(probDraw, 0, 1),
    probAway: clamp(probAway, 0, 1),
    recommendation: { team, confidence },
    factors: {
      homeFormScore,
      awayFormScore,
      h2hHomeScore,
      h2hAwayScore,
      homeAdvantage: WEIGHTS.homeAdvantage,
      homeStrength,
      awayStrength,
      edge,
      weights: { ...WEIGHTS },
      note: "Modelo sencillo e informativo. Los pronosticos no garantizan resultados.",
    },
  };
}

export default predictMatch;
