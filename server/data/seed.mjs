/**
 * @file seed.mjs
 * Datos simulados (demo) para la aplicacion. SOLO ligas europeas y
 * sudamericanas. Este archivo es la unica fuente de datos "crudos"; solo debe
 * importarlo mockDataProvider.mjs. El resto del codigo usa el DataProvider.
 *
 * Los datos son ficticios y sirven para poblar la UI y los pronosticos.
 */

/** @type {import("./dataProvider.mjs").League[]} */
export const leagues = [
  // Europa
  { id: "epl", name: "Premier League", country: "Inglaterra", region: "europa" },
  { id: "laliga", name: "LaLiga", country: "Espana", region: "europa" },
  { id: "seriea", name: "Serie A", country: "Italia", region: "europa" },
  { id: "bundesliga", name: "Bundesliga", country: "Alemania", region: "europa" },
  { id: "ligue1", name: "Ligue 1", country: "Francia", region: "europa" },
  // Sudamerica
  { id: "brasileirao", name: "Brasileirao", country: "Brasil", region: "sudamerica" },
  { id: "ligaargentina", name: "Liga Profesional Argentina", country: "Argentina", region: "sudamerica" },
];

/** @type {import("./dataProvider.mjs").Team[]} */
export const teams = [
  // Premier League
  { id: "mancity", name: "Manchester City", leagueId: "epl" },
  { id: "arsenal", name: "Arsenal", leagueId: "epl" },
  { id: "liverpool", name: "Liverpool", leagueId: "epl" },
  { id: "chelsea", name: "Chelsea", leagueId: "epl" },
  // LaLiga
  { id: "realmadrid", name: "Real Madrid", leagueId: "laliga" },
  { id: "barcelona", name: "FC Barcelona", leagueId: "laliga" },
  { id: "atletico", name: "Atletico de Madrid", leagueId: "laliga" },
  { id: "sevilla", name: "Sevilla FC", leagueId: "laliga" },
  // Serie A
  { id: "inter", name: "Inter de Milan", leagueId: "seriea" },
  { id: "juventus", name: "Juventus", leagueId: "seriea" },
  { id: "milan", name: "AC Milan", leagueId: "seriea" },
  { id: "napoli", name: "Napoli", leagueId: "seriea" },
  // Bundesliga
  { id: "bayern", name: "Bayern Munich", leagueId: "bundesliga" },
  { id: "dortmund", name: "Borussia Dortmund", leagueId: "bundesliga" },
  { id: "leipzig", name: "RB Leipzig", leagueId: "bundesliga" },
  { id: "leverkusen", name: "Bayer Leverkusen", leagueId: "bundesliga" },
  // Ligue 1
  { id: "psg", name: "Paris Saint-Germain", leagueId: "ligue1" },
  { id: "marsella", name: "Olympique de Marsella", leagueId: "ligue1" },
  { id: "monaco", name: "AS Monaco", leagueId: "ligue1" },
  { id: "lyon", name: "Olympique de Lyon", leagueId: "ligue1" },
  // Brasileirao
  { id: "flamengo", name: "Flamengo", leagueId: "brasileirao" },
  { id: "palmeiras", name: "Palmeiras", leagueId: "brasileirao" },
  { id: "corinthians", name: "Corinthians", leagueId: "brasileirao" },
  { id: "saopaulo", name: "Sao Paulo", leagueId: "brasileirao" },
  // Liga Argentina
  { id: "riverplate", name: "River Plate", leagueId: "ligaargentina" },
  { id: "boca", name: "Boca Juniors", leagueId: "ligaargentina" },
  { id: "racing", name: "Racing Club", leagueId: "ligaargentina" },
  { id: "independiente", name: "Independiente", leagueId: "ligaargentina" },
];

/**
 * Forma reciente por equipo (mas reciente primero). Valores W/D/L.
 * @type {Record<string, import("./dataProvider.mjs").FormResult[]>}
 */
export const recentForm = {
  mancity: ["W", "W", "W", "D", "W"],
  arsenal: ["W", "D", "W", "W", "L"],
  liverpool: ["W", "W", "D", "L", "W"],
  chelsea: ["L", "D", "W", "D", "L"],
  realmadrid: ["W", "W", "W", "W", "D"],
  barcelona: ["W", "L", "W", "W", "D"],
  atletico: ["D", "W", "D", "W", "L"],
  sevilla: ["L", "L", "D", "W", "L"],
  inter: ["W", "W", "D", "W", "W"],
  juventus: ["D", "W", "W", "D", "D"],
  milan: ["W", "L", "W", "D", "W"],
  napoli: ["L", "D", "D", "W", "L"],
  bayern: ["W", "W", "W", "L", "W"],
  dortmund: ["W", "D", "L", "W", "D"],
  leipzig: ["D", "W", "W", "L", "W"],
  leverkusen: ["W", "W", "D", "W", "W"],
  psg: ["W", "W", "D", "W", "L"],
  marsella: ["D", "L", "W", "D", "W"],
  monaco: ["W", "D", "W", "L", "D"],
  lyon: ["L", "L", "D", "W", "L"],
  flamengo: ["W", "W", "D", "W", "D"],
  palmeiras: ["W", "D", "W", "W", "L"],
  corinthians: ["L", "D", "L", "W", "D"],
  saopaulo: ["D", "W", "L", "D", "W"],
  riverplate: ["W", "W", "W", "D", "L"],
  boca: ["D", "W", "D", "L", "W"],
  racing: ["W", "L", "D", "W", "D"],
  independiente: ["L", "D", "W", "L", "L"],
};

