import test from 'node:test';
import assert from 'node:assert/strict';
import {archivedDiagnostic} from '../.build-tests/utils/archived-diagnostic.mjs';
test('PI replay restores recorded gains and integral without today’s flags or binding',()=>{
 const d={entityId:'sensor.demo',available:true,name:'Demo',state:'stable',climateId:'climate.today',temperatureUnit:'°C',live:{model:{tau_reliable:true},control:{kp:99}},history:{}};
 const sample={time:1000,state:'stable',unit:'°F',live:{},history:{control:{kp:.5,ki:0},temperature:{indoor:68,integral_error:12}}};
 const result=archivedDiagnostic(d,sample);
 assert.deepEqual(result.live.control,{kp:.5,ki:0});assert.equal(result.live.temperature.integral_error,12);
 assert.equal(result.live.model?.tau_reliable,undefined);assert.equal(result.climateId,null);assert.equal(result.temperatureUnit,'°F');
 assert.equal(archivedDiagnostic(d,{...sample,history:{}}).live.control?.kp,undefined);
 assert.equal(archivedDiagnostic(d,{...sample,history:{},live:{control:{kp:1}}}).live.control.kp,1);
 assert.equal(archivedDiagnostic(d,{...sample,history:{control:{kp:null}},live:{control:{kp:1}}}).live.control.kp,null);
});


test('standard Recorder model projection keeps the archived publication and its explicit gaps',()=>{
 const d={entityId:'sensor.demo',name:'Demo',state:'stable',available:true,climateId:'climate.now',temperatureUnit:'°C',live:{model:{a:99,b:88,tau_reliable:true},analysis:{twin:{twin_T_pred:45}}},history:{}};
 const sample={time:1000,state:'stable',live:{},history:{model:{a:0,b:.001},control:{kp:0,ki:null}}};
 const archived=archivedDiagnostic(d,sample);
 assert.deepEqual(archived.live.model,{a:0,b:.001});
 assert.deepEqual(archived.live.control,{kp:0,ki:null});
 assert.equal(archived.live.analysis,undefined);assert.equal(archived.climateId,null);
 assert.equal(archivedDiagnostic(d,{...sample,history:{model:{a:null}}}).live.model.a,null);
});

test('enriched Recorder replays only the publication selected, in both generations', () => {
 const current = {state: 'Stable', available: true, live: {temperature: {outdoor: 30}, learning: {block_reason: 'current'}}, history: {}};
 const legacy = archivedDiagnostic(current, {
   time: 1000, state: 'Stable',
   history: {temperature: {indoor: 19}, setpoint: {filtered_setpoint: 20}},
   live: {temperature: {outdoor: 5}, analysis: {control: {forced_by_timing: false}}},
 });
 assert.equal(legacy.live.temperature.outdoor, 5);
 assert.equal(legacy.live.analysis.control.forced_by_timing, false);
 assert.equal(legacy.live.learning, undefined);
 const v1 = archivedDiagnostic(current, {
   time: 2000, state: 'Stable',
   history: {temperature: {setpoint: 21, anticipated: null}, power: {i_percent: 0}},
   live: {temperature: {anticipated: 99}, power: {i_percent: 7}},
 });
 assert.equal(v1.live.temperature.anticipated, null);
 assert.equal(v1.live.temperature.outdoor, undefined);
 assert.equal(v1.live.power.i_percent, 0);
 assert.equal(v1.live.setpoint, undefined);
});
