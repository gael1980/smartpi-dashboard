import { ChartData } from "../.build-tests/utils/chart-data.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { observedDistribution, valueAt } from "../.build-tests/utils/timeseries.mjs";
import { DiagnosticProjection } from "../.build-tests/utils/diagnostic-projection.mjs";

function sample(time, target, outdoor = 0, applied = 0) {
  return {
    time,
    state: "stable",
    unit: "°C",
    live: {},
    history: {
      temperature: { indoor: 20, setpoint: target, outdoor },
      power: { applied_percent: applied },
    },
  };
}
test("a migration cannot silently relabel old errors or pool them", () => {
  const old = sample(1, 21);
  delete old.history.temperature.setpoint;
  old.history.setpoint = { filtered_setpoint: 20.5 };
  const rows = [old, sample(2, 21)];
  assert.equal(valueAt(old, "error.filtered"), 0.5);
  assert.equal(valueAt(old, "error.published"), null);
  assert.equal(valueAt(rows[1], "error.filtered"), null);
  assert.equal(valueAt(rows[1], "error.published"), 1);
  assert.equal(new DiagnosticProjection(rows, "scatter").points.length, 0);
  assert.equal(observedDistribution(rows, [0, 8]).compatible, false);
});
test("outdoor pairs require the same publication, preserve zero, ignore live and invalid outputs", () => {
  const missing = sample(1, 20, null, 50);
  missing.live.temperature = { outdoor: 4 };
  const rows = [
    missing,
    sample(2, 20, 7, null),
    sample(3, 20),
    sample(4, 20, -5, 100),
    sample(5, 20, 12, 101),
    { ...sample(6, 20), state: "unavailable" },
    sample(7, 20, 5, -1),
  ];
  assert.deepEqual(
    new DiagnosticProjection(rows, "outdoor").points.map((p) => [p.x, p.y]),
    [
      [0, 0],
      [-5, 100],
    ],
  );
  assert.equal(new DiagnosticProjection([rows[2], { ...rows[3], unit: "°F" }], "outdoor").valid, 0);
});
test("signed distribution counts all complete publications once, including boundaries and empty slots", () => {
  const rows = [19.6, 19.8, 19.9, 20, 20.1, 20.2, 20.3, null].map((t, i) => sample(i, t));
  rows.push(sample(24, 20), sample(25, 20), { ...sample(11, 20), state: "unknown" });
  const data = observedDistribution(rows, [0, 24]);
  assert.deepEqual(data.counts, [1, 1, 1, 2, 1, 1, 1]);
  assert.equal(data.total, 10);
  assert.equal(data.slots[0].total, 3);
  assert.equal(data.slots[1].total, 3);
  assert.equal(data.slots[3].valid, 0);
  assert.equal(data.slots[4].total, 0);
  assert.equal(data.slots[7].valid, 1);
  assert.equal(data.valid, 8);
});
test("histogram refuses mixed units or contexts, never rounds small nonzero errors to exact zero", () => {
  const a = sample(1, 20.01),
    b = sample(2, 19.99);
  assert.deepEqual(observedDistribution([a, b], [0, 8]).counts, [0, 0, 1, 0, 1, 0, 0]);
  for (const patch of [{ unit: null }, { unit: "°F" }, { context: "cool" }]) {
    assert.equal(observedDistribution([a, { ...b, ...patch }], [0, 8]).compatible, false);
  }
  assert.equal(
    observedDistribution(
      Array.from({ length: 1000 }, (_, i) => sample(i, 20)),
      [0, 1000],
    ).counts[3],
    1000,
  );
});

test("prepared chart data preserves gaps, exact selection, range and recorder-only links", () => {
  const rows = [sample(0, 20), sample(60, 20), sample(900, null), sample(901, 20), sample(3000, 20)];
  const series = [{ path: "error" }];
  const chart = new ChartData(rows, series, [60, 1000], false, true);
  assert.deepEqual(chart.aligned, [
    [0, 60, 900, 901, 3000],
    [0, 0, null, 0, 0],
  ]);
  assert.equal(chart.count, 4);
  assert.equal(chart.latest.time, 901);
  assert.equal(chart.at(900), rows[2]);
  assert.equal(chart.at(0), undefined);
  assert.equal(chart.at(899), undefined);
  assert.deepEqual(chart.breaks, [2, 4]);
  assert.deepEqual(chart.recorderIntervals, [2]);
  assert.deepEqual(new ChartData(rows, series, [0, 3000], false, false).recorderIntervals, []);
});