/**
 * Partidos simulados. Mezcla de estados: upcoming, live y finished.
 * @type {import("./dataProvider.mjs").Match[]}
 */
export const matches = [
  // Upcoming
  {
    id: "m-epl-001",
    leagueId: "epl",
    homeTeamId: "mancity",
    awayTeamId: "chelsea",
    kickoff: "2025-01-18T15:00:00.000Z",
    status: "upcoming",
    score: { home: null, away: null },
  },
  {
    id: "m-laliga-001",
    leagueId: "laliga",
    homeTeamId: "realmadrid",
    awayTeamId: "barcelona",
    kickoff: "2025-01-19T20:00:00.000Z",
    status: "upcoming",
    score: { home: null, away: null },
  },
  {
    id: "m-bundesliga-001",
    leagueId: "bundesliga",
    homeTeamId: "bayern",
    awayTeamId: "dortmund",
    kickoff: "2025-01-18T17:30:00.000Z",
    status: "upcoming",
    score: { home: null, away: null },
  },
  {
    id: "m-brasileirao-001",
    leagueId: "brasileirao",
    homeTeamId: "flamengo",
    awayTeamId: "palmeiras",
    kickoff: "2025-01-20T22:00:00.000Z",
    status: "upcoming",
    score: { home: null, away: null },
  },
  {
    id: "m-ligaargentina-001",
    leagueId: "ligaargentina",
    homeTeamId: "boca",
    awayTeamId: "riverplate",
    kickoff: "2025-01-21T23:30:00.000Z",
    status: "upcoming",
    score: { home: null, away: null },
  },
  // Live
  {
    id: "m-seriea-001",
    leagueId: "seriea",
    homeTeamId: "inter",
    awayTeamId: "juventus",
    kickoff: "2025-01-17T19:45:00.000Z",
    status: "live",
    score: { home: 1, away: 0 },
    minute: 57,
  },
  {
    id: "m-ligue1-001",
    leagueId: "ligue1",
    homeTeamId: "psg",
    awayTeamId: "marsella",
    kickoff: "2025-01-17T20:00:00.000Z",
    status: "live",
    score: { home: 2, away: 2 },
    minute: 73,
  },
  // Finished
  {
    id: "m-epl-002",
    leagueId: "epl",
    homeTeamId: "arsenal",
    awayTeamId: "liverpool",
    kickoff: "2025-01-12T16:30:00.000Z",
    status: "finished",
    score: { home: 2, away: 1 },
  },
  {
    id: "m-laliga-002",
    leagueId: "laliga",
    homeTeamId: "atletico",
    awayTeamId: "sevilla",
    kickoff: "2025-01-11T18:00:00.000Z",
    status: "finished",
    score: { home: 3, away: 0 },
  },
  {
    id: "m-brasileirao-002",
    leagueId: "brasileirao",
    homeTeamId: "corinthians",
    awayTeamId: "saopaulo",
    kickoff: "2025-01-10T21:00:00.000Z",
    status: "finished",
    score: { home: 1, away: 1 },
  },
];

/**
 * Historico head-to-head entre pares de equipos. La clave es "teamA|teamB"
 * sin orden garantizado; mockDataProvider normaliza la busqueda en ambos
 * sentidos. Cada resultado guarda el marcador tal como se jugo (home/away
 * reales de ese partido historico).
 * @type {Array<{teamA:string, teamB:string, results: Array<{matchId:string, homeTeamId:string, awayTeamId:string, home:number, away:number}>}>}
 */
