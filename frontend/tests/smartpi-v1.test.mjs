import test from "node:test";
import assert from "node:assert/strict";
import {discover, isSmartPIV1, setpointPath} from "../.build-tests/adapter.mjs";
import {archivedDiagnostic} from "../.build-tests/utils/archived-diagnostic.mjs";
import {ControlPresentation} from "../.build-tests/utils/control.mjs";
import {decodeRows, learningObservationRange, observedEvents, observedTracking, sameSampleContext, valueAt, RecorderFormatError} from "../.build-tests/utils/timeseries.mjs";
import {readHistory} from "../.build-tests/services/history.mjs";
import {setLanguage, tr} from "../.build-tests/i18n.mjs";

const legacy = {
  schema_version: 2,
  live: {
    control: {mode: "hysteresis", phase: "Hysteresis"},
    setpoint: {filtered_setpoint: 20},
    analysis: {feedforward: {u_ff1: .1, u_ff3: 0}},
  },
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
  return discover({config: {unit_system: {temperature: "°C"}}, states: {"sensor.demo": {entity_id: "sensor.demo", state: "active", attributes}}})[0];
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

test("the v1 feedforward view uses the published outdoor input and reason", () => {
  const full = diagnostic(v1);
  const partial = {live: {temperature: {setpoint: null}}, history: {}};
  assert.equal(isSmartPIV1(partial), true);
  assert.equal(setpointPath(partial), "temperature.setpoint");

  const viewFor = (outdoor, reason) => new ControlPresentation({...full, live: {
    ...full.live, temperature: {...full.live.temperature, outdoor},
    analysis: {...full.live.analysis, feedforward: {reason}},
  }});
  const normal = viewFor(0, "ff_none");
  const block = normal.blocks().find(item => item.id === "ff");
  assert.ok(normal.usesOutdoorFeedforward);
  assert.equal(normal.blocks().find(item => item.id === "outdoor").value, "0 °C");
  assert.equal(normal.detail(block, false).find(item => item.path === "temperature.outdoor").value, "0 °C");
  assert.equal(block.reason, "Modèle A/B");
  assert.ok(normal.chain().every(item => !["FF1", "FF2", "FF3"].includes(item.label)));

  const missing = viewFor(null, "ff_no_ext_temp");
  assert.equal(missing.usesOutdoorFeedforward, false);
  assert.equal(missing.blocks().some(item => item.id === "outdoor"), false);
  assert.equal(missing.feedforwardReason, "Aucune température extérieure reçue");
  assert.equal(viewFor(5, "no water sensor").usesOutdoorFeedforward, false);
  assert.equal(viewFor(null, "ff_none").usesOutdoorFeedforward, false);
  assert.equal(viewFor(null, "ff_none").feedforwardReason, "Modèle A/B");

  const older = new ControlPresentation(diagnostic(legacy));
  assert.equal(older.blocks()[0].path, "setpoint.filtered_setpoint");
  assert.ok(older.chain().some(item => item.label === "FF3"));
});

test("invalid Recorder responses have a language-independent error type", async () => {
  setLanguage("en");
  await assert.rejects(readHistory({callWS: async () => null}, "sensor.demo", 1, 10), error => {
    assert.ok(error instanceof RecorderFormatError);
    assert.equal(tr(error.message), "Recorder response format not recognised.");
    return true;
  });
});


test("observed learning dates are separate by coefficient and stop at resets", () => {
  const sample = (time, a, b, updatesA, context = "heat", state = "stable") => ({
    time, state, context,
    live: {temperature: {setpoint: 20}, learning: {emea_samples_a: a, emea_samples_b: b, accepted_updates_a: updatesA}},
    history: {},
  });
  const samples = [
    sample(1, 30, 0, 40),
    sample(2, 31, 0, 41),
    sample(3, 31, 1, 41),
    sample(4, 31, 1, 42),
  ];
  assert.deepEqual(learningObservationRange(samples, "a"), [1, 4]);
  assert.deepEqual(learningObservationRange(samples, "b"), [2, 3]);
  assert.equal(learningObservationRange([samples[0]], "a"), null);
  const reset = [...samples, sample(5, 0, 1, 0), sample(6, 1, 1, 1)];
  assert.deepEqual(learningObservationRange(reset, "a"), [5, 6]);
  assert.deepEqual(learningObservationRange(reset, "b"), [2, 3]);
  assert.equal(learningObservationRange([...reset, sample(7, 1, 1, 1, "cool")], "a"), null);
  assert.equal(learningObservationRange([...reset, sample(7, 1, 1, 1, "heat", "unavailable")], "b"), null);
});

test("deadband plots archived facts without substituting near-band entry thresholds", () => {
  const recorder = {
    time: 10, state: "stable", history: {temperature: {setpoint: 20, indoor: 19.75}}, live: {},
  };
  assert.equal(valueAt(recorder, "band.deviation"), .25);
  for (const path of ["band.state", "band.filtered", "band.below", "band.above"]) {
    assert.equal(valueAt(recorder, path), null);
  }

  const live = {
    temperature: {setpoint: 20, indoor: 19.75},
    control: {mode: "smartpi", in_deadband: false},
    model: {tau_reliable: true},
    analysis: {control: {error_filtered: .1, near_band_below_deg: .2, near_band_above_deg: .08}},
  };
  const heating = {...recorder, hvacMode: "heat", live};
  assert.equal(valueAt(heating, "band.state"), 0);
  assert.equal(valueAt(heating, "band.filtered"), .1);
  assert.equal(valueAt(heating, "band.below"), .2);
  assert.equal(valueAt(heating, "band.above"), -.08);
  assert.equal(valueAt({...heating, hvacMode: undefined}, "band.below"), null);
  assert.equal(valueAt({...heating, hvacMode: "cool"}, "band.below"), null);
  assert.equal(valueAt({...heating, hvacMode: "cool"}, "band.filtered"), -.1);
  assert.equal(valueAt({...heating, live: {...live, model: {tau_reliable: false}}}, "band.below"), null);
  assert.equal(valueAt({...heating, live: {...live, learning: {start: {pulse: "full power"}}}}, "band.state"), null);
  assert.equal(valueAt({...heating, history: {temperature: {setpoint: null, indoor: 19.75}}}, "band.deviation"), null);

  const legacySample = {...heating, history: legacy.history, live: {
    temperature: {error: .25}, control: {mode: "smartpi", in_deadband: true},
  }};
  assert.equal(valueAt(legacySample, "band.deviation"), .25);
  assert.equal(valueAt({...legacySample, hvacMode: "cool"}, "band.deviation"), -.25);
  assert.equal(valueAt(legacySample, "band.state"), 1);
  assert.equal(valueAt({...legacySample, live: {...legacySample.live, calibration: {state: "HeatUp"}}}, "band.state"), null);
});
