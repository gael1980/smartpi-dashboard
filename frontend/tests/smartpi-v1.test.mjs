import test from "node:test";
import assert from "node:assert/strict";
import {discover, isSmartPIV1, setpointPath} from "../.build-tests/adapter.mjs";
import {archivedDiagnostic} from "../.build-tests/utils/archived-diagnostic.mjs";
import {ControlPresentation} from "../.build-tests/utils/control.mjs";
import {decodeRows, observedEvents, observedTracking, sameSampleContext, valueAt, RecorderFormatError} from "../.build-tests/utils/timeseries.mjs";
import {readHistory} from "../.build-tests/services/history.mjs";
import {setLanguage, tr} from "../.build-tests/i18n.mjs";

const legacy = {
  schema_version: 2,
  live: {control: {mode: "hysteresis", phase: "Hysteresis"}, setpoint: {filtered_setpoint: 20}},
  history: {temperature: {indoor: 19}, setpoint: {filtered_setpoint: 20}},
};
const v1 = {
  schema_version: 2,
  live: {
    control: {mode: "smartpi", phase: "Learning"},
    temperature: {indoor: 19, anticipated: 19.5, setpoint: 21, error: 2},
    learning: {stage: "measurement pulses", start: {mode: "direct", pulse: "none"}},
    analysis: {control: {error_p: 1.5, anticipation_horizon_s: 125}},
    power: {p_percent: 5, i_percent: 0, pi_percent: 5, ff_percent: 3},
    model: {response_confidence: "measured"},
  },
  history: {
    temperature: {indoor: 19, anticipated: null, setpoint: 21, integral_mode: "I:HOLD"},
    control: {phase: "Learning", anticipation_horizon_s: 125},
    power: {p_percent: 5, i_percent: 0},
    model: {dead_time_s: 0, response_time_constant_s: null},
    learning: {stage: "measurement pulses", block_reason: "disturbance"},
    calibration: {state: "waiting"},
  },
};
function diagnostic(attributes) {
  return discover({states: {"sensor.demo": {entity_id: "sensor.demo", state: "active", attributes}}})[0];
}

test.afterEach(() => setLanguage("fr"));

test("the two generations are discovered under the same schema version", () => {
  const older = diagnostic(legacy), current = diagnostic(v1);
  assert.equal(isSmartPIV1(older), false);
  assert.equal(isSmartPIV1(current), true);
  assert.equal(setpointPath(older), "setpoint.filtered_setpoint");
  assert.equal(setpointPath(current), "temperature.setpoint");
  assert.equal(isSmartPIV1({live: {}, history: v1.history}), true);
});

test("Recorder rows use their own reference and distinguish null from zero across an upgrade", () => {
  const samples = decodeRows([
    {lu: 1, s: "Stable", a: {schema_version: 2, history: legacy.history}},
    {lu: 2, s: "Stable", a: {schema_version: 2, history: v1.history}},
    {lu: 3, s: "Stable", a: {schema_version: 2, history: {...v1.history, temperature: {indoor: 0, anticipated: 0, setpoint: 0}}}},
  ]);
  assert.deepEqual(samples.map(s => valueAt(s, "error")), [1, 2, 0]);
  assert.equal(valueAt(samples[1], "temperature.anticipated"), null);
  assert.equal(valueAt(samples[2], "temperature.anticipated"), 0);
  assert.equal(sameSampleContext(samples[0], samples[1]), false);
  assert.equal(observedTracking(samples).signedMedian, null);
  assert.equal(observedTracking(samples.slice(1)).signedMedian, 1);
  assert.deepEqual(observedEvents(samples).map(event => event.time), [3]);

  const historical = archivedDiagnostic(diagnostic(v1), samples[1]);
  assert.equal(historical.live.power.i_percent, 0);
  assert.equal(historical.live.model.response_time_constant_s, null);
  assert.equal(historical.live.model.response_confidence, undefined);
  assert.equal(historical.live.learning.block_reason, "disturbance");
  assert.equal(historical.live.temperature.integral_mode, "I:HOLD");
  assert.equal(new ControlPresentation(historical).route, "unavailable");
});

test("direct learning between pulses keeps the PI path, active pulses and guard cuts bypass it", () => {
  const current = diagnostic(v1);
  const control = new ControlPresentation(current);
  assert.equal(control.route, "pi");
  assert.equal(control.blocks()[0].path, "temperature.setpoint");
  assert.equal(control.chain().find(row => row.path === "power.i_percent").value, 0);
  assert.ok(control.chain().every(row => !["FF2", "FF3"].includes(row.label)));
  for (const language of ["en", "fr"]) {
    setLanguage(language);
    const pulse = new ControlPresentation({...current, live: {...current.live, learning: {start: {pulse: "full power"}}}});
    const cutoff = new ControlPresentation({...current, live: {...current.live, control: {mode: "heating cut above the setpoint"}}});
    const calibration = new ControlPresentation({...current, live: {...current.live, control: {mode: "smartpi", phase: "Calibration"}}});
    for (const direct of [pulse, cutoff, calibration, new ControlPresentation(diagnostic(legacy))]) {
      assert.equal(direct.route, "direct");
      const pi = direct.blocks().find(block => block.id === "pi");
      assert.equal(pi.bypassed, true);
      assert.equal(pi.status, language === "en" ? "Bypassed" : "Contourné");
    }
  }
});

test("invalid Recorder responses have a language-independent error type", async () => {
  setLanguage("en");
  await assert.rejects(readHistory({callWS: async () => null}, "sensor.demo", 1, 10), error => {
    assert.ok(error instanceof RecorderFormatError);
    assert.equal(tr(error.message), "Recorder response format not recognised.");
    return true;
  });
});