export const headToHead = [
  {
    teamA: "mancity",
    teamB: "chelsea",
    results: [
      { matchId: "h2h-mc-ch-1", homeTeamId: "mancity", awayTeamId: "chelsea", home: 2, away: 0 },
      { matchId: "h2h-mc-ch-2", homeTeamId: "chelsea", awayTeamId: "mancity", home: 1, away: 1 },
      { matchId: "h2h-mc-ch-3", homeTeamId: "mancity", awayTeamId: "chelsea", home: 3, away: 1 },
      { matchId: "h2h-mc-ch-4", homeTeamId: "chelsea", awayTeamId: "mancity", home: 0, away: 2 },
    ],
  },
  {
    teamA: "realmadrid",
    teamB: "barcelona",
    results: [
      { matchId: "h2h-rm-fcb-1", homeTeamId: "realmadrid", awayTeamId: "barcelona", home: 2, away: 1 },
      { matchId: "h2h-rm-fcb-2", homeTeamId: "barcelona", awayTeamId: "realmadrid", home: 3, away: 2 },
      { matchId: "h2h-rm-fcb-3", homeTeamId: "realmadrid", awayTeamId: "barcelona", home: 0, away: 0 },
      { matchId: "h2h-rm-fcb-4", homeTeamId: "barcelona", awayTeamId: "realmadrid", home: 1, away: 2 },
      { matchId: "h2h-rm-fcb-5", homeTeamId: "realmadrid", awayTeamId: "barcelona", home: 3, away: 1 },
    ],
  },
  {
    teamA: "bayern",
    teamB: "dortmund",
    results: [
      { matchId: "h2h-fcb-bvb-1", homeTeamId: "bayern", awayTeamId: "dortmund", home: 4, away: 2 },
      { matchId: "h2h-fcb-bvb-2", homeTeamId: "dortmund", awayTeamId: "bayern", home: 1, away: 1 },
      { matchId: "h2h-fcb-bvb-3", homeTeamId: "bayern", awayTeamId: "dortmund", home: 3, away: 0 },
    ],
  },
  {
    teamA: "flamengo",
    teamB: "palmeiras",
    results: [
      { matchId: "h2h-fla-pal-1", homeTeamId: "flamengo", awayTeamId: "palmeiras", home: 1, away: 0 },
      { matchId: "h2h-fla-pal-2", homeTeamId: "palmeiras", awayTeamId: "flamengo", home: 2, away: 2 },
      { matchId: "h2h-fla-pal-3", homeTeamId: "flamengo", awayTeamId: "palmeiras", home: 0, away: 1 },
      { matchId: "h2h-fla-pal-4", homeTeamId: "palmeiras", awayTeamId: "flamengo", home: 1, away: 1 },
    ],
  },
  {
    teamA: "boca",
    teamB: "riverplate",
    results: [
      { matchId: "h2h-boc-riv-1", homeTeamId: "boca", awayTeamId: "riverplate", home: 1, away: 1 },
      { matchId: "h2h-boc-riv-2", homeTeamId: "riverplate", awayTeamId: "boca", home: 2, away: 0 },
      { matchId: "h2h-boc-riv-3", homeTeamId: "boca", awayTeamId: "riverplate", home: 0, away: 0 },
      { matchId: "h2h-boc-riv-4", homeTeamId: "riverplate", awayTeamId: "boca", home: 1, away: 2 },
    ],
  },
  {
    teamA: "inter",
    teamB: "juventus",
    results: [
      { matchId: "h2h-int-juv-1", homeTeamId: "inter", awayTeamId: "juventus", home: 1, away: 0 },
      { matchId: "h2h-int-juv-2", homeTeamId: "juventus", awayTeamId: "inter", home: 2, away: 1 },
      { matchId: "h2h-int-juv-3", homeTeamId: "inter", awayTeamId: "juventus", home: 1, away: 1 },
    ],
  },
  {
    teamA: "psg",
    teamB: "marsella",
    results: [
      { matchId: "h2h-psg-om-1", homeTeamId: "psg", awayTeamId: "marsella", home: 3, away: 0 },
      { matchId: "h2h-psg-om-2", homeTeamId: "marsella", awayTeamId: "psg", home: 1, away: 1 },
      { matchId: "h2h-psg-om-3", homeTeamId: "psg", awayTeamId: "marsella", home: 2, away: 1 },
    ],
  },
  {
    teamA: "arsenal",
    teamB: "liverpool",
    results: [
      { matchId: "h2h-ars-liv-1", homeTeamId: "arsenal", awayTeamId: "liverpool", home: 2, away: 1 },
      { matchId: "h2h-ars-liv-2", homeTeamId: "liverpool", awayTeamId: "arsenal", home: 3, away: 1 },
      { matchId: "h2h-ars-liv-3", homeTeamId: "arsenal", awayTeamId: "liverpool", home: 0, away: 0 },
    ],
  },
  {
    teamA: "atletico",
    teamB: "sevilla",
    results: [
      { matchId: "h2h-atm-sev-1", homeTeamId: "atletico", awayTeamId: "sevilla", home: 2, away: 0 },
      { matchId: "h2h-atm-sev-2", homeTeamId: "sevilla", awayTeamId: "atletico", home: 1, away: 1 },
    ],
  },
  {
    teamA: "corinthians",
    teamB: "saopaulo",
    results: [
      { matchId: "h2h-cor-sao-1", homeTeamId: "corinthians", awayTeamId: "saopaulo", home: 1, away: 1 },
      { matchId: "h2h-cor-sao-2", homeTeamId: "saopaulo", awayTeamId: "corinthians", home: 2, away: 1 },
      { matchId: "h2h-cor-sao-3", homeTeamId: "corinthians", awayTeamId: "saopaulo", home: 0, away: 2 },
    ],
  },
];
