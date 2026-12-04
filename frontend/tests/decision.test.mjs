import test from 'node:test';
import assert from 'node:assert/strict';
import {discover} from '../.build-tests/adapter.mjs';
import {ThermalJourney} from '../.build-tests/utils/thermal-journey.mjs';
import {DecisionPresentation} from '../.build-tests/utils/decision.mjs';

function fixture(){
 const sensor={entity_id:'sensor.example',state:'stable',attributes:{schema_version:2,live:{temperature:{indoor:19},power:{applied_percent:100}},history:{}}};
 const climate={entity_id:'climate.example',state:'heat',attributes:{temperature:20,min_temp:7,max_temp:30,target_temp_step:.5,supported_features:17,preset_mode:'comfort',preset_modes:['none','eco','comfort'],configuration:{temperature_unit:'°C'},specific_states:{regulation_diagnostics:sensor.entity_id,messages:[]},requested_state:{target_temperature:21,preset:'comfort',hvac_mode:'heat'}}};
 const calls=[];const hass={states:{[sensor.entity_id]:sensor,[climate.entity_id]:climate},callService:async(...args)=>calls.push(args)};
 const d=()=>discover(hass)[0],model=()=>new ThermalJourney(hass,d()),view=()=>new DecisionPresentation(model());
 return{sensor,climate,hass,calls,d,model,view};
}
test('authority reads requested vs retained target and translates only published reasons',()=>{
 const f=fixture();f.climate.state='off';f.climate.attributes.specific_states.hvac_off_reason='hvac_off_window_detection';f.climate.attributes.specific_states.messages=['safety_detected','unknown_future_reason'];
 const v=f.view();assert.equal(v.requestedTemperature,21);assert.equal(v.model.target,20);assert.match(v.reasons[0].label,/Fenêtre/);assert.ok(v.reasons.some(r=>r.label==='unknown_future_reason'));
 f.climate.attributes.specific_states={regulation_diagnostics:'sensor.example'};assert.deepEqual(f.view().reasons,[]);
});
test('a stale off reason is not presented as an active priority while heating',()=>{
 const f=fixture();f.climate.attributes.specific_states.hvac_off_reason='hvac_off_window_detection';assert.deepEqual(f.view().reasons,[]);
});
test('maximum-command advice is limited to a higher heat target and exactly published 100%',()=>{
 const f=fixture();assert.match(f.view().advice({kind:'temperature',value:21}).join(' '),/déjà à 100/);
 for(const applied of [99,0,null,undefined]){f.sensor.attributes.live.power.applied_percent=applied;assert.doesNotMatch(f.view().advice({kind:'temperature',value:21}).join(' '),/déjà à 100/);}
 f.sensor.attributes.live.power.applied_percent=100;f.climate.state='cool';assert.doesNotMatch(f.view().advice({kind:'temperature',value:21}).join(' '),/déjà à 100/);
});
test('inhibition and priorities require affirmative published state, not temperature gap',()=>{
 const f=fixture();assert.deepEqual(f.view().reasons,[]);f.climate.attributes.specific_states.inhibition={inhibited:true};assert.equal(f.view().reasons[0].code,'hvac_off_inhibition');
 assert.match(f.view().advice({kind:'temperature',value:21}).join(' '),/priorité/);
 f.sensor.state='unavailable';assert.deepEqual(f.view().reasons,[]);assert.deepEqual(f.view().advice({kind:'temperature',value:21}),[]);
});
test('unknown codes and preset identifiers do not resolve Object prototype properties',()=>{
 const f=fixture();f.climate.attributes.specific_states.messages=['constructor','__proto__'];
 assert.deepEqual(f.view().reasons.map(r=>r.label),['constructor','__proto__']);
 f.climate.attributes.preset_modes=['constructor'];assert.equal(f.model().presets[0].label,'constructor');
});
