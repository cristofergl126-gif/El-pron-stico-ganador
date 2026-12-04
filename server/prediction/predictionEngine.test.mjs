/**
 * @file predictionEngine.test.mjs
 * Tests del motor de prediccion. Funciones puras => testeables de forma
 * totalmente aislada, sin servidor ni DataProvider.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  predictMatch,
  formScore,
  headToHeadScore,
  DRAW_BASE,
} from "./predictionEngine.mjs";

/** Las tres probabilidades deben sumar ~1.0 (tolerancia por flotantes). */
function assertProbsSumOne(result) {
  const sum = result.probHome + result.probDraw + result.probAway;
  assert.ok(
    Math.abs(sum - 1) < 1e-9,
    `Las probabilidades deben sumar 1.0, suman ${sum}`,
  );
}

test("las probabilidades siempre suman ~1.0", () => {
  const cases = [
    predictMatch({}, { homeForm: ["W", "W", "W"], awayForm: ["L", "L", "L"] }),
    predictMatch({}, { homeForm: ["L", "L"], awayForm: ["W", "W"] }),
    predictMatch({}, {}),
    predictMatch(
      {},
      {
        homeForm: ["W", "D", "W", "L", "W"],
        awayForm: ["D", "D", "L", "W", "D"],
        h2h: { played: 4, homeWins: 2, draws: 1, awayWins: 1 },
      },
    ),
  ];
  for (const c of cases) assertProbsSumOne(c);
});

test("mejor forma + localia + h2h favorable => mayor probHome y recomienda 'home'", () => {
  const result = predictMatch(
    { homeTeamId: "a", awayTeamId: "b" },
    {
      homeForm: ["W", "W", "W", "W", "W"],
      awayForm: ["L", "L", "L", "L", "L"],
      h2h: { played: 4, homeWins: 3, draws: 1, awayWins: 0 },
    },
  );

  assertProbsSumOne(result);
  assert.ok(
    result.probHome > result.probAway,
    "probHome deberia superar a probAway",
  );
  assert.ok(
    result.probHome > result.probDraw,
    "probHome deberia superar a probDraw",
  );
  assert.equal(result.recommendation.team, "home");
  assert.equal(result.recommendation.confidence, "alta");
});

test("peor forma visitante no deberia ganarle al local; caso inverso recomienda 'away'", () => {
  const result = predictMatch(
    { homeTeamId: "a", awayTeamId: "b" },
    {
      // Visitante muy superior, a pesar de la ventaja de localia.
      homeForm: ["L", "L", "L", "L", "L"],
      awayForm: ["W", "W", "W", "W", "W"],
      h2h: { played: 4, homeWins: 0, draws: 1, awayWins: 3 },
    },
  );

  assertProbsSumOne(result);
  assert.ok(result.probAway > result.probHome, "el visitante deberia dominar");
  assert.equal(result.recommendation.team, "away");
});

test("caso simetrico (parejo) => recomendacion 'none' o confianza baja", () => {
  // Enfrentamiento parejo: la mejor forma del visitante compensa la ventaja
  // de localia del equipo de casa, dejando el partido como un volado.
  const result = predictMatch(
    { homeTeamId: "a", awayTeamId: "b" },
    {
      homeForm: ["D", "L", "D", "L", "D"],
      awayForm: ["W", "D", "W", "D", "W"],
      h2h: { played: 4, homeWins: 1, draws: 2, awayWins: 1 },
    },
  );

  assertProbsSumOne(result);
  const rec = result.recommendation;
  assert.ok(
    rec.team === "none" || rec.confidence === "baja",
    `caso parejo deberia dar 'none' o baja confianza, dio ${JSON.stringify(rec)}`,
  );
});

test("entradas vacias / sin datos no lanzan y degradan a probabilidades razonables", () => {
  assert.doesNotThrow(() => predictMatch());
  assert.doesNotThrow(() => predictMatch({}, {}));
  assert.doesNotThrow(() => predictMatch(undefined, undefined));
  assert.doesNotThrow(() => predictMatch({}, { homeForm: [], awayForm: [], h2h: null }));

  const result = predictMatch({}, {});
  assertProbsSumOne(result);
  // Sin datos, local y visitante solo difieren por la ventaja de localia:
  // el local debe salir ligeramente favorito, nunca negativo.
  assert.ok(result.probHome > 0 && result.probAway > 0 && result.probDraw > 0);
  assert.ok(result.probHome >= result.probAway);
  assert.ok(Object.keys(result.factors).length > 0);
});

test("formScore: mejor forma produce mayor puntaje; vacio es neutro", () => {
  assert.ok(formScore(["W", "W", "W"]) > formScore(["L", "L", "L"]));
  assert.equal(formScore([]), 0.5);
  assert.equal(formScore(), 0.5);
  const s = formScore(["W", "D", "L"]);
  assert.ok(s >= 0 && s <= 1);
});

test("headToHeadScore: dominio local > 0.5, dominio visitante < 0.5, vacio = 0.5", () => {
  assert.ok(headToHeadScore({ played: 3, homeWins: 3, draws: 0, awayWins: 0 }) > 0.5);
  assert.ok(headToHeadScore({ played: 3, homeWins: 0, draws: 0, awayWins: 3 }) < 0.5);
  assert.equal(headToHeadScore(null), 0.5);
  assert.equal(headToHeadScore({ played: 0 }), 0.5);
});

test("la reserva de empate base se refleja en las probabilidades", () => {
  // Con todo neutro, probDraw deberia rondar DRAW_BASE.
  const result = predictMatch({}, {});
  assert.ok(Math.abs(result.probDraw - DRAW_BASE) < 0.05);
});
