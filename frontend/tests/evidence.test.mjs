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
