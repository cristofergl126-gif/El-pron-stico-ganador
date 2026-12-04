/**
 * @file mockDataProvider.test.mjs
 * Tests del MockDataProvider con node:test + node:assert/strict.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { MockDataProvider } from "./mockDataProvider.mjs";

const LIGAS_ESPERADAS = new Set([
  "epl",
  "laliga",
  "seriea",
  "bundesliga",
  "ligue1",
  "brasileirao",
  "ligaargentina",
]);

test("getLeagues solo devuelve ligas europeas y sudamericanas esperadas", () => {
  const provider = new MockDataProvider();
  const leagues = provider.getLeagues();

  assert.equal(leagues.length, LIGAS_ESPERADAS.size);
  for (const liga of leagues) {
    assert.ok(LIGAS_ESPERADAS.has(liga.id), `liga inesperada: ${liga.id}`);
    assert.ok(
      liga.region === "europa" || liga.region === "sudamerica",
      `region invalida en ${liga.id}: ${liga.region}`,
    );
  }
});

test("getMatches sin filtro devuelve todos los partidos", () => {
  const provider = new MockDataProvider();
  const all = provider.getMatches();
  assert.ok(all.length > 0);
  assert.ok(Array.isArray(all));
});

test("getMatches filtra por estado", () => {
  const provider = new MockDataProvider();

  for (const status of ["upcoming", "live", "finished"]) {
    const filtered = provider.getMatches({ status });
    assert.ok(filtered.length > 0, `no hay partidos con estado ${status}`);
    for (const m of filtered) {
      assert.equal(m.status, status);
    }
  }
});

test("getMatches filtra por liga", () => {
  const provider = new MockDataProvider();
  const epl = provider.getMatches({ leagueId: "epl" });
  assert.ok(epl.length > 0);
  for (const m of epl) assert.equal(m.leagueId, "epl");
});

test("getMatch devuelve el partido correcto y null si no existe", () => {
  const provider = new MockDataProvider();
  const anyMatch = provider.getMatches()[0];

  const found = provider.getMatch(anyMatch.id);
  assert.equal(found.id, anyMatch.id);
  assert.equal(found.homeTeamId, anyMatch.homeTeamId);

  assert.equal(provider.getMatch("no-existe"), null);
});

test("getRecentForm devuelve resultados W/D/L coherentes y respeta el limite", () => {
  const provider = new MockDataProvider();
  const form = provider.getRecentForm("mancity");

  assert.ok(Array.isArray(form));
  assert.ok(form.length > 0);
  for (const r of form) {
    assert.ok(["W", "D", "L"].includes(r), `resultado invalido: ${r}`);
  }

  const limited = provider.getRecentForm("mancity", 3);
  assert.equal(limited.length, 3);

  // Equipo inexistente => array vacio, no error.
  assert.deepEqual(provider.getRecentForm("no-existe"), []);
});

test("getHeadToHead devuelve historico coherente con el seed", () => {
  const provider = new MockDataProvider();
  const h2h = provider.getHeadToHead("mancity", "chelsea");

  assert.equal(h2h.played, h2h.results.length);
  assert.equal(
    h2h.played,
    h2h.homeWins + h2h.draws + h2h.awayWins,
    "la suma de resultados debe igualar los partidos jugados",
  );
  assert.ok(h2h.played > 0);
});

test("getHeadToHead es simetrico: invertir equipos intercambia home/away wins", () => {
  const provider = new MockDataProvider();
  const ab = provider.getHeadToHead("realmadrid", "barcelona");
  const ba = provider.getHeadToHead("barcelona", "realmadrid");

  assert.equal(ab.played, ba.played);
  assert.equal(ab.draws, ba.draws);
  assert.equal(ab.homeWins, ba.awayWins);
  assert.equal(ab.awayWins, ba.homeWins);
});

test("getHeadToHead devuelve base vacia para pares sin historico", () => {
  const provider = new MockDataProvider();
  const empty = provider.getHeadToHead("mancity", "realmadrid");
  assert.equal(empty.played, 0);
  assert.deepEqual(empty.results, []);
});

test("los datos devueltos son copias: mutarlos no afecta al seed", () => {
  const provider = new MockDataProvider();
  const leagues = provider.getLeagues();
  leagues[0].name = "MODIFICADO";
  assert.notEqual(provider.getLeagues()[0].name, "MODIFICADO");
});

test("updateLiveMatch refleja el estado en vivo sin contaminar otras instancias", () => {
  const provider = new MockDataProvider();
  const live = provider.getMatches({ status: "live" });
  assert.ok(live.length > 0, "el seed debe traer partidos en vivo");
  const id = live[0].id;

  const updated = provider.updateLiveMatch(id, {
    minute: 88,
    score: { home: 3, away: 1 },
    status: "live",
  });
  assert.equal(updated.minute, 88);
  assert.equal(updated.score.home, 3);

  // La misma instancia ya refleja el cambio.
  const refetched = provider.getMatch(id);
  assert.equal(refetched.minute, 88);
  assert.equal(refetched.score.home, 3);
  assert.equal(refetched.score.away, 1);

  // Una instancia nueva parte del seed original (no se mutó el módulo seed).
  const fresh = new MockDataProvider();
  const freshMatch = fresh.getMatch(id);
  assert.notEqual(freshMatch.minute, 88, "el seed compartido no debe mutarse");

  // Id inexistente => null.
  assert.equal(provider.updateLiveMatch("no-existe", { minute: 10 }), null);
});
