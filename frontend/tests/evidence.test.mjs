import test from 'node:test';
import assert from 'node:assert/strict';
import {PublicationQuality,ComparisonTrace} from '../.build-tests/utils/evidence.mjs';
test('quality preserves zero and rejects absent, unavailable, stale and future clocks',()=>{
 const date=n=>new Date(n*1000).toISOString();
 assert.equal(PublicationQuality.describe(0,date(1000),true,1001),'Publication récente');
 for(const v of [null,undefined,NaN])assert.equal(PublicationQuality.describe(v,date(1000),true,1001),'Valeur absente');
 assert.equal(PublicationQuality.describe(1,date(1000),false,1001),'Source indisponible');
 assert.equal(PublicationQuality.describe(1,date(1000),true,1700),'Publication ancienne');
 assert.equal(PublicationQuality.describe(1,date(2000),true,1000),'Horodatage non vérifiable');
});
test('session comparison refuses unrecorded units, observation-time seed, invalid values and bridges',()=>{
 const s=(time,extra={})=>({time,state:'stable',unit:'°C',context:'a',live:{},history:{temperature:{indoor:19},setpoint:{filtered_setpoint:20},power:{applied_percent:0}},...extra});
 const trace=new ComparisonTrace([s(0,{observedAt:true}),s(60),s(120),s(800),s(860,{unit:'°F'}),s(920),s(980,{context:'b'})],'°C',0,1000);
 assert.equal(trace.valid,5);assert.deepEqual(trace.segments.map(s=>s.length),[2,1,1,1]);assert.equal(trace.segments[0][0].error,1);assert.equal(trace.segments[0][0].applied,0);
 assert.equal(new ComparisonTrace([s(0,{unit:undefined})],'°C',0,100).valid,0);
});

import {ControlPresentation} from '../.build-tests/utils/control.mjs';
test('archived unknown unit and native Fahrenheit never acquire current Celsius metadata',()=>{
 const d={entityId:'sensor.demo',state:'stable',name:'Demo',available:true,live:{temperature:{indoor:68},setpoint:{filtered_setpoint:69}},history:{}};
 const unknown=new ControlPresentation({...d,temperatureUnit:null}).blocks();
 const fahrenheit=new ControlPresentation({...d,temperatureUnit:'°F'}).blocks();
 assert.ok(unknown.some(b=>b.value.includes('unité source')));
 assert.ok(fahrenheit.some(b=>b.value.includes('°F')));
 assert.ok(!fahrenheit.some(b=>b.value.includes('°C')));
});

import {stateSegments} from '../.build-tests/utils/timeseries.mjs';
import {roomForecastScores} from '../.build-tests/utils/evidence.mjs';

test('state timeline links equal states only in the same context and preserves missing publication gaps', () => {
  const sample = (time, phase, extra = {}) => ({
    time, state: 'stable', context: 'heat', history: {control: {phase}},
    live: {control: {phase: 'live fallback'}}, ...extra,
  });
  assert.deepEqual(stateSegments([
    sample(60, 'Learning'), sample(120, 'Learning'), sample(180, null),
    sample(240, 'Learning'), sample(1000, 'Learning'), sample(1060, 'Learning', {context: 'cool'}),
    sample(1120, 'Stable', {context: 'cool'}), sample(1180, undefined, {context: 'cool'}),
  ], 'control.phase'), [
    {label:'Learning', start:60, end:120}, {label:'Learning', start:240, end:240},
    {label:'Learning', start:1000, end:1000}, {label:'Learning', start:1060, end:1060},
    {label:'Stable', start:1120, end:1120}, {label:'live fallback', start:1180, end:1180},
  ]);
});

test('room model scores preserve perfect predictions, exclude invalid values and handle missing horizons', () => {
  assert.deepEqual(roomForecastScores({room_model: {
    forecast_checks: {'1h': 9, '2h': 0, '6h': 3, '12h': -1},
    forecast_error_c: {'1h': 0, '2h': 2, '6h': -1, '12h': NaN},
    unchanged_temperature_error_c: {'1h': .4, '2h': 3, '6h': .2},
  }}), [
    {hours:1, checks:9, model:0, unchanged:.4}, {hours:2, checks:0, model:null, unchanged:null},
    {hours:6, checks:3, model:null, unchanged:.2}, {hours:12, checks:null, model:null, unchanged:null},
  ]);
});
