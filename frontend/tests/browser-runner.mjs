/** Isolated Chrome CDP test runner. Serve repository on loopback port 8765 first. */
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const endpoint = process.env.SMARTPI_CDP_URL ?? "http://127.0.0.1:9224";
const output =
  process.env.SMARTPI_BROWSER_OUTPUT ?? "/private/tmp/smartpi-browser-evidence";
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let n = 0; n < 30; n++) {
  try {
    target = await (
      await fetch(endpoint + "/json/new?about:blank", { method: "PUT" })
    ).json();
    break;
  } catch {
    await pause(300);
  }
}
assert.ok(target, "Start isolated Chrome with remote debugging enabled");
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => socket.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map(),
  errors = [];
socket.addEventListener("message", (e) => {
  const r = JSON.parse(e.data);
  if (r.method === "Runtime.exceptionThrown")
    errors.push(r.params.exceptionDetails);
  if (r.id && pending.has(r.id)) {
    const p = pending.get(r.id);
    pending.delete(r.id);
    clearTimeout(p.timer);
    r.error ? p.reject(r.error) : p.resolve(r.result);
  }
});
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => {
      pending.delete(key);
      reject(Error("Timeout " + method));
    }, 10000);
    pending.set(key, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: key, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
const context = `const p=fixture.panel,v=p.shadowRoot.querySelector('smartpi-visual-diagnostics'),root=v.shadowRoot;`;
const run = (script) => evaluate(`(async()=>{${context}${script}})()`);
async function settle() {
  await pause(80);
}
async function waitLoaded() {
  for (let n = 0; n < 50; n++) {
    if (
      await evaluate(
        `!!window.fixture && !fixture.panel.shadowRoot.querySelector('smartpi-visual-diagnostics')?.loading`,
      )
    )
      return;
    await pause(100);
  }
  throw Error("History did not settle");
}
const checks = {};
try {
  await mkdir(output, { recursive: true });
  await send("Page.enable");
  if (process.env.SMARTPI_TEST_HA_FRONTEND) {
    const {hostFixture} = await import("./host-fixture.mjs");
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: await hostFixture(process.env.SMARTPI_TEST_HA_FRONTEND),
    });
  }
  await send("Network.enable");
  await send("Network.setCacheDisabled", {cacheDisabled:true});
  await send("Page.bringToFront");
  await send("Runtime.enable");
  await send("Emulation.setTimezoneOverride", { timezoneId: "UTC" });
  await send("Emulation.setLocaleOverride", { locale: "en-US" });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-color-scheme", value: "light" }],
  });
  await send("Page.navigate", {
    url: "http://127.0.0.1:8765/frontend/tests/visual-browser.html",
  });
  await waitLoaded();
  checks.initial = await run(
    `return {reads:fixture.counts.reads,writes:fixture.counts.writes,charts:root.querySelectorAll('smartpi-time-chart').length,rows:v.recorder.length,canvas:[...root.querySelectorAll('smartpi-time-chart')].every(c=>!!c.shadowRoot.querySelector('canvas'))};`,
  );
  if (process.env.SMARTPI_TEST_HA_FRONTEND) {
    checks.nativeCards = await run(`
      return [root.querySelector(".workspace"),p.shadowRoot.querySelector(".hero"),p.shadowRoot.querySelector(".thermostat-card")]
        .every(card=>card.matches("ha-card:defined") && card.shadowRoot.querySelector("slot"));
    `);
    assert.ok(checks.nativeCards);
  }
  assert.equal(checks.initial.reads, 4);
  assert.equal(checks.initial.writes, 0);
  checks.chartThemeSwitch = await run(`
    const chart=root.querySelector('smartpi-time-chart'),plot=chart.plot;
    const button=chart.shadowRoot.querySelector('.series-controls button');
    const host=document.documentElement, previous=host.getAttribute('style');
    const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    button.focus({preventScroll:true});
    try {
      host.style.setProperty('--primary-text-color','#fcf0dc');
      host.style.setProperty('--divider-color','#6685a4');
      await frame();
      return chart.plot===plot && plot.axes[0].stroke(plot,0)==='#fcf0dc'
        && plot.axes[1].grid.stroke(plot,1)==='#6685a4'
        && chart.shadowRoot.activeElement===button && fixture.counts.writes===0;
    } finally {
      if(previous===null)host.removeAttribute('style');else host.setAttribute('style',previous);
      await frame();button.blur();
    }
  `);
  assert.ok(checks.chartThemeSwitch);
  checks.learningProgress = await run(`
    const meters = [...p.shadowRoot.querySelectorAll('.learn progress')];
    return meters.length === 2 && meters.every(meter => meter.max === 31)
      && meters[0].value === 9 && meters[1].value === 5
      && p.shadowRoot.querySelector('.learn').textContent.includes('premier palier 5');
  `);
  assert.ok(checks.learningProgress);
  checks.datedLegend = await run(`
    const c=root.querySelector('smartpi-time-chart');await c.updateComplete;
    const publication=c.samples.filter(s=>s.time>=c.range[0]&&s.time<=c.range[1]).at(-1);
    const legend=c.shadowRoot.querySelector('.publication-values');
    return legend.querySelector('time').dateTime===new Date(publication.time*1000).toISOString()
      &&!legend.textContent.includes('Indisponible')&&legend.textContent.includes('Dernière publication');
  `);
  assert.ok(checks.datedLegend);
  checks.legendPartialAndZero = await run(`
    const c=document.createElement('smartpi-time-chart');
    c.range=[100,300];c.curves=[{label:'Commande',path:'power.applied_percent',unit:'%',color:'#2689ca'},
      {label:'FF',path:'power.ff_percent',unit:'%',color:'#399986'}];
    c.samples=[{time:100,state:'stable',live:{},history:{power:{applied_percent:35,ff_percent:12}}},
      {time:200,state:'stable',live:{},history:{power:{applied_percent:0}}}];
    p.shadowRoot.append(c);await c.updateComplete;
    const legend=()=>c.shadowRoot.querySelector('.publication-values');
    const partial=legend().textContent.includes('0 %')&&legend().textContent.includes('Absente à cet instant')
      &&legend().querySelector('time').dateTime===new Date(200000).toISOString();
    c.plot.setCursor({left:c.plot.valToPos(100,'x'),top:50});await c.updateComplete;
    const inspected=legend().textContent.includes('35 %')&&legend().textContent.includes('12 %');
    c.plot.setCursor({left:-10,top:-10});await c.updateComplete;
    const retained=legend().textContent.includes('35 %');
    c.range=[250,300];await c.updateComplete;
    const empty=c.shadowRoot.textContent.includes('Aucune publication dans cette fenêtre.')&&!legend();
    c.remove();return partial&&inspected&&retained&&empty;
  `);
  assert.ok(checks.legendPartialAndZero);
  checks.chartContinuity = await run(`
    const c=document.createElement('smartpi-time-chart');c.thermalPhases=true;
    c.range=[0,4000];c.curves=[{label:'Température',path:'temperature.indoor',unit:'°C',color:'#2689ca'}];
    const sample=(time,temperature,unit='°C',context='room-a')=>({time,state:'stable',unit,context,live:{},history:{temperature:{indoor:temperature}}});
    p.shadowRoot.append(c);
    const cases=[
      {samples:[sample(100,18),sample(700,19)],continuous:true},
      {samples:[sample(100,18),sample(701,19)],continuous:false},
      {samples:[sample(100,18),sample(200,19,'°F')],continuous:false},
      {samples:[sample(100,18),sample(200,19,'°C','room-b')],continuous:false},
      {samples:[sample(100,18),sample(200,null),sample(300,19)],continuous:false},
    ];
    let valid=true;
    for(const scenario of cases){
      c.samples=scenario.samples;await c.updateComplete;
      const fills=[],ctx={save(){},beginPath(){},rect(){},clip(){},fillRect(...args){fills.push(args)},restore(){}};
      c.drawThermalPhases({bbox:{left:0,top:0,width:4000,height:200},ctx,valToPos:time=>time});
      const gaps=c.plot.series[1].gaps(c.plot,1,0,c.samples.length-1,[]);
      valid&&=scenario.continuous?fills.length===2&&gaps.length===0:fills.length===0;
      if(scenario.samples.length===2&&!scenario.continuous)valid&&=gaps.length===1;
    }
    c.remove();return valid;
  `);
  assert.ok(checks.chartContinuity,'Charts and thermal phases must stop at missing data, long gaps, unit or context changes');
  checks.recorderSparseLinks = await run(`
    const c = document.createElement('smartpi-time-chart');
    c.range = [0, 3600];
    c.curves = [
      {label: 'Température', path: 'temperature.indoor', unit: '°C', color: '#2689ca'},
      {label: 'Consigne', path: 'temperature.setpoint', unit: '°C', color: '#9562bd', step: true},
    ];
    p.shadowRoot.append(c);
    const sample = (time, indoor, setpoint = 19, options = {}) => ({
      time, state: 'stable', unit: '°C', context: 'room-a',
      history: {temperature: {indoor, setpoint}}, live: {}, ...options,
    });
    const links = async (samples, recorder, hideSetpoint = false) => {
      c.samples = samples; c.recorder = recorder; await c.updateComplete;
      if (hideSetpoint) c.shadowRoot.querySelectorAll('.series-controls button')[1].click();
      const {ctx} = c.plot;
      const lineTo = ctx.lineTo;
      const colors = [];
      ctx.lineTo = function(...args) {
        const [dash, space] = this.getLineDash();
        if (dash === 3 * devicePixelRatio && space === 4 * devicePixelRatio) colors.push(this.strokeStyle);
        lineTo.apply(this, args);
      };
      try {
        c.plot.redraw(true, false);
        await Promise.resolve();
      } finally { ctx.lineTo = lineTo; }
      if (hideSetpoint) c.shadowRoot.querySelectorAll('.series-controls button')[1].click();
      return colors;
    };
    const endpoints = [sample(100, 19.3), sample(1900, 19.1)];
    const recorded = (await links(endpoints, true)).join(',') === '#2689ca,#9562bd'
      && c.plot.data[0].join(',') === '100,1900';
    const changedSetpoint = (await links([endpoints[0], sample(1900, 19.1, 17)], true)).join(',') === '#2689ca';
    const hidden = (await links(endpoints, true, true)).join(',') === '#2689ca';
    const session = (await links(endpoints, false)).length === 0;
    const long = (await links([endpoints[0], sample(1901, 19.1)], true)).length === 0;
    const unit = (await links([endpoints[0], sample(1900, 65, 66, {unit: '°F'})], true)).length === 0;
    const context = (await links([endpoints[0], sample(1900, 19.1, 19, {context: 'room-b'})], true)).length === 0;
    const inactive = (await links([endpoints[0], sample(1900, 19.1, 19, {state: 'inactive'})], true)).length === 0;
    const missing = (await links([endpoints[0], sample(1000, null, null), endpoints[1]], true)).length === 0;
    const legacy = (await links(endpoints.map(s => {
      const {indoor, setpoint} = s.history.temperature;
      return {...s, history: {temperature: {indoor}, setpoint: {filtered_setpoint: setpoint}}};
    }), true)).join(',') === '#2689ca';
    c.remove();
    return {recorded, changedSetpoint, hidden, session, long, unit, context, inactive, missing, legacy};
  `);
  assert.ok(Object.values(checks.recorderSparseLinks).every(Boolean), JSON.stringify(checks.recorderSparseLinks));
  checks.chartContextLayout = await run(`
    const c=document.createElement('smartpi-time-chart');c.style.cssText='display:block;width:600px';
    c.range=[100,200];c.curves=[{label:'Température',path:'temperature.indoor',unit:'°C',color:'#2689ca'}];
    c.samples=[{time:100,state:'stable',live:{},history:{temperature:{indoor:18}}},
      {time:200,state:'stable',live:{},history:{temperature:{indoor:19}}}];
    const bar=document.createElement('div');bar.slot='context-bars';c.append(bar);
    const layouts=[];c.addEventListener('plot-layout',e=>layouts.push(e.detail));
    p.shadowRoot.append(c);await c.updateComplete;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const matches=()=>{const area=c.plot.over.getBoundingClientRect(),box=c.shadowRoot.querySelector('.plot').getBoundingClientRect(),last=layouts.at(-1);
      return last&&Math.abs(last.left-(area.left-box.left))<.01&&Math.abs(last.right-(box.right-area.right))<.01;};
    const initial=c.plot,slot=c.shadowRoot.querySelector('slot[name=context-bars]');
    let valid=matches()&&slot.assignedElements()[0]===bar&&slot.previousElementSibling.classList.contains('plot');
    c.style.width='400px';await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    valid&&=layouts.length>=2&&matches()&&c.plot===initial;
    c.remove();return valid;
  `);
  assert.ok(checks.chartContextLayout,'Context bars must align to plot area and follow resizing without rebuilding the chart');
  checks.archivedPiReplay = await run(`
    const saved={recorder:v.recorder,recorderEntity:v.recorderEntity,preferSession:v.preferSession,range:v.range,inspection:v.inspection,replay:v.replay};
    const time=v.range[1]-60,sample={time,state:'stable',live:{},history:{temperature:{indoor:19,integral_error:12},control:{kp:.5,ki:0},power:{pi_percent:8}}};
    v.recorder=[sample];v.recorderEntity=v.diagnostic.entityId;v.preferSession=false;v.range=[time-1,time+1];v.inspection={entityId:v.diagnostic.entityId,recorder:true,time};v.replay=true;
    await v.updateComplete;const d=root.querySelector('smartpi-control-diagram');await d.updateComplete;
    d.shadowRoot.querySelector('g.block[aria-label^="Régulateur PI"]').dispatchEvent(new MouseEvent('click',{bubbles:true}));await d.updateComplete;
    const rows=[...d.shadowRoot.querySelectorAll('aside dl>div')],value=label=>rows.find(row=>row.querySelector('dt')?.textContent===label)?.querySelector('dd')?.textContent.trim();
    const valid=value('Gain proportionnel Kp')==='0,5'&&value('Gain intégral Ki')==='0'&&value('État de l’intégrale')==='12'&&d.historical&&d.diagnostic.climateId===null;
    Object.assign(v,saved);await v.updateComplete;return valid;
  `);
  assert.ok(checks.archivedPiReplay,'Replay PI gains and integral must come from the archived publication, including zero');
  checks.piMemoryCharts = await run(`
    const saved={recorder:v.recorder,recorderEntity:v.recorderEntity,preferSession:v.preferSession,range:v.range,inspection:v.inspection,piMemoryOpen:v.piMemoryOpen},reads=fixture.counts.reads;
    const time=v.range[1]-120,point=(time,history)=>({time,state:'stable',live:{control:{kp:99,ki:99},temperature:{integral_error:99}},history:{temperature:{indoor:19},...history}});
    v.recorder=[point(time,{control:{kp:.5,ki:0},temperature:{indoor:19,integral_error:12}}),point(time+60,{control:{kp:.6},temperature:{indoor:19,integral_error:-3}})];
    v.recorderEntity=v.diagnostic.entityId;v.preferSession=false;v.range=[time-1,time+61];v.inspection=undefined;
    await v.updateComplete;const details=root.querySelector('details.pi-memory');details.open=true;
    await new Promise(resolve=>setTimeout(resolve,0));await v.updateComplete;
    const charts=[...details.querySelectorAll('smartpi-time-chart')];await Promise.all(charts.map(c=>c.updateComplete));
    const paths=charts.map(c=>c.curves[0].path);
    let valid=charts.length===3&&paths.join(',')==='control.kp,control.ki,temperature.integral_error'
      &&charts.every(c=>c.curves.length===1&&c.range[0]===v.range[0]&&c.range[1]===v.range[1])
      &&charts[1].shadowRoot.textContent.includes('Absente à cet instant')&&!charts.some(c=>c.shadowRoot.querySelector('.publication-values')?.textContent.includes('99'));
    charts[1].inspect(time);await v.updateComplete;await Promise.all(charts.map(c=>c.updateComplete));
    valid&&=v.inspection?.time===time&&charts[1].shadowRoot.querySelector('.publication-values').textContent.includes('0 ');
    v.recorder=[point(time,{temperature:{indoor:19}})];await v.updateComplete;await Promise.all(charts.map(c=>c.updateComplete));
    valid&&=charts.every(c=>!c.plot&&c.shadowRoot.textContent.includes('Absente à cet instant'))&&fixture.counts.reads===reads;
    details.open=false;await new Promise(resolve=>setTimeout(resolve,0));await v.updateComplete;
    valid&&=!details.querySelector('smartpi-time-chart')&&charts.every(c=>!c.plot&&!c.observer);
    Object.assign(v,saved);await v.updateComplete;return valid;
  `);
  assert.ok(checks.piMemoryCharts,'PI memory charts must use archived gains and integral, preserve zero and gaps, share selection and issue no new request');
  checks.standardRecorderInspector = await run(`
    const saved={recorder:v.recorder,recorderEntity:v.recorderEntity,preferSession:v.preferSession,range:v.range,inspection:v.inspection,block:v.block,replay:v.replay};
    const time=v.range[1]-60;
    v.recorder=[{time,state:'stable',live:{},history:{temperature:{indoor:19},model:{a:0,b:.001},control:{kp:0,ki:null},power:{applied_percent:0}}}];
    v.recorderEntity=v.diagnostic.entityId;v.preferSession=false;v.range=[time-1,time+1];v.inspection={entityId:v.diagnostic.entityId,recorder:true,time};v.block='model';
    await v.updateComplete;
    const details=root.querySelector('#block-detail'),values=[...details.querySelectorAll('dd')].map(e=>e.textContent);
    const valid=values[0].startsWith('0 ')&&values[1].includes('0,001')&&values.length===2&&root.querySelector('.replay-bar').textContent.includes('Recorder conserve');
    Object.assign(v,saved);await v.updateComplete;return valid;
  `);
  assert.ok(checks.standardRecorderInspector);
  const touchPoint = await run(`
    const c=document.createElement('smartpi-time-chart');c.inspectable=true;c.syncKey='touch-test';
    c.range=[90,300];c.curves=[{label:'Commande',path:'power.applied_percent',unit:'%',color:'#2689ca'}];
    c.samples=[{time:100,state:'stable',live:{},history:{power:{applied_percent:35}}},
      {time:200,state:'stable',live:{},history:{power:{applied_percent:0}}}];
    document.body.prepend(c);await c.updateComplete;c.scrollIntoView({block:'start'});
    window.legendTouchChart=c;const b=c.plot.over.getBoundingClientRect();
    return {x:b.left+c.plot.valToPos(100,'x'),y:b.top+50};
  `);
  await send('Emulation.setTouchEmulationEnabled',{enabled:true});
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touchPoint]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await settle();
  checks.legendTouch = await evaluate(`(async()=>{const c=window.legendTouchChart;await c.updateComplete;
    const selected=c.shadowRoot.querySelector('.publication-values').textContent.includes('35 %');
    c.remove();delete window.legendTouchChart;return selected;})()`);
  assert.ok(checks.legendTouch);
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});


  assert.equal(checks.initial.charts, 3);
  assert.ok(checks.initial.canvas);
  assert.ok(checks.initial.rows > 5700);
  checks.scatterProjection = await run(`
    const xy=root.querySelector('smartpi-diagnostic-projection');await xy.updateComplete;
    return xy.kind==='scatter'&&xy.shadowRoot.querySelector('svg')?.getAttribute('aria-label').includes('600 points')&&
      xy.shadowRoot.textContent.includes('publications couplées')&&xy.shadowRoot.textContent.includes('600 publications réparties');
  `);
  assert.ok(checks.scatterProjection);
  await run(`const xy=root.querySelector('smartpi-diagnostic-projection');xy.shadowRoot.querySelector('input').focus();`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37});
  checks.scatterKeyboardInspection = await run(`
    const xy=root.querySelector('smartpi-diagnostic-projection');await xy.updateComplete;await v.updateComplete;
    const good=xy.selected>=0&&v.inspection?.time===xy.projection.points[xy.selected].time&&xy.shadowRoot.activeElement?.tagName==='INPUT';
    xy.selected=-1;v.inspection=undefined;await v.updateComplete;return good;
  `);
  assert.ok(checks.scatterKeyboardInspection);
  await run(`root.querySelector('[aria-label="Zoom avant"]').click();`);
  await settle();
  checks.zoom = await run(
    `return [...root.querySelectorAll('smartpi-time-chart')].every(c=>Math.abs(c.plot.scales.x.min-v.range[0])<.1&&Math.abs(c.plot.scales.x.max-v.range[1])<.1)&&Math.abs(v.range[1]-v.range[0]-12*3600)<.1;`,
  );
  assert.ok(checks.zoom);
  checks.trackingWindow = await run(
    `const summary=root.querySelector('.tracking');const chart=root.querySelector('smartpi-time-chart');const pairs=chart.samples.filter(s=>Number.isFinite(s.history.temperature?.indoor)&&Number.isFinite(s.history.setpoint?.filtered_setpoint)).length;return chart.samples.length>0&&summary.querySelector('dd').textContent===pairs+' / '+chart.samples.length&&summary.textContent.includes('Médiane absolue');`,
  );
  assert.ok(checks.trackingWindow);
  await run(
    `root.querySelector('smartpi-time-chart').shadowRoot.querySelector('.series-controls button').focus();`,
  );
  await send("Input.dispatchKeyEvent", {
    type: "keyDown",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
    text: "\r",
    unmodifiedText: "\r",
  });
  await send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Enter",
    code: "Enter",
    windowsVirtualKeyCode: 13,
  });
  await settle();
  checks.keyboardLegend = await run(
    `return root.querySelector('smartpi-time-chart').plot.series[1].show===false && root.querySelector('smartpi-time-chart').shadowRoot.querySelector('.series-controls button').getAttribute('aria-pressed')==='false';`,
  );
  if (!checks.keyboardLegend)
    checks.legendDetails = await run(
      `const c=root.querySelector('smartpi-time-chart');return {button:c.shadowRoot.querySelector('.series-controls button').outerHTML,show:c.plot.series[1].show,hidden:[...c.hiddenCurves],focus:c.shadowRoot.activeElement?.outerHTML};`,
    );
  assert.ok(checks.keyboardLegend);
  checks.unrelatedUpdate = await run(
    `const charts=[...root.querySelectorAll('smartpi-time-chart')],plots=charts.map(c=>c.plot);p.hass={...fixture.hass,states:{...fixture.hass.states,'sensor.unrelated':{entity_id:'sensor.unrelated',state:'1',attributes:{}}}};await p.updateComplete;await v.updateComplete;await Promise.all(charts.map(c=>c.updateComplete));return charts.every((c,i)=>c.plot===plots[i]);`,
  );
  assert.ok(checks.unrelatedUpdate);
  await run(
    `const c=root.querySelector('smartpi-time-chart');c.plot.setSeries(1,{show:false});root.querySelector('[aria-label="Période précédente"]').click();`,
  );
  await settle();
  checks.legend = await run(
    `return root.querySelector('smartpi-time-chart').plot.series[1].show===false;`,
  );
  assert.ok(checks.legend);
  await run(
    `const c=root.querySelector('smartpi-time-chart');c.plot.setScale('x',{min:v.range[0]+300,max:v.range[1]-300});`,
  );
  await settle();
  checks.dragRange = await run(
    `return [...root.querySelectorAll('smartpi-time-chart')].every(c=>Math.abs(c.plot.scales.x.min-v.range[0])<.1);`,
  );
  assert.ok(checks.dragRange);
  await run(`v.hours=48;v.reset();`);
  await settle();
  checks.science = await run(
    `const charts=[...root.querySelectorAll('smartpi-time-chart')];return {gaps:charts[0].plot.data[1].some(x=>x===null),fullRange:charts[1].plot.scales.y.max>100&&charts[1].plot.scales.y.min<0,source:root.textContent.includes('Recorder · historique persistant'),event:root.textContent.includes('Consigne filtrée 19 → 20')};`,
  );
  assert.ok(Object.values(checks.science).every(Boolean));
  checks.inspection = await run(`
    const event = [...root.querySelectorAll('.timeline button')].find(b => b.textContent.includes('Consigne filtrée 19 → 20'));
    event.click();
    await v.updateComplete;
    const charts = [...root.querySelectorAll('smartpi-time-chart')];
    await Promise.all(charts.map(c => c.updateComplete));
    const time = charts[0].selectedTime;
    const aligned = charts.every(c => c.selectedTime === time);
    const panel = root.querySelector('.publication');
    const recorder = panel.querySelector('time').dateTime === new Date(time * 1000).toISOString()
      && panel.textContent.includes('Recorder') && !panel.textContent.includes('Limitation par temporisation')
      && !root.querySelector('.active-path');
    const gap = charts[0].samples.find(s => s.state === 'unavailable');
    charts[0].dispatchEvent(new CustomEvent('inspect-publication', { detail: gap.time, bubbles: true, composed: true }));
    await v.updateComplete;
    const unavailable = panel.textContent.includes('Indisponible') && !root.querySelector('.active-path');
    panel.querySelector('button').click();
    await v.updateComplete;
    const direct = panel.textContent.includes('Instantané SmartPI');
    const over = charts[0].shadowRoot.querySelector('.u-over');
    const x = Math.round(over.getBoundingClientRect().left + charts[0].plot.valToPos(time, 'x'));
    const clickedTime = charts[0].plot.data[0][charts[0].plot.posToIdx(x - over.getBoundingClientRect().left)];
    let emitted;
    charts[0].addEventListener('inspect-publication', e => emitted = e.detail, { once: true });
    over.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, button: 0, bubbles: true }));
    over.dispatchEvent(new MouseEvent('click', { clientX: x, bubbles: true }));
    await v.updateComplete;
    const click = panel.querySelector('time').dateTime === new Date(clickedTime * 1000).toISOString();
    if (!click) throw Error(JSON.stringify({x, time, clickedTime, emitted, pointerStart: charts[0].pointerStart, current: panel.querySelector('time').dateTime, inspection:v.inspection, samePlot:over===charts[0].plot.over}));
    panel.querySelector('button').click();
    await v.updateComplete;
    return { aligned, recorder, unavailable, direct, click };
  `);
  assert.ok(Object.values(checks.inspection).every(Boolean));
  checks.blockDetails = await run(`
    const chart = root.querySelector('.command-chart smartpi-time-chart');
    const buttons = [...root.querySelectorAll('.synoptic button')];
    const block = (label) => buttons.find(b => b.textContent.trim() === label);
    for (const [label, series, detail] of [['PI', 3, 'Contribution PI'], ['Anticipation', 4, 'Anticipation retenue']]) {
      chart.shadowRoot.querySelectorAll('.series-controls button')[series - 1].click();
      if (chart.plot.series[series].show !== false) return false;
      block(label).click();
      await v.updateComplete;
      if (!chart.plot.series[series].show || !root.querySelector('#block-detail').textContent.includes(detail)) return false;
    }
    block('Modèle thermique').click();
    await v.updateComplete;
    return root.querySelector('#block-detail').textContent.includes('Pertes estimées B');
  `);
  assert.ok(checks.blockDetails);
  checks.historicalReplay = await run(`
    v.inspect(v.windowData(v.usingRecorder?v.recorder:v.session).samples[10].time);await v.updateComplete;
    const bar=root.querySelector('.replay-bar');
    if(!bar)throw Error("Historical banner missing");
    bar.querySelector('button').click();await v.updateComplete;
    const diagram=root.querySelector('.replay-bar smartpi-control-diagram');await diagram.updateComplete;
    const selected=v.windowData(v.usingRecorder?v.recorder:v.session).samples.find(s=>s.time===v.inspection.time);
    return {binding:diagram.diagnostic.climateId===null,time:diagram.diagnostic.lastUpdated===new Date(selected.time*1000).toISOString(),
      value:diagram.diagnostic.live.power.applied_percent===(selected.history.power?.applied_percent ?? null),
      banner:bar.textContent.includes('Historique')&&diagram.shadowRoot.textContent.includes('à cette publication')&&!diagram.shadowRoot.textContent.includes('en direct'),unit:diagram.diagnostic.temperatureUnit===null};
  `);
  assert.ok(Object.values(checks.historicalReplay).every(Boolean),JSON.stringify(checks.historicalReplay));
  await run(`root.querySelector('.replay-bar input').focus();`);
  const replayTime=await run(`return v.inspection.time;`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37});
  checks.replayKeyboard=await run(`await v.updateComplete;return v.inspection.time<${replayTime};`);
  assert.ok(checks.replayKeyboard);
  const replayBounds=await run(`const b=root.querySelector('.replay-bar').getBoundingClientRect();return{x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height};`);
  const replayShot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{...replayBounds,scale:1}});
  await writeFile(output+'/historical-replay.png',Buffer.from(replayShot.data,'base64'));
  await run(`v.inspection=undefined;v.replay=false;await v.updateComplete;`);


  checks.sessionCalibration = await run(`
    const session = v.session;
    const time = v.range[1] - 30;
    v.session = [{ time, state: 'calibration', observedAt: true,
      history: { power: { applied_percent: 0 } },
      live: { control: { phase: 'Calibration' } } }];
    v.preferSession = true;
    await v.updateComplete;
    const chart = root.querySelectorAll('smartpi-time-chart')[1];
    await chart.updateComplete;
    const button = chart.shadowRoot.querySelector('tbody button');
    chart.shadowRoot.querySelector('details').open = true;
    button.focus();
    button.click();
    await v.updateComplete;
    const panel = root.querySelector('.publication');
    const verified = panel.textContent.includes('Observation de session') && panel.textContent.includes('0 %')
      && root.querySelector('.synoptic').textContent.includes('Voie directe déclarée');
    panel.querySelector('button').click();
    v.session = session;
    v.preferSession = false;
    await v.updateComplete;
    return verified;
  `);
  assert.ok(checks.sessionCalibration);
  await run(
    `const c=root.querySelector('smartpi-time-chart'),over=c.shadowRoot.querySelector('.u-over'),r=over.getBoundingClientRect();over.dispatchEvent(new MouseEvent('mousemove',{clientX:r.left+100,clientY:r.top+80,bubbles:true}));`,
  );
  await settle();
  checks.cursor = await run(
    `return [...root.querySelectorAll('smartpi-time-chart')].map(c=>c.plot.cursor.left);`,
  );
  assert.ok(checks.cursor.every((n) => Math.abs(n - checks.cursor[0]) < 2));
  await run(
    `root.querySelector('smartpi-time-chart').plot.setSeries(1,{show:true});v.scrollIntoView();`,
  );
  await settle();
  await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  }).then((r) =>
    writeFile(output + "/desktop.png", Buffer.from(r.data, "base64")),
  );
  await run(`window.scrollTo(0,0);`);
  await settle();
  await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }).then((r) =>
    writeFile(output + "/overview.png", Buffer.from(r.data, "base64")),
  );
  await run(`v.tab='regulation';v.expert=true;`);
  await settle();
  checks.diagram = await run(
    `const d=root.querySelector('smartpi-control-diagram'),s=d.shadowRoot;s.querySelector('summary').click();const b=s.querySelector('[role="button"]');b.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await d.updateComplete;return {blocks:s.querySelectorAll('[role="button"]').length,provenance:s.textContent.includes('attributes.live.setpoint.filtered_setpoint'),chain:root.querySelector('smartpi-command-chain').shadowRoot.textContent.includes('-4 %')};`,
  );
  assert.equal(checks.diagram.blocks, 8);
  assert.ok(checks.diagram.provenance);
  assert.ok(checks.diagram.chain);
  checks.piDetail = await run(
    `const d=root.querySelector('smartpi-control-diagram'),b=d.shadowRoot.querySelectorAll('g[role="button"]')[2];b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true}));await d.updateComplete;const detail=d.shadowRoot.querySelector('aside').textContent;return b.getAttribute('aria-pressed')==='true'&&d.shadowRoot.activeElement===b&&detail.includes('0,5 °C')&&detail.includes('0,8 °C')&&detail.includes('attributes.live.analysis.control.error_p')&&!!d.shadowRoot.querySelector('time[datetime]');`,
  );
  if(!checks.piDetail) checks.piDiagnostic=await run(`const d=root.querySelector('smartpi-control-diagram');return {config:p.hass.config,fixtureConfig:fixture.hass.config,visualUnit:v.diagnostic.temperatureUnit,unit:d.diagnostic.temperatureUnit,detail:d.shadowRoot.querySelector('aside').textContent,focus:d.shadowRoot.activeElement?.tagName,selected:d.shadowRoot.querySelectorAll('g[role=button]')[2].getAttribute('aria-pressed')};`);
  assert.ok(checks.piDetail);
  checks.liveSeparation = await run(`return !root.querySelector('.tracking, .timeline')&&!!root.querySelector('smartpi-control-diagram')&&!!root.querySelector('.toolbar')&&!!root.querySelector('.command-comparison smartpi-time-chart')&&root.textContent.includes('Le schéma reste l’instantané actuel');`);
  assert.ok(checks.liveSeparation);
  checks.liveRoutes = await run(`
    const d=root.querySelector('smartpi-control-diagram'),s=d.shadowRoot,base=d.diagnostic;
    const use=async live=>{d.diagnostic={...base,live};await d.updateComplete;};
    const live=structuredClone(base.live);
    live.power.applied_percent=0;
    live.power.current_cycle_percent=0;
    live.power.next_cycle_percent=28;
    live.analysis.control.forced_by_timing=true;
    await use(live);
    const timing=s.querySelector('.note').textContent.includes('Temporisation imposée') &&
      [...s.querySelectorAll('.snapshot dd')].at(-1).textContent==='0 %';
    s.querySelector('[data-block="applied"]').click();await d.updateComplete;
    const cycle=s.querySelector('aside').textContent.includes('Candidat au cycle suivant') &&
      s.querySelector('aside').textContent.includes('28 %');
    await use({...live, calibration:{state:'HeatUp'}});
    const calibration=s.querySelector('.route-badge').textContent.includes('Calibration') &&
      s.querySelectorAll('.step').length===2 && !s.querySelector('[data-block="limits"]') &&
      s.querySelector('aside h4').textContent.includes('Calibration');
    await use({power:{applied_percent:0}});
    const partial=!s.querySelector('.steps .arrow, svg path.flow') &&
      s.querySelector('.note').textContent.includes('Motif indisponible') &&
      [...s.querySelectorAll('.snapshot dd')].at(-1).textContent==='0 %';
    d.diagnostic=base; await d.updateComplete;
    s.querySelector('details').open=false;
    return {timing,cycle,calibration,partial};
  `);
  assert.ok(Object.values(checks.liveRoutes).every(Boolean), JSON.stringify(checks.liveRoutes));
  await run(`v.expert=false;await v.updateComplete;const d=root.querySelector('smartpi-control-diagram');await d.updateComplete;d.shadowRoot.querySelector('[data-block="limits"]').click();`);
  await run(`root.querySelector('smartpi-control-diagram').scrollIntoView();`);
  await settle();
  await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  }).then((r) =>
    writeFile(output + "/diagram.png", Buffer.from(r.data, "base64")),
  );
  await run(`p.shadowRoot.querySelectorAll('.tile')[1].click();`);
  await settle();
  await waitLoaded();
  checks.navigation = await run(
    `const d=root.querySelector('smartpi-control-diagram');return d.diagnostic.entityId==='sensor.salon'&&d.shadowRoot.textContent.includes('PI/FF contournés')&&d.shadowRoot.querySelectorAll('.inactive').length>=2;`,
  );
  assert.ok(checks.navigation);
  await run(`v.tab='model';`);
  await settle();
  checks.model = await run(
    `return root.querySelectorAll('smartpi-time-chart').length===2&&!root.textContent.includes('120 °C')&&root.textContent.includes('Aucune courbe Twin');`,
  );
  assert.ok(checks.model);
  checks.modelProjection = await run(`const xy=root.querySelector('smartpi-diagnostic-projection');await xy.updateComplete;return xy.kind==='model'&&!!xy.shadowRoot.querySelector('svg')&&xy.shadowRoot.textContent.includes('la confiance actuelle ne valide pas le passé');`);
  assert.ok(checks.modelProjection);
  checks.projectionGapsAndBands = await evaluate(`(async()=>{
    const sample=(time,changes={})=>({time,state:'stable',history:{power:{command_percent:80,applied_percent:40},model:{a:.02,b:.001}},live:{},...changes});
    const data=[sample(100),sample(200,{state:'unavailable'}),sample(300),sample(1000)];
    const xy=document.createElement('smartpi-diagnostic-projection');xy.kind='model';xy.samples=data;document.body.append(xy);await xy.updateComplete;
    const separated=xy.shadowRoot.querySelectorAll('path.trajectory').length===3;
    const chart=document.createElement('smartpi-time-chart');chart.commandComparison=true;chart.percent=true;chart.range=[90,1100];chart.heading='Comparaison synthétique';chart.samples=data;
    chart.curves=[{label:'Demandée',path:'power.command_percent',color:'#d6892e',unit:'%',step:true},{label:'Appliquée',path:'power.applied_percent',color:'#2689ca',unit:'%',step:true}];
    document.body.append(chart);await chart.updateComplete;
    const bands=chart.plot?.bands.length===2&&chart.plot.data[1][1]===null&&chart.plot.data[2][1]===null&&chart.plot.series[1].gaps(chart.plot,1,0,3,[]).length>0;
    xy.remove();chart.remove();return separated&&bands&&!xy.observer&&!chart.observer&&!chart.plot;
  })()`);
  assert.ok(checks.projectionGapsAndBands);
  checks.commandBandPixels = await evaluate(`(async()=>{
    const chart=document.createElement('smartpi-time-chart');chart.commandComparison=true;chart.percent=true;chart.range=[0,6];chart.heading='Zone entre commandes';
    chart.curves=[{label:'Demandée',path:'power.command_percent',color:'#d6892e',unit:'%',step:true},{label:'Appliquée',path:'power.applied_percent',color:'#2689ca',unit:'%',step:true}];
    chart.samples=[1,2,3,4,5].map(time=>({time,state:'stable',live:{},history:{power:{command_percent:time<3?80:40,applied_percent:time<3?40:80}}}));
    document.body.append(chart);await chart.updateComplete;await new Promise(resolve=>requestAnimationFrame(resolve));
    const u=chart.plot,alpha=time=>u.ctx.getImageData(Math.round(u.valToPos(time,'x',true)),Math.round(u.valToPos(57,'y',true)),1,1).data[3];
    const values=[alpha(1.5),alpha(4.5)];chart.remove();return values;
  })()`);
  assert.ok(checks.commandBandPixels.every(alpha=>alpha>0),'Both directions of command difference must have a visible band');
  checks.analysisResponsive = {};
  for (const [width,height] of [[1440,1000],[390,844],[320,800]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:width===1440?'light':'dark'},{name:'prefers-reduced-motion',value:'reduce'}]});
    for (const tab of ['evolution','regulation','model']) {
      await run(`v.tab='${tab}';await v.updateComplete;`);await settle();
      const bounds=await run(`const target=root.querySelector('${tab==='regulation'?'.command-comparison':'smartpi-diagnostic-projection'}');await target.updateComplete;target.scrollIntoView({block:'start'});const b=target.getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:Math.min(b.height,1600)};`);
      const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{...bounds,scale:1}});
      await writeFile(output+'/analysis-'+tab+'-'+width+'.png',Buffer.from(shot.data,'base64'));
      checks.analysisResponsive[tab+'-'+width]=await evaluate('document.documentElement.scrollWidth<=innerWidth');
      assert.ok(checks.analysisResponsive[tab+'-'+width],'Analysis overflow '+tab+' '+width);
    }
  }
  await run(`v.tab='model';await v.updateComplete;`);
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: "dark" },
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  });
  await settle();
  await run(`v.scrollIntoView();`);
  await settle();
  checks.mobile = await evaluate(
    `({width:document.documentElement.scrollWidth,viewport:innerWidth})`,
  );
  assert.equal(checks.mobile.width, 390);
  await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  }).then((r) =>
    writeFile(output + "/mobile.png", Buffer.from(r.data, "base64")),
  );
  checks.mobileViews = {};
  for (const tab of ["evolution", "regulation", "model", "learning"]) {
    await run(`v.tab='${tab}';`);
    await settle();
    checks.mobileViews[tab] = await evaluate(
      "document.documentElement.scrollWidth",
    );
    assert.equal(checks.mobileViews[tab], 390);
  }
  checks.learning = await run(`
    const chart = root.querySelector('smartpi-time-chart');
    await chart.updateComplete;
    const before = chart.marks;
    const filter = root.querySelector('[aria-label="Repères d’apprentissage"] button');
    filter.click();
    await v.updateComplete;
    const filtered = !before.some(mark => mark.kind === 'A' || mark.kind === 'B') && chart.marks.every(mark => mark.kind !== 'A') && chart.thermalPhases && root.querySelectorAll('smartpi-time-chart').length === 2;
    filter.click();
    await v.updateComplete;
    chart.scrollIntoView({block:'center'});
    return filtered && !!chart.shadowRoot.querySelector('canvas');
  `);
  assert.ok(checks.learning);
  await settle();
  await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }).then((r) =>
    writeFile(output + "/learning-mobile.png", Buffer.from(r.data, "base64")),
  );
  await run(`v.tab='evolution';await v.updateComplete;root.querySelector('.tracking').scrollIntoView({block:'center'});`);
  await settle();
  await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }).then((r) =>
    writeFile(output + "/tracking-mobile.png", Buffer.from(r.data, "base64")),
  );
  await run(`v.tab='regulation';await v.updateComplete;const d=root.querySelector('smartpi-control-diagram');await d.updateComplete;d.shadowRoot.querySelector('[data-block="command"]').click();await d.updateComplete;d.scrollIntoView();`);
  await settle();
  checks.mobileDirectDetail = await run(`const d=root.querySelector('smartpi-control-diagram'),detail=d.shadowRoot.querySelector('aside').textContent;return detail.includes('État de l’hystérésis')&&!detail.includes('Sortie PI publiée')&&d.shadowRoot.querySelectorAll('.block.inactive').length===3&&document.documentElement.scrollWidth===390;`);
  assert.ok(checks.mobileDirectDetail);
  await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }).then((r) =>
    writeFile(output + "/diagram-mobile.png", Buffer.from(r.data, "base64")),
  );
  checks.supervisionShortcut = await run(`
    const {session,preferSession,followNow,range,end}=v;
    v.preferSession=true;await v.updateComplete;
    const time=Date.parse(v.diagnostic.lastUpdated)/1000;
    const sample={time,state:v.diagnostic.state,history:v.diagnostic.history,live:v.diagnostic.live};
    v.session=[{...sample,observedAt:true}];await v.updateComplete;
    root.querySelector('.open-supervision').click();await v.updateComplete;
    const missing=!v.inspection && root.textContent.includes('publication du direct est introuvable');
    v.tab='regulation';v.session=[sample];await v.updateComplete;
    root.querySelector('.open-supervision').click();await v.updateComplete;
    const selected=v.inspection?.time===time && v.inspection?.recorder===false &&
      root.querySelector('#inspection-title').textContent.includes('Publication sélectionnée');
    Object.assign(v,{session,preferSession,followNow,range,end});await v.updateComplete;
    return {missing,selected};
  `);
  assert.ok(Object.values(checks.supervisionShortcut).every(Boolean), JSON.stringify(checks.supervisionShortcut));

  checks.historyLoading = await run(`const pending=v.load();await v.updateComplete;
    const visible=v.loading&&root.textContent.includes('Lecture de');await pending;return visible;`);
  assert.ok(checks.historyLoading);
  await run(`v.tab='evolution';window.historyMode='error';await v.load();`);
  await settle();
  checks.permission = await run(
    `return root.textContent.includes('refusée ou impossible')&&root.textContent.includes('Historique de session');`,
  );
  assert.ok(checks.permission);
  await run(`window.historyMode='empty';await v.load();v.tab='evolution';`);
  await settle();
  checks.empty = await run(
    `return root.textContent.includes('aucune série v2 exploitable')&&root.textContent.includes('Historique de session');`,
  );
  assert.ok(checks.empty);
  await run(
    `const id='sensor.salon';fixture.hass.states[id]={...fixture.hass.states[id],last_updated:new Date(Date.now()+500).toISOString()};p.hass={...fixture.hass,states:{...fixture.hass.states}};`,
  );
  await settle();
  checks.sessionVisible = await run(
    `const last=v.session.at(-1);return [...root.querySelectorAll('smartpi-time-chart')].every(c=>c.samples.includes(last));`,
  );
  assert.ok(checks.sessionVisible);
  await run(`root.querySelector('[aria-label="Zoom avant"]').click();`);
  await settle();
  checks.sessionPaused = await run(
    `const before=[...v.range],id='sensor.salon';fixture.hass.states[id]={...fixture.hass.states[id],last_updated:new Date(Date.now()+800).toISOString()};p.hass={...fixture.hass,states:{...fixture.hass.states}};await p.updateComplete;await v.updateComplete;return v.range[0]===before[0]&&v.range[1]===before[1]&&!v.followNow;`,
  );
  assert.ok(checks.sessionPaused);
  await run(`v.reset();`);
  await settle();
  await run(
    `const id='sensor.salon';fixture.hass.states[id]={...fixture.hass.states[id],state:'unavailable',last_updated:new Date(Date.now()+1000).toISOString()};p.hass={...fixture.hass,states:{...fixture.hass.states}};`,
  );
  await settle();
  checks.reactivity = await run(
    `const charts=[...root.querySelectorAll('smartpi-time-chart')];return v.session.some(s=>s.state==='unavailable'&&Object.keys(s.history).length===0)&&charts.every(c=>c.samples.some(s=>s.state==='unavailable'));`,
  );
  assert.ok(checks.reactivity);
  checks.cleanup = await run(
    `v.tab='evolution';await v.updateComplete;const charts=[...root.querySelectorAll('smartpi-time-chart')],xy=[...root.querySelectorAll('smartpi-diagnostic-projection')];p.remove();return charts.every(c=>!c.plot&&!c.observer)&&xy.every(c=>!c.observer)&&p.sessionHistory.get('sensor.salon').length===0&&p.freshnessTimer===undefined;`,
  );
  assert.ok(checks.cleanup);
  assert.equal(await evaluate("fixture.counts.writes"), 0);
  // Separate synthetic scene: the two explicitly authorized climate actions.
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
  await send("Page.navigate", {url: "http://127.0.0.1:8765/frontend/tests/thermal-browser.html"});
  for (let n = 0; n < 50; n++) {
    if (await evaluate("!!window.thermalFixture?.panel.shadowRoot.querySelector('smartpi-thermal-journey')?.shadowRoot")) break;
    await pause(100);
  }
  const journey = script => evaluate(`(async()=>{const f=thermalFixture,p=f.panel,j=p.shadowRoot.querySelector('smartpi-thermal-journey'),r=j.shadowRoot;${script}})()`);
  const sync = `f.publish();await p.updateComplete;await j.updateComplete;`;
  checks.journeyInitial = await journey(`return {calls:f.calls.length,eta:r.querySelector('.eta')?.textContent.includes('35 min'),target:r.querySelector('.destination').textContent.includes('20'),measured:r.querySelector('.measured').textContent.includes('19,2')};`);
  assert.equal(checks.journeyInitial.calls, 0);
  assert.ok(checks.journeyInitial.eta && checks.journeyInitial.target && checks.journeyInitial.measured);
  checks.journeyRoomNavigation = await journey(`
    const sensor=structuredClone(f.sensor),climate=structuredClone(f.climate);
    sensor.entity_id='sensor.navigation_test';climate.entity_id='climate.navigation_test';
    climate.attributes.specific_states.regulation_diagnostics=sensor.entity_id;
    f.hass.states[sensor.entity_id]=sensor;f.hass.states[climate.entity_id]=climate;${sync}
    const select=async id=>{p.selectedId=id;await p.updateComplete;await j.updateComplete;
      return !!r.querySelector('.eta')&&!r.textContent.includes('après le changement de consigne');};
    const valid=await select(sensor.entity_id)&&await select(f.sensor.entity_id);
    delete f.hass.states[sensor.entity_id];delete f.hass.states[climate.entity_id];${sync}
    return valid&&f.calls.length===0;
  `);
  assert.ok(checks.journeyRoomNavigation,'Selecting another room must preserve its already valid Twin publication');
  checks.journeyReconnectPending = await journey(`
    const base=f.calls.length;let release;const gate=new Promise(resolve=>release=resolve);
    f.setPending(gate);await j.previewTemperature(21);const operation=j.apply();
    const parent=j.parentNode,next=j.nextSibling;j.remove();parent.insertBefore(j,next);await j.updateComplete;
    release();await operation;await j.updateComplete;f.setPending(undefined);
    const valid=!j.sending&&!j.choice&&!r.querySelector('.apply')&&r.querySelector('[role=status]').textContent.includes('Résultat non confirmé')&&f.calls.length===base+1;
    f.calls.length=base;return valid;
  `);
  assert.ok(checks.journeyReconnectPending);
  checks.publishedExplanations = await journey(`
    const maintenance=document.createElement('smartpi-explanations'),learning=document.createElement('smartpi-explanations');
    maintenance.mode='maintenance';learning.mode='learning';
    const diagnostic={...j.diagnostic,lastUpdated:new Date().toISOString(),available:true,live:{
      temperature:{integral_hold_source:'deadband_hysteresis_shell',integral_hold_mode:'future_hold',integral_guard_source:'setpoint_change'},
      feedforward:{fftrim:{observation_mode:'stationary',stationary:{state:'ready'},periodic:{state:'waiting_deadtime'},last_reject_reason:'future_reject',last_update_reason:'updated_bumpless',transfer:{state:'applied',reason:'updated_bumpless'},
        last_transaction:{timestamp_utc:'2026-11-14T10:00:00Z',observation_mode:'stationary',state:'applied',reason:'updated_bumpless',quality:'future_quality',requested_trim_delta:0,stored_trim_delta:0,transferable_i_power:0,requested_i_transfer:0,applied_i_transfer:0,applied_trim_delta:.03}}},
      learning:{last_reason:'skip: no external temp'},model:{tau_reliable:false,tau_min:999},
      analysis:{learning:{ff_warmup_ok_count:0,ff_warmup_cycles:7,response_lag:{lag_s:0,estimates:0,episodes:0,episodes_target:3,last_reason:'warming_up'}}}}};
    maintenance.diagnostic=diagnostic;learning.diagnostic=diagnostic;p.shadowRoot.append(maintenance,learning);
    await Promise.all([maintenance.updateComplete,learning.updateComplete]);
    const m=maintenance.shadowRoot,l=learning.shadowRoot,field=(root,key)=>root.querySelector('[data-field='+key+'] dd')?.textContent;
    let valid=m.querySelector('summary').textContent==='Pourquoi ce maintien ?'&&l.querySelector('summary').textContent==='Comprendre l’apprentissage'
      &&field(m,'hold-source').includes('Intégrale conservée')&&field(m,'hold-mode')==='Code publié · future_hold'
      &&field(m,'trim-reject')==='Code publié · future_reject'&&field(m,'i-transfer')==='0 points de commande'
      &&['requested-trim','stored-trim','transferable-i','requested-i'].every(key=>field(m,key)==='0 points de commande')
      &&field(m,'trim-delta')==='3 points de commande'&&field(m,'net-delta')==='Indisponible'
      &&m.querySelector('[data-transaction] time').dateTime==='2026-11-14T10:00:00Z'
      &&field(l,'warmup-count')==='0'&&field(l,'response-lag')==='0 s'&&field(l,'lag-episodes')==='0'
      &&field(l,'tau').includes('Non interprétable')&&!l.textContent.includes('999 min');
    maintenance.now=Date.parse(diagnostic.lastUpdated)/1000+601;await maintenance.updateComplete;
    const agingQuality=m.querySelector('smartpi-publication-quality');await agingQuality.updateComplete;
    valid&&=agingQuality.shadowRoot.textContent.includes('ancienne');maintenance.now=Date.now()/1000;
    maintenance.diagnostic={...diagnostic,available:false};await maintenance.updateComplete;
    valid&&=[...m.querySelectorAll('[data-field] dd')].every(dd=>dd.textContent==='Indisponible')
      &&!m.querySelector('[data-transaction] time')&&!m.textContent.includes('future_hold');
    maintenance.diagnostic={...diagnostic,lastUpdated:new Date(Date.now()-700000).toISOString(),live:{}};await maintenance.updateComplete;
    const quality=m.querySelector('smartpi-publication-quality');await quality.updateComplete;
    valid&&=!field(m,'hold-source')&&m.textContent.includes('Aucun détail publié')&&quality.shadowRoot.textContent.includes('ancienne');
    maintenance.remove();learning.remove();
    const integrated=[...p.shadowRoot.querySelectorAll('smartpi-explanations')];
    return valid&&integrated.some(e=>e.mode==='maintenance')&&integrated.some(e=>e.mode==='learning')&&f.calls.length===0;
  `);
  assert.ok(checks.publishedExplanations,'Learning and maintenance explanations must preserve published reasons, zero, missing values, old transaction date and reliability');
  checks.explanationsKeyboard={};
  for(const mode of ['maintenance','learning']){
    await journey(`const component=[...p.shadowRoot.querySelectorAll('smartpi-explanations')].find(e=>e.mode==='${mode}');
      if('${mode}'==='learning')p.shadowRoot.querySelector('.learning-details').open=true;
      component.shadowRoot.querySelector('details').open=false;component.shadowRoot.querySelector('summary').focus();`);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    checks.explanationsKeyboard[mode]=await journey(`const component=[...p.shadowRoot.querySelectorAll('smartpi-explanations')].find(e=>e.mode==='${mode}');
      const opened=component.shadowRoot.querySelector('details').open;component.shadowRoot.querySelector('details').open=false;
      if('${mode}'==='learning')p.shadowRoot.querySelector('.learning-details').open=false;return opened;`);
    assert.ok(checks.explanationsKeyboard[mode],'Explanation keyboard toggle '+mode);
  }
  checks.learningCompact = await journey(`
    const learn=()=>p.shadowRoot.querySelector('.learn');
    const compact=learn().textContent.includes('Surveillance du modèle')&&learn().querySelectorAll('progress').length===2
      &&learn().querySelector('details')&&!learn().querySelector('details').open;
    const original=structuredClone(f.sensor.attributes.live.learning);
    for(const stage of ['learning','degraded','bootstrap',undefined]){
      Object.assign(f.sensor.attributes.live.learning,{stage,emea_samples_a:31,emea_samples_b:31,history_target:31});
      ${sync}
      if(learn().querySelector('details')||learn().querySelectorAll('progress').length!==2)return false;
    }
    f.sensor.attributes.live.learning=original;${sync}return compact;
  `);
  assert.ok(checks.learningCompact);
  checks.overviewCards = await journey(`
    const tile=()=>p.shadowRoot.querySelector('.tile');
    const original=structuredClone(f.sensor),climate=structuredClone(f.climate);
    let good=tile().textContent.includes('Consigne')&&tile().textContent.includes('20 °C')
      &&tile().textContent.includes('19,7 °C')&&tile().querySelector('.tile-level').style.height==='42%';
    for(const [mode,label] of [['frost','Hors gel'],['eco','Éco'],['comfort','Confort'],['boost','Boost'],['custom','custom'],['none','Manuel']]){
      f.climate.attributes.preset_mode=mode;${sync}
      good&&=tile().textContent.includes(label)&&tile().classList.contains('mode-'+(mode==='custom'?'unknown':mode));
    }
    f.climate.state='off';${sync}good&&=tile().textContent.includes('Arrêt');
    Object.assign(f.climate,structuredClone(climate));
    for(const value of [0,null,-1,101]){
      f.sensor.attributes.live.power.applied_percent=value;${sync}
      good&&=tile().querySelector('.tile-level').style.height==='0%';
      good&&=value===0?tile().textContent.includes('0 %'):tile().textContent.includes('Commande indisponible');
    }
    f.sensor.last_updated=new Date(Date.now()-700000).toISOString();${sync}
    good&&=tile().textContent.includes('Publication ancienne')&&tile().querySelector('.tile-level').style.height==='0%';
    f.sensor.state='unavailable';${sync}good&&=tile().textContent.includes('Diagnostic indisponible');
    Object.assign(f.sensor,original);Object.assign(f.climate,climate);${sync}return good&&f.calls.length===0;
  `);
  assert.ok(checks.overviewCards);
  checks.overviewThemeSwitch = await journey(`
    const root=p.shadowRoot,header=root.querySelector('header'),card=root.querySelector('ha-card'),tile=card.querySelector('.tile');
    const theme={
      '--app-header-background-color':'rgb(29, 45, 70)',
      '--ha-card-background':'rgb(37, 54, 80)',
      '--ha-card-border-radius':'19px',
      '--primary-color':'rgb(136, 183, 247)',
    };
    const previous=p.getAttribute('style');
    try {
      for (const [name,value] of Object.entries(theme)) p.style.setProperty(name,value);
      // The native ha-card can transition to the new theme.
      card.getBoundingClientRect();
      await Promise.all(card.getAnimations().map(animation=>animation.finished));
      return header.querySelector('ha-menu-button')!==null
        && getComputedStyle(header).backgroundColor===theme['--app-header-background-color']
        && getComputedStyle(card).backgroundColor===theme['--ha-card-background']
        && getComputedStyle(card).borderRadius===theme['--ha-card-border-radius']
        && getComputedStyle(tile).borderRadius===theme['--ha-card-border-radius']
        && getComputedStyle(tile.querySelector('.tile-level')).backgroundColor===theme['--primary-color']
        && root.querySelector('.tile')===tile && tile.getAttribute('aria-pressed')==='true' && f.calls.length===0;
    } finally {
      if(previous===null)p.removeAttribute('style');else p.setAttribute('style',previous);
      card.getBoundingClientRect();
      await Promise.all(card.getAnimations().map(animation=>animation.finished));
    }
  `);
  assert.ok(checks.overviewThemeSwitch);
  // Render the overview with five synthetic thermostats; never a real HA state.
  await journey(`
    for(const [i,mode] of ['frost','eco','comfort','boost','none'].entries()){
      if(!i){f.climate.attributes.preset_mode=mode;f.climate.attributes.friendly_name='Chambre parents';continue;}
      const sensor=structuredClone(f.sensor),climate=structuredClone(f.climate);
      sensor.entity_id='sensor.overview_'+i;climate.entity_id='climate.overview_'+i;
      climate.attributes.specific_states.regulation_diagnostics=sensor.entity_id;
      climate.attributes.friendly_name=['','Cuisine','Chambre avec un nom particulièrement long','Salon','Bureau'][i];
      climate.attributes.preset_mode=mode;sensor.attributes.live.power.applied_percent=[0,15,45,80,0][i];
      f.hass.states[sensor.entity_id]=sensor;f.hass.states[climate.entity_id]=climate;
    }${sync}
  `);
  for(const theme of ['light','dark']){
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme}]});
    for(const [width,height] of [[1440,1000],[390,844],[320,844]]){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
      await evaluate('scrollTo(0,0)');await settle();
      assert.ok(await journey(`return document.documentElement.scrollWidth<=innerWidth&&[...p.shadowRoot.querySelectorAll('.tile')].every(t=>t.scrollWidth<=t.clientWidth+4);`),'Overview overflow '+width);
      const shot=await send('Page.captureScreenshot',{format:'png'});
      await writeFile(output+'/overview-'+theme+'-'+width+'.png',Buffer.from(shot.data,'base64'));
    }
  }

  await journey(`p.shadowRoot.querySelectorAll('.tile')[2].focus();`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  checks.overviewKeyboard = await journey(`await p.updateComplete;
    const tile=p.shadowRoot.querySelectorAll('.tile')[2];
    return tile.getAttribute('aria-pressed')==='true'&&p.shadowRoot.activeElement===tile&&f.calls.length===0;`);
  assert.ok(checks.overviewKeyboard);
  await journey(`p.shadowRoot.querySelector('.learning-details summary').focus();`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  checks.learningDetailsKeyboard = await journey(`return p.shadowRoot.querySelector('.learning-details').open;`);
  assert.ok(checks.learningDetailsKeyboard);
  for(const [width,height] of [[1440,1000],[390,844],[320,844]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    const bounds=await journey(`const learn=p.shadowRoot.querySelector('.learn');learn.querySelector('details').open=false;
      learn.scrollIntoView({block:'center'});const b=learn.getBoundingClientRect();return{x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height};`);
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{...bounds,scale:1}});
    await writeFile(output+'/monitoring-'+width+'.png',Buffer.from(shot.data,'base64'));
  }
  await journey(`
    for(const key of Object.keys(f.hass.states))if(key.includes('overview_'))delete f.hass.states[key];
    f.climate.attributes.preset_mode='comfort';f.climate.attributes.friendly_name='Salon';${sync}
  `);
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});

  checks.journeyMaintenance = await journey(`
    const saved=structuredClone(f.sensor.attributes.live),target=f.climate.attributes.temperature;
    const live=f.sensor.attributes.live;
    f.climate.attributes.temperature=19;
    Object.assign(live,{control:{mode:'smartpi',phase:'Stable',in_deadband:false},calibration:{state:'Idle'},
      setpoint:{filtered_setpoint:19,trajectory_active:false,boost_active:false},
      power:{ff_percent:14.2,pi_percent:-6.1,command_percent:8.1,applied_percent:8.1,hold_percent:0}});
    ${sync}
    const visible=r.querySelector('.maintenance')?.textContent.includes('Chauffe de maintien')&&r.querySelector('.maintenance')?.textContent.includes('14,2');
    live.setpoint.trajectory_active=true;${sync}
    const hidden=!r.querySelector('.maintenance');
    f.sensor.attributes.live=saved;f.climate.attributes.temperature=target;${sync}
    return visible&&hidden&&f.calls.length===0;
  `);
  assert.ok(checks.journeyMaintenance);
  checks.journeyEffortProportion = await journey(`
    const results=[];
    for(const percent of [0,15,68,100]){
      f.sensor.attributes.live.power.applied_percent=percent;${sync}
      const meter=r.querySelector('[role=meter]'),arrow=r.querySelector('.effort-arrow');
      results.push(meter?.getAttribute('aria-valuenow')===String(percent)&&
        (percent===0?!arrow:Math.abs(arrow.getBoundingClientRect().width/meter.getBoundingClientRect().width-percent/100)<.001));
    }
    f.sensor.attributes.live.power.applied_percent=42;${sync}return results.every(Boolean)&&getComputedStyle(r.querySelector('.effort-arrow')).clipPath!=='none';
  `);
  assert.ok(checks.journeyEffortProportion);
  checks.journeyAttributeTiming = await journey(`
    const updated=f.climate.last_updated,changed=f.climate.last_changed,source=f.sensor.last_updated;
    const results=[];
    f.climate.last_changed=new Date(Date.now()-60000).toISOString();
    for(let i=0;i<5;i++){
      f.climate.last_updated=new Date(Date.now()+i+1).toISOString();
      f.climate.attributes.hvac_action=i%2?'idle':'heating';${sync}
      results.push(!!r.querySelector('.effort-arrow')&&r.querySelector('[role=meter]')?.getAttribute('aria-valuenow')==='42'&&
        r.querySelector('.setpoint-position').textContent.includes('Encore')&&!r.querySelector('.eta'));
    }
    f.climate.state='cool';f.climate.last_changed=new Date(Date.now()+20).toISOString();${sync}
    results.push(!r.querySelector('[role=meter]')&&!r.querySelector('.return-chevron'));
    f.sensor.last_updated=new Date(Date.now()+30).toISOString();${sync}
    results.push(!!r.querySelector('.effort-arrow.reverse'));
    f.climate.state='heat';f.climate.last_updated=updated;f.climate.last_changed=changed;
    f.climate.attributes.hvac_action='heating';f.sensor.last_updated=source;${sync}
    return results.every(Boolean)&&f.calls.length===0;
  `);
  assert.ok(checks.journeyAttributeTiming);
  checks.journeyOvershootAndZero = await journey(`
    f.sensor.attributes.live.temperature.indoor=20.3;f.sensor.attributes.live.power.applied_percent=12;${sync}
    const positive=r.querySelector('.return-chevron')?.dataset.direction==='left'&&r.querySelector('.setpoint-position').textContent.includes('+0,3')&&
      !r.querySelector('.effort-arrow').classList.contains('reverse')&&r.querySelector('[role=meter]').getAttribute('aria-valuenow')==='12';
    f.sensor.attributes.live.power.applied_percent=0;${sync}
    const zero=!r.querySelector('.effort-arrow')&&r.querySelector('.return-chevron')?.dataset.direction==='left';
    f.sensor.attributes.live.temperature.indoor=20;${sync}
    const aligned=!!r.querySelector('.aligned-mark')&&!r.querySelector('.return-chevron')&&r.querySelector('.setpoint-position').textContent.includes('À la consigne affichée');
    f.climate.state='cool';f.sensor.attributes.live.temperature.indoor=19.7;f.sensor.attributes.live.power.applied_percent=68;${sync}
    const cool=r.querySelector('.return-chevron')?.dataset.direction==='right'&&!!r.querySelector('.effort-arrow.reverse');
    f.climate.state='heat';f.sensor.attributes.live.temperature.indoor=19.2;f.sensor.attributes.live.power.applied_percent=42;${sync}
    f.sensor.last_updated=new Date(Date.now()+1).toISOString();${sync}
    return positive&&zero&&aligned&&cool&&f.calls.length===0;
  `);
  assert.ok(checks.journeyOvershootAndZero);
  checks.journeyEffortMissing = await journey(`
    const oldTime=f.sensor.last_updated;const results=[];
    for(const value of [null,-1,101]){f.sensor.attributes.live.power.applied_percent=value;${sync}results.push(!r.querySelector('[role=meter]')&&!r.querySelector('.effort-arrow'));}
    f.sensor.attributes.live.power.applied_percent=42;f.sensor.last_updated=new Date(Date.now()-601000).toISOString();${sync}
    results.push(!r.querySelector('[role=meter]')&&!r.querySelector('.return-chevron'));
    f.sensor.last_updated=oldTime;${sync}return results.every(Boolean)&&!!r.querySelector('[role=meter]');
  `);
  assert.ok(checks.journeyEffortMissing);
  checks.journeyEffortExpiry = await journey(`
    const source=f.sensor.last_updated,climateTime=f.climate.last_updated;
    f.climate.last_updated=new Date(Date.now()-601000).toISOString();f.sensor.last_updated=new Date(Date.now()-599700).toISOString();${sync}
    const visible=!!r.querySelector('[role=meter]');await new Promise(resolve=>setTimeout(resolve,400));await j.updateComplete;
    const expired=!r.querySelector('[role=meter]');f.climate.last_updated=climateTime;f.sensor.last_updated=source;${sync}return visible&&expired;
  `);
  assert.ok(checks.journeyEffortExpiry);
  checks.journeyKeyboardFocus = await journey(`const input=r.querySelector('input');input.focus();const style=getComputedStyle(input);return r.activeElement===input&&style.outlineStyle==='solid'&&parseFloat(style.outlineWidth)>=3;`);
  assert.ok(checks.journeyKeyboardFocus);
  checks.journeyEtaAbsent = await journey(`
    const twin=f.sensor.attributes.live.analysis.twin;const results=[];
    for(const patch of [{twin_model_reliable:false},{twin_status:'unavailable'},{eta_s:null},{eta_reason:'too_far'},{twin_warming_up:true}]){
      const old={...twin};Object.assign(twin,patch);${sync}results.push(!r.querySelector('.eta'));Object.assign(twin,old);
    }${sync}return results.every(Boolean)&&!!r.querySelector('.eta');
  `);
  assert.ok(checks.journeyEtaAbsent);
  checks.journeyPreview = await journey(`
    const eco=[...r.querySelectorAll('.preset')].find(b=>b.textContent.includes('Éco'));eco.click();await j.updateComplete;
    const preview=r.querySelector('.preview')?.textContent.includes('17')&&!r.querySelector('.eta')&&f.calls.length===0&&r.querySelector('.destination').textContent.includes('20')&&r.querySelector('.setpoint-position').textContent.includes('Encore 0,8')&&r.querySelector('[role=meter]').getAttribute('aria-valuenow')==='42';
    r.querySelector('.actions button').click();await j.updateComplete;return preview&&!r.querySelector('.preview')&&!!r.querySelector('.eta');
  `);
  assert.ok(checks.journeyPreview);
  await journey(`r.querySelector('input').focus();`);
  await send("Input.dispatchKeyEvent", {type:"keyDown",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
  await send("Input.dispatchKeyEvent", {type:"keyUp",key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
  checks.journeyKeyboard = await journey(`await j.updateComplete;return j.choice?.kind==='temperature'&&j.choice.value===20.5&&f.calls.length===0;`);
  assert.ok(checks.journeyKeyboard);
  checks.journeyStale = await journey(`f.climate.attributes.temperature=21;${sync}return !j.choice&&!r.querySelector('.preview')&&f.calls.length===0;`);
  assert.ok(checks.journeyStale);
  checks.journeyApply = await journey(`
    [...r.querySelectorAll('.preset')].find(b=>b.textContent.includes('Éco')).click();await j.updateComplete;
    r.querySelector('.apply').click();await j.updateComplete;await new Promise(resolve=>setTimeout(resolve,0));await j.updateComplete;
    return f.calls.length===1&&JSON.stringify(f.calls[0])===JSON.stringify(['climate','set_preset_mode',{entity_id:'climate.demo_salon',preset_mode:'eco'}])&&r.querySelector('.destination').textContent.includes('21')&&!j.choice;
  `);
  assert.ok(checks.journeyApply);
  checks.journeyTemperature = await journey(`
    r.querySelector('[aria-label="Augmenter la température"]').click();await j.updateComplete;r.querySelector('.apply').click();
    await new Promise(resolve=>setTimeout(resolve,0));await j.updateComplete;
    return f.calls.length===2&&JSON.stringify(f.calls[1])===JSON.stringify(['climate','set_temperature',{entity_id:'climate.demo_salon',temperature:21.5}]);
  `);
  assert.ok(checks.journeyTemperature);
  checks.journeyRefused = await journey(`
    f.setReject(true);r.querySelector('[aria-label="Augmenter la température"]').click();await j.updateComplete;r.querySelector('.apply').click();
    await new Promise(resolve=>setTimeout(resolve,0));await j.updateComplete;
    return f.calls.length===3&&r.querySelector('[role=status]').textContent.includes('refusée')&&!!r.querySelector('.preview');
  `);
  assert.ok(checks.journeyRefused);
  checks.journeyPending = await journey(`
    f.setReject(false);let resolve;f.setPending(new Promise(r=>resolve=r));r.querySelector('.apply').click();await j.updateComplete;
    r.querySelector('.apply').click();await new Promise(resolve=>setTimeout(resolve,0));const blocked=f.calls.length===4&&r.querySelector('.apply').disabled;
    f.climate.entity_id='climate.other';f.climate.attributes.specific_states.regulation_diagnostics='sensor.other';${sync}
    resolve();await new Promise(r=>setTimeout(r,0));await j.updateComplete;f.setPending(undefined);
    return blocked&&!r.querySelector('.preview')&&!r.querySelector('.eta')&&!r.querySelector('[role=status]').textContent.includes('Demande envoyée');
  `);
  assert.ok(checks.journeyPending);
  await journey(`f.climate.entity_id='climate.demo_salon';f.climate.attributes.specific_states.regulation_diagnostics=f.sensor.entity_id;f.climate.attributes.temperature=20;${sync}f.sensor.last_updated=new Date(Date.now()+1).toISOString();${sync}`);
  checks.journeyResponsive = {};
  for (const [width,height] of [[1440,1000],[390,844],[320,800]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    await settle();
    const bounds=await journey(`j.scrollIntoView({block:'start'});const b=j.getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height};`);
    const capture=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{...bounds,scale:1}});
    await writeFile(output+`/thermal-${width}.png`,Buffer.from(capture.data,'base64'));
    checks.journeyResponsive[width]=await journey(`return document.documentElement.scrollWidth<=innerWidth&&[...r.querySelectorAll('button')].filter(b=>!b.disabled).every(b=>b.getBoundingClientRect().height>=44);`);
    assert.ok(checks.journeyResponsive[width]);
  }
  for (const [scene,width,height,temp,percent,mode] of [
    ['heating',1440,1000,19.2,68,'heat'],['overshoot',390,844,20.3,12,'heat'],
    ['overshoot-zero',320,800,20.3,0,'heat'],['aligned',390,844,20,0,'heat'],['cooling',390,844,19.7,68,'cool']
  ]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    await journey(`f.climate.state='${mode}';f.sensor.attributes.live.temperature.indoor=${temp};f.sensor.attributes.live.power.applied_percent=${percent};Object.assign(f.sensor.attributes.live.analysis.twin,{eta_s:${scene === 'heating' ? 2100 : 'null'},eta_reason:'${scene === 'heating' ? 'ok' : 'unavailable'}'});f.sensor.last_updated=new Date(Date.now()+1).toISOString();${sync}`);
    await settle();
    const bounds=await journey(`j.scrollIntoView({block:'start'});const b=j.getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height};`);
    const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{...bounds,scale:1}});
    await writeFile(output+'/effort-'+scene+'.png',Buffer.from(shot.data,'base64'));
    assert.ok(await journey(`return document.documentElement.scrollWidth<=innerWidth;`),'Effort scene overflow '+scene);
  }
  await journey(`f.climate.state='heat';f.sensor.attributes.live.temperature.indoor=19.2;f.sensor.attributes.live.power.applied_percent=42;Object.assign(f.sensor.attributes.live.analysis.twin,{eta_s:2100,eta_reason:'ok'});${sync}`);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'},{name:'prefers-reduced-motion',value:'reduce'}]});
  await settle();
  const darkBounds=await journey(`const b=j.getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height};`);
  const dark=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{...darkBounds,scale:1}});
  await writeFile(output+'/thermal-dark-390.png',Buffer.from(dark.data,'base64'));
  checks.observatoryRemoved = await journey(`
    return !p.shadowRoot.querySelector('smartpi-observatory,smartpi-orphan-notebooks')
      &&!customElements.get('smartpi-observatory')&&!customElements.get('smartpi-response-episodes')
      &&f.reads.every(message=>message.type==='history/history_during_period');
  `);
  assert.ok(checks.observatoryRemoved);
  checks.authorityAndAdvice = await journey(`
    f.climate.state='off';f.climate.attributes.specific_states.hvac_off_reason='hvac_off_window_detection';${sync}
    const authority=r.querySelector('.authority').textContent.includes('Fenêtre ouverte');
    f.climate.state='heat';delete f.climate.attributes.specific_states.hvac_off_reason;f.sensor.attributes.live.power.applied_percent=100;${sync}
    r.querySelector('[aria-label="Augmenter la température"]').click();await j.updateComplete;
    const valid=authority&&r.querySelector('.advice').textContent.includes('déjà à 100');
    r.querySelector('.actions button').click();f.sensor.attributes.live.power.applied_percent=42;${sync}return valid;
  `);
  assert.ok(checks.authorityAndAdvice);
  checks.journeyLocked = await journey(`f.climate.attributes.specific_states.is_locked=true;${sync}return !r.querySelector('input')&&[...r.querySelectorAll('button')].every(b=>b.disabled);`);
  assert.ok(checks.journeyLocked);
  checks.journeyMissing = await journey(`f.sensor.state='unavailable';${sync}return !r.querySelector('.eta')&&!r.querySelector('input')&&r.querySelector('.measured').textContent.includes('—')&&document.documentElement.scrollWidth<=innerWidth;`);
  assert.ok(checks.journeyMissing);
  await send('Page.navigate',{url:'http://127.0.0.1:8765/frontend/tests/thermal-browser.html'});
  for(let n=0;n<50;n++){if(await evaluate("!!window.thermalFixture?.panel.shadowRoot.querySelector('smartpi-thermal-journey')?.shadowRoot"))break;await pause(100);}
  checks.twinScene = await journey(`
    const live=f.sensor.attributes.live;
    f.climate.attributes.temperature=19;f.climate.attributes.hvac_action='idle';
    Object.assign(live,{control:{mode:'smartpi',phase:'Stable',in_deadband:false},calibration:{state:'Idle'},
      setpoint:{filtered_setpoint:19,trajectory_active:false,boost_active:false},
      power:{ff_percent:14.2,pi_percent:-6.1,command_percent:8.1,applied_percent:8.1,hold_percent:0}});
    Object.assign(live.analysis.twin,{twin_T_hat:19.34,twin_T_pred:19.35,eta_s:null,eta_reason:'unreachable'});
    ${sync}
    // A fresh diagnostic after the target change releases the waiting state.
    f.sensor.last_updated=new Date(Date.now()+1).toISOString();${sync}
    return !!r.querySelector('.twin-arrow')&&r.textContent.includes('chauffe maximale')&&r.textContent.includes('Chauffe de maintien')&&!r.querySelector('.eta')&&f.calls.length===0;
  `);
  assert.ok(checks.twinScene);
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});
  for(const [width,height] of [[1440,1000],[390,844],[320,844]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    await journey(`j.scrollIntoView({block:'start'});`);await settle();
    assert.ok(await journey(`return document.documentElement.scrollWidth<=innerWidth&&r.querySelector('.twin-signal').getBoundingClientRect().right<=innerWidth;`));
    const shot=await send('Page.captureScreenshot',{format:'png'});
    await writeFile(output+'/twin-'+width+'.png',Buffer.from(shot.data,'base64'));
  }
  checks.twinUnavailable = await journey(`f.sensor.attributes.live.analysis.twin.twin_model_reliable=false;${sync}return !r.querySelector('.twin-arrow')&&!r.querySelector('.eta')&&r.textContent.includes('modèle fiable');`);
  assert.ok(checks.twinUnavailable);

  checks.evidenceViews = await evaluate(`(async()=>{
    const wrap=document.createElement('div');wrap.id='evidence-scene';wrap.style.cssText='padding:20px;max-width:1220px;margin:auto;color:var(--primary-text-color);background:var(--card-background-color)';
    const c=document.createElement('smartpi-room-comparison');
    const end=Date.now()/1000;
    const samples=(unit,offset)=>Array.from({length:40},(_,i)=>({time:end-3600+i*90,state:'stable',unit,context:unit,live:{},history:{temperature:{indoor:19+offset+Math.sin(i/5)*.4},setpoint:{filtered_setpoint:20},power:{applied_percent:i===20?null:10+i}}}));
    c.rooms=[{id:'a',name:'Cuisine — démonstration',unit:'°C',samples:samples('°C',0)},{id:'b',name:'Salon — démonstration',unit:'°C',samples:samples('°C',.3)},{id:'c',name:'Pièce en Fahrenheit',unit:'°F',samples:samples('°F',0)}];c.end=end;
    wrap.append(c);document.body.prepend(wrap);await c.updateComplete;
    c.shadowRoot.querySelector('details').open=true;
    const groups=c.shadowRoot.querySelectorAll('.rooms');
    const ok=groups.length===2&&c.shadowRoot.querySelectorAll('svg').length===3;
    window.evidenceScene={wrap,c};return ok;
  })()`);
  assert.ok(checks.evidenceViews);
  for(const theme of ['light','dark']){
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:theme},{name:'prefers-reduced-motion',value:'reduce'}]});
    for(const [width,height] of [[1440,1000],[390,844],[320,844]]){
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
      const b=await evaluate(`(()=>{const e=evidenceScene.wrap;e.scrollIntoView({block:'start'});const b=e.getBoundingClientRect();return {x:b.x+scrollX,y:b.y+scrollY,width:b.width,height:b.height};})()`);
      assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Evidence overflow '+width);
      const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{...b,scale:1}});
      await writeFile(output+'/evidence-'+theme+'-'+width+'.png',Buffer.from(shot.data,'base64'));
    }
  }
  await evaluate('evidenceScene.wrap.remove();delete window.evidenceScene;');
  await send("Page.navigate", {url: "http://127.0.0.1:8765/frontend/tests/visual-browser.html"});
  await waitLoaded();
  await send("Emulation.setEmulatedMedia", {features: [{name: "prefers-color-scheme", value: "light"}]});
  await send("Emulation.setDeviceMetricsOverride", {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
  await run(`
    const state = fixture.hass.states['sensor.atelier'];
    const now = Date.now() / 1000;
    const legacy = {lu: now - 120, s: 'Stable', a: {schema_version: 2, history: state.attributes.history}};
    const history = {
      temperature: {indoor: 19.25, setpoint: 21, anticipated: 19.75},
      power: {command_percent: 8, applied_percent: 8, p_percent: 5, i_percent: 0, pi_percent: 5, ff_percent: 3},
      control: {phase: 'Learning', kp: 0.1, ki: 0.005},
      model: {a: 0.012, b: 0.00042, dead_time_s: 20, response_time_constant_s: 90},
    };
    const v1 = {lu: now - 60, s: 'Learning', a: {schema_version: 2, history}};
    const live = {...history,
      control: {...history.control, mode: 'smartpi'},
      learning: {start: {mode: 'direct', pulse: 'full power', pulses_done: 0}},
      calibration: {state: 'idle'},
      analysis: {control: {anticipation_horizon_s: 65, deadband_integral_percent: 25}},
    };
    fixture.language = language => ({...fixture.hass, locale: {language}, states: {
      ...fixture.hass.states, [state.entity_id]: {...state, last_updated: new Date().toISOString(),
        attributes: {...state.attributes, live, history}},
    }, callWS: async message => {
      if (message.type !== 'history/history_during_period') throw Error('Unexpected request');
      if (window.historyMode === 'malformed') return null;
      const rows = [legacy, v1].filter(row => row.lu >= Date.parse(message.start_time) / 1000
        && row.lu <= Date.parse(message.end_time) / 1000);
      return {[state.entity_id]: rows};
    }});
    p.hass = fixture.language('en-US');
    await p.updateComplete; await v.updateComplete; await v.load(); await v.updateComplete;
  `);
  checks.v1EnglishMixedRecorder = await run(`
    const c = root.querySelector('smartpi-time-chart');
    await c.updateComplete;
    const legend = c.shadowRoot.querySelector('.publication-values').textContent;
    const series = c.shadowRoot.querySelectorAll('.series-controls button');
    series[0].click(); await c.updateComplete;
    return {
      mixedErrors: [...root.querySelectorAll("smartpi-time-chart")].some(chart=>
        chart.curves.map(c=>c.path).join(",")==="error.filtered,error.published"),
      mixedProjection: !!root.querySelector('smartpi-diagnostic-projection[kind="scatter"]').projection.mixedReferences,
      mixedDistribution: !root.querySelector("smartpi-error-distribution").shadowRoot.querySelector(".bars"),
      mixed: c.curves.some(curve => curve.label === 'Filtered setpoint') && c.curves.some(curve => curve.label === 'Setpoint'),
      anticipated: c.curves.some(curve => curve.label === 'Anticipated temperature'),
      legend: legend.includes('19.25'),
      hidden: series[0].getAttribute('aria-pressed') === 'false',
      noTwin: !p.shadowRoot.querySelector('smartpi-thermal-journey').shadowRoot.querySelector('.twin-signal'),
      mobile: document.documentElement.scrollWidth <= innerWidth,
    };
  `);
  assert.ok(Object.values(checks.v1EnglishMixedRecorder).every(Boolean), JSON.stringify(checks.v1EnglishMixedRecorder));
  const english = await send("Page.captureScreenshot", {format: "png"});
  await writeFile(output + "/v1-english-390.png", Buffer.from(english.data, "base64"));

  checks.v1FrenchLocaleAndVisibility = await run(`
    p.hass = fixture.language('fr-FR');
    await p.updateComplete; await v.updateComplete;
    const c = root.querySelector('smartpi-time-chart'); await c.updateComplete;
    return c.shadowRoot.querySelector('.series-controls button').getAttribute('aria-pressed') === 'false'
      && c.shadowRoot.querySelector('.publication-values').textContent.includes('19,25')
      && c.heading === 'Températures et consigne';
  `);
  assert.ok(checks.v1FrenchLocaleAndVisibility);
  checks.englishDirectAndRecorderError = await run(`
    p.hass = fixture.language('en-US');
    await p.updateComplete;
    v.tab = 'regulation'; v.expert = true;
    await v.updateComplete;
    const diagram = root.querySelector('smartpi-control-diagram'); await diagram.updateComplete;
    const chain = root.querySelector('smartpi-command-chain'); await chain.updateComplete;
    const direct = /learning pulse/i.test(diagram.shadowRoot.querySelector('.route-badge').textContent)
      && [...diagram.shadowRoot.querySelectorAll('svg .inactive')].some(block => block.getAttribute('aria-label').includes('Bypassed'))
      && !chain.shadowRoot.textContent.includes('FF3');
    window.historyMode = 'malformed';
    await v.load(); await v.updateComplete;
    return direct && root.textContent.includes('Recorder response format not recognised.')
      && document.documentElement.scrollWidth <= innerWidth && fixture.counts.writes === 0;
  `);
  assert.ok(checks.englishDirectAndRecorderError);
  checks.v1ControlAndModelPanels = await run(`
    window.historyMode = '';
    const hass = fixture.language('fr-FR');
    const live = hass.states['sensor.atelier'].attributes.live;
    live.learning.start.pulse = 'none';
    live.temperature.outdoor = 0;
    live.feedforward = {source: 'learned model'};
    live.analysis.feedforward = {reason: 'ff_none'};
    live.room_model = {used_by_regulation: false, status: 'learning'};
    p.hass = hass;
    await p.updateComplete; await v.updateComplete;
    const diagram = root.querySelector('smartpi-control-diagram');
    const chain = root.querySelector('smartpi-command-chain');
    await Promise.all([diagram.updateComplete, chain.updateComplete]);
    const d = diagram.shadowRoot;
    const tile = d.querySelector('.snapshot > div:nth-child(2)');
    const setpoint = tile.querySelector('dt').textContent === 'Consigne'
      && tile.querySelector('dd').textContent === '21 °C'
      && tile.textContent.includes('+1,75 °C');
    const outdoor = !!d.querySelector('svg .outdoor-input')
      && [...d.querySelectorAll('svg .block')].some(block => block.getAttribute('aria-label').includes('Température extérieure : 0 °C'));
    const chainV1 = !/FF[123]|Consigne filtrée/.test(chain.shadowRoot.textContent)
      && !d.textContent.includes('Consigne filtrée');
    v.tab = 'model'; await v.updateComplete;
    const v1Model = root.textContent.includes('Modèle A/B (1R1C)') && root.textContent.includes('Modèle de pièce expérimental')
      && root.textContent.includes('Constante de temps de l’émetteur') && !root.textContent.includes('Thermal Twin');
    v.tab = 'learning'; await v.updateComplete;
    const v1Learning = !root.textContent.includes('Temps morts actuels · chauffe');
    return {setpoint, outdoor, chainV1, v1Model, v1Learning};
  `);
  assert.ok(Object.values(checks.v1ControlAndModelPanels).every(Boolean), JSON.stringify(checks.v1ControlAndModelPanels));
  checks.optionalDiagnostics = await run(`
    const hass = fixture.language('en-US');
    const live = hass.states['sensor.atelier'].attributes.live;
    live.learning.start.pulse = 'none';
    live.learning.block_reason = null;
    live.water = {mode: 'off', water_temperature: null, water_too_cold: false};
    live.model.tau_reliable = false;
    live.model.tau_min = 9999;
    delete live.model.dead_time_s;
    delete live.model.response_time_constant_s;
    delete live.temperature.outdoor;
    p.hass = hass;
    await p.updateComplete; await v.updateComplete;
    const sections = [...p.shadowRoot.querySelectorAll('.details-list summary')];
    const optional = !sections.some(item => item.textContent.includes('Hydronic heating'))
      && !p.shadowRoot.querySelector('.learn').textContent.includes('Pause reason')
      && !p.shadowRoot.querySelector('.details-list').textContent.includes('9999');
    v.tab = 'model'; await v.updateComplete;
    const waiting = root.textContent.includes('SmartPI has yet to publish response model delays.')
      && !root.textContent.includes('9999');
    v.tab = 'evolution'; await v.updateComplete;
    const time = v.range[1] - 25;
    v.recorder = [{time, state: 'stable', live: {}, history: {
      temperature: {indoor: 18.91, setpoint: 19.5, anticipated: null},
      power: {applied_percent: 0, command_percent: 0},
      learning: {block_reason: null},
    }}];
    v.inspection = {entityId: v.diagnostic.entityId, recorder: true, time};
    v.block = 'ff';
    await v.updateComplete;
    const inspection = root.querySelector('.publication').textContent;
    return optional && waiting && inspection.includes('0 %') && !inspection.includes('Not archived')
      && !inspection.includes('Pause reason') && !inspection.includes('FF3');
  `);
  assert.ok(checks.optionalDiagnostics);
  checks.learningBarsAndLocales = await run(`
    const hass = fixture.language('fr-FR');
    const live = hass.states['sensor.atelier'].attributes.live;
    Object.assign(live.learning, {stage: 'monitoring', emea_samples_a: 31, emea_samples_b: 28, history_target: 31});
    const sample = (date, a, b) => ({
      time: Date.parse(date) / 1000, state: 'stable', context: 'heat', history: {},
      live: {temperature: {setpoint: 21}, learning: {emea_samples_a: a, emea_samples_b: b}},
    });
    const dates = [
      sample('2026-12-03T12:00:00Z', 30, 27),
      sample('2026-12-04T12:00:00Z', 31, 27),
      sample('2026-12-05T12:00:00Z', 31, 28),
    ];
    const original = p.sessionHistory.get.bind(p.sessionHistory);
    p.sessionHistory.get = id => id === 'sensor.atelier' ? dates : original(id);
    const panel = p.shadowRoot;
    const gauge = id => panel.querySelector('[data-learning="' + id + '"]');
    p.hass = hass; await p.updateComplete;
    const values = gauge('A').querySelector('progress').max === 31 && gauge('A').querySelector('progress').value === 31
      && gauge('B').querySelector('progress').value === 28;
    const french = gauge('A').querySelector('.learning-dates').textContent.includes('03/12/26 au 04/12/26')
      && gauge('B').querySelector('.learning-dates').textContent.includes('04/12/26 au 05/12/26');
    p.hass = fixture.language('en-US'); await p.updateComplete;
    const english = gauge('A').querySelector('.learning-dates').textContent.includes('12/03/26 to 12/04/26')
      && gauge('B').querySelector('.learning-dates').textContent.includes('12/04/26 to 12/05/26');
    p.sessionHistory.get = original;
    return {values, french, english};
  `);
  assert.ok(Object.values(checks.learningBarsAndLocales).every(Boolean), JSON.stringify(checks.learningBarsAndLocales));

  checks.smartpi11Summary = await run(`
    const hass = fixture.language('fr-FR');
    const attrs = hass.states['sensor.atelier'].attributes;
    const live = attrs.live;
    live.summary = {step: 'learning', step_progress_percent: 0, activity: 'approaching setpoint', waiting_for: 'setpoint changes'};
    Object.assign(live.learning, {stage: 'learning', block_reason: null, last_reason: 'skip: waiting for water sample'});
    live.learning.start.stage_limit = 'no values kept in 3 days';
    live.valve = {opening_remap_compensated: false};
    p.hass = hass; await p.updateComplete;
    const panel = p.shadowRoot;
    const area = () => panel.querySelector('.learning-summary');
    const field = path => panel.querySelector('[title="' + path + '"]');
    const bar = area().querySelector('progress');
    const learning = bar.value === 0 && bar.getAttribute('aria-label') === 'Progression de l’étape'
      && area().textContent.includes('Changements de consigne') && area().textContent.includes('Approche de la consigne')
      && !panel.querySelector('.learn > details').open && !!panel.querySelector('.learn details [data-learning="A"]');
    const details = field('valve.opening_remap_compensated').textContent.includes('Non')
      && field('learning.start.stage_limit').textContent.includes('trois jours')
      && field('learning.last_reason').textContent.includes('échantillon');
    const comparison = panel.querySelector('smartpi-room-comparison');
    await comparison.updateComplete;
    const overview = comparison.rooms.find(room => room.id === 'sensor.atelier').reading.reason === 'Changements de consigne';
    live.valve.opening_remap_compensated = true;
    live.summary = {step: 'ready', activity: 'at setpoint', step_progress_percent: null, waiting_for: null};
    live.learning.block_reason = 'heating unavailable';
    p.hass = {...hass, locale: {language: 'en-US'}}; await p.updateComplete;
    const ready = !area().querySelector('progress') && area().textContent.includes('At setpoint')
      && !area().textContent.includes('Heating unavailable')
      && panel.querySelector('.learn').textContent.includes('Model ready')
      && field('learning.block_reason').textContent.includes('Heating unavailable')
      && field('valve.opening_remap_compensated').textContent.includes('Yes');
    delete live.summary;
    delete live.learning.start.stage_limit;
    delete live.valve;
    p.hass = {...hass}; await p.updateComplete;
    const fallback = !area() && !field('learning.start.stage_limit') && !field('valve.opening_remap_compensated')
      && panel.querySelector('.learn').textContent.includes('Collecte du modèle');
    live.summary = {step: 'learning', step_progress_percent: 85, activity: 'approaching setpoint', waiting_for: 'setpoint changes'};
    live.learning.block_reason = null;
    const now = Date.now() / 1000;
    const third = {lu: now - 20, s: 'stable', a: {schema_version: 2, history: {...attrs.history,
      learning: {stage: 'learning', block_reason: null, last_reason: 'skip: waiting for water sample'}}}};
    p.hass = {...hass, callWS: async message => {
      const rows = await hass.callWS(message);
      if (third.lu >= Date.parse(message.start_time) / 1000 && third.lu <= Date.parse(message.end_time) / 1000)
        rows['sensor.atelier'].push(third);
      return rows;
    }};
    v.tab = 'evolution'; v.preferSession = false;
    await p.updateComplete; await v.updateComplete; await v.load(); await v.updateComplete;
    const mixed = v.recorder.length === 3 && v.recorder[0].history.setpoint.filtered_setpoint != null
      && v.recorder[1].history.temperature.setpoint != null && v.recorder[2].history.learning.stage === 'learning'
      && v.recorder.every(sample => !sample.live.summary);
    return {learning, details, overview, ready, fallback, mixed};
  `);
  assert.ok(Object.values(checks.smartpi11Summary).every(Boolean), JSON.stringify(checks.smartpi11Summary));
  await run("p.shadowRoot.querySelector('.learn > details > summary').focus();");
  await send("Input.dispatchKeyEvent", {type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r"});
  await send("Input.dispatchKeyEvent", {type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13});
  checks.smartpi11Summary.keyboard = await run(`
    const details = p.shadowRoot.querySelector('.learn > details');
    const focused = p.shadowRoot.activeElement === details.querySelector('summary');
    const opened = details.open;
    details.open = false;
    return focused && opened;
  `);
  assert.ok(checks.smartpi11Summary.keyboard);
  for (const theme of ["light", "dark"]) {
    await send("Emulation.setEmulatedMedia", {features: [{name: "prefers-color-scheme", value: theme}]});
    for (const [width, height] of [[1440, 1000], [390, 844], [320, 844]]) {
      await send("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor: 1, mobile: width < 500});
      assert.ok(await run(`
        const area = p.shadowRoot.querySelector('.learning-summary');
        area.scrollIntoView({block: 'center'});
        const color = getComputedStyle(area.querySelector('p')).color;
        const bounds = area.getBoundingClientRect();
        return color === getComputedStyle(document.documentElement).getPropertyValue('--secondary-text-color').trim()
          .replace(/^#(..)(..)(..)$/, (_, ...hex) => 'rgb(' + hex.slice(0, 3).map(value => parseInt(value, 16)).join(', ') + ')')
          && bounds.left >= 0 && bounds.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
      `), "SmartPI 1.1 summary layout " + theme + " " + width);
      if (width === 390) {
        const shot = await send("Page.captureScreenshot", {format: "png"});
        await writeFile(output + "/smartpi11-summary-" + theme + ".png", Buffer.from(shot.data, "base64"));
      }
    }
  }
  await send("Emulation.setEmulatedMedia", {features: [{name: "prefers-color-scheme", value: "light"}]});
  await send("Emulation.setDeviceMetricsOverride", {width: 390, height: 844, deviceScaleFactor: 1, mobile: true});
  await run("p.hass = fixture.language('en-US'); await p.updateComplete; await v.updateComplete;");

  checks.deadband = await run(`
    p.hass = fixture.language('en-US'); await p.updateComplete;
    v.tab = 'evolution';
    v.preferSession = true;
    v.inspection = undefined;
    const time = v.range[1] - 25;
    const history = {temperature: {setpoint: 20, indoor: 19.75}};
    const sample = (time, inside) => ({
      time, state: 'stable', hvacMode: 'heat', unit: '°C', history,
      live: {control: {mode: 'smartpi', in_deadband: inside},
        model: {tau_reliable: true},
        analysis: {control: {error_filtered: .1, near_band_below_deg: .2, near_band_above_deg: .08}}},
    });
    v.session = [sample(time - 10, false), sample(time, true)];
    await v.updateComplete;
    const wrap = root.querySelector('.deadband');
    const lazy = wrap.querySelectorAll('smartpi-time-chart').length === 0;
    wrap.open = true;
    await new Promise(resolve => setTimeout(resolve, 50));
    await v.updateComplete;
    const charts = () => [...wrap.querySelectorAll('smartpi-time-chart')];
    const [state, deviations] = charts();
    const session = state.heading === 'Published deadband state' && state.curves[0].states[1] === 'Inside deadband'
      && state.shadowRoot.querySelector('.publication-values').textContent.includes('Inside deadband')
      && state.plot.data[1].join(',') === '0,1'
      && deviations.curves.map(c => c.path).join(',') === 'band.deviation,band.filtered,band.below,band.above'
      && deviations.plot.data[3][0] === .2 && deviations.plot.data[4][0] === -.08;
    v.preferSession = false;
    v.recorderEntity = v.diagnostic.entityId;
    v.recorder = [{time, state: 'stable', history, live: {}}];
    await v.updateComplete;
    const recorder = charts().length === 1 && charts()[0].heading === 'Deviations around setpoint'
      && wrap.textContent.includes('This window has no recorded deadband state.')
      && wrap.querySelector('button').textContent.includes('Observe deadband in this session');
    return {lazy, session, recorder};
  `);
  assert.ok(Object.values(checks.deadband).every(Boolean), JSON.stringify(checks.deadband));

  checks.publicQuietPeriods = await run(`
    const hass = fixture.language('en-US');
    const live = hass.states['sensor.atelier'].attributes.live;
    live.room_model = {quiet_periods: {count: 3, last: {
      start: '2026-12-03T19:24:00+01:00', end: '2026-12-04T06:24:00+01:00',
    }}};
    p.hass = hass; await p.updateComplete; await v.updateComplete;
    v.tab = 'learning'; await v.updateComplete;
    const quiet = root.querySelector('.quiet-periods');
    const detected = quiet?.textContent.includes('Quiet periods recorded: 3')
      && quiet.textContent.includes('Last quiet period from ');
    live.room_model.quiet_periods = {count: 0, last: null};
    p.hass = {...hass}; await p.updateComplete; await v.updateComplete;
    const empty = root.querySelector('.quiet-periods')?.textContent.includes('Quiet periods recorded: 0')
      && !root.querySelector('.quiet-periods').textContent.includes('Last quiet period');
    delete live.room_model.quiet_periods;
    p.hass = {...hass}; await p.updateComplete; await v.updateComplete;
    return {detected: !!detected, empty: !!empty, absent: !root.querySelector('.quiet-periods')};
  `);
  assert.ok(Object.values(checks.publicQuietPeriods).every(Boolean), JSON.stringify(checks.publicQuietPeriods));

  checks.supervisionUpgrade = await run(`
    p.selectedId = 'sensor.atelier';
    const hass = fixture.language('en-US');
    const live = hass.states['sensor.atelier'].attributes.live;
    live.room_model = {status: 'active', tracking: 'tracking',
      forecast_checks: {'1h': 12, '2h': 8, '6h': 0, '12h': 3},
      forecast_error_c: {'1h': .2, '2h': .3, '12h': .6},
      unchanged_temperature_error_c: {'1h': .4, '2h': .4, '12h': .5}};
    p.hass = hass; await p.updateComplete; await v.updateComplete;
    v.tab = 'evolution';
    v.followNow = false;
    v.preferSession = false;
    v.recorderEntity = v.diagnostic.entityId;
    const time = v.range[1] - 25;
    const row = (time, phase) => ({time, state: 'stable', live: {}, history: {
      temperature: {setpoint: 20, indoor: 19.75, integral_mode: 'active'},
      control: {phase}, learning: {stage: 'monitoring', block_reason: 'TEST REASON'},
      calibration: {state: 'idle'}, power: {applied_percent: 32},
    }});
    v.recorder = [row(time - 40, 'Learning'), row(time - 30, null), row(time, 'Stable')];
    await v.updateComplete;
    const timeline = root.querySelector('.state-timeline');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const bounds = node => node.getBoundingClientRect();
    const plotBounds = bounds(timeline.parentElement.plot.over);
    const laneBounds = bounds(timeline.querySelector('svg'));
    const aligned = Math.abs(plotBounds.left - laneBounds.left) < 2 && Math.abs(plotBounds.right - laneBounds.right) < 2;
    const stateLanes = timeline?.querySelectorAll('.state-lane').length === 3
      && timeline.textContent.includes('State timeline') && timeline.textContent.includes('TEST REASON');
    const buttons = timeline.querySelectorAll('.state-publications button');
    timeline.querySelector('details:has(.state-publications)').open = true;
    buttons[0].click(); await v.updateComplete;
    const inspection = v.inspection?.time === time && root.activeElement.id === 'inspection-title';
    v.tab = 'model'; await v.updateComplete;
    const forecast = root.querySelector('.forecast-quality');
    const model = forecast?.querySelectorAll('tbody tr').length === 4
      && forecast.textContent.includes('Unchanged temperature')
      && forecast.querySelector('tbody tr:nth-child(3)').textContent.includes('—')
      && forecast.querySelector('tbody tr:nth-child(4)').textContent.includes('0.6');
    const overview = p.shadowRoot.querySelector('smartpi-room-comparison');
    overview.shadowRoot.querySelector('details').open = true;
    const rooms = [...overview.shadowRoot.querySelectorAll('tbody th > button')];
    const roomOverview = rooms.length === 2 && overview.shadowRoot.textContent.includes('All rooms')
      && document.documentElement.scrollWidth <= innerWidth;
    rooms.find(button => button.textContent.includes('Salon')).click();
    await p.updateComplete; await new Promise(resolve => setTimeout(resolve, 30));
    const selected = v.diagnostic.entityId === 'sensor.salon' && p.shadowRoot.activeElement === v;
    return {stateLanes: !!stateLanes, aligned, inspection, model: !!model, roomOverview, selected};
  `);
  assert.ok(Object.values(checks.supervisionUpgrade).every(Boolean), JSON.stringify(checks.supervisionUpgrade));
  checks.recorderChartSources = await run(`
    v.followNow = false;
    const time = v.range[1] - 25;
    const samples = [time - 1200, time].map((time, index) => ({time, state: 'stable', live: {}, history: {
      temperature: {indoor: 19 + index / 10, setpoint: 20, anticipated: 19.5},
      power: {command_percent: 8, applied_percent: 8, p_percent: 5, i_percent: 0},
      control: {phase: 'Stable', kp: 0.1, ki: 0.005},
      model: {a: 0.012, b: 0.00042, dead_time_s: 20, response_time_constant_s: 90},
      water: {water_temperature: 30},
    }}));
    v.recorderEntity = v.diagnostic.entityId;
    v.recorder = samples;
    v.session = samples;
    v.piMemoryOpen = true;
    const result = {};
    for (const [source, recorder] of [['Recorder', true], ['Session', false]]) {
      v.preferSession = !recorder;
      for (const tab of ['evolution', 'regulation', 'learning', 'model']) {
        v.tab = tab; await v.updateComplete;
        const charts = [...root.querySelectorAll('smartpi-time-chart')];
        result[source + ' ' + tab] = charts.length > 0 && charts.every(chart => chart.recorder === recorder);
      }
    }
    return result;
  `);
  assert.ok(Object.values(checks.recorderChartSources).every(Boolean), JSON.stringify(checks.recorderChartSources));
  await run(`
    p.selectedId = 'sensor.atelier';
    const hass = fixture.language('fr-FR');
    hass.states['sensor.atelier'].attributes.live.room_model = {forecast_checks: {'1h': 0, '6h': 0}};
    p.hass = hass; await p.updateComplete; await v.updateComplete; await v.load();
    v.tab = 'evolution';
    v.followNow = false;
    v.preferSession = false;
    const start = Date.parse('2026-12-10T18:00:00Z') / 1000;
    v.range = [start, start + 3600];
    v.recorderEntity = v.diagnostic.entityId;
    const sample = (offset, indoor, setpoint) => ({time: start + offset, state: 'stable', history: {
      temperature: {indoor, setpoint}, power: {applied_percent: 0},
    }, live: {}});
    v.recorder = [
      {time: start + 60, state: 'stable', history: {temperature: {indoor: 18}, setpoint: {filtered_setpoint: 19}}, live: {}},
      sample(300, 18.5, 19), sample(900, null, null), sample(1500, 0, 0), sample(1560, 18.8, 19),
    ];
    await v.updateComplete;
    root.querySelector('.quality-panel summary').focus();
  `);
  const enter = async () => {
    await send("Input.dispatchKeyEvent", {type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r"});
    await send("Input.dispatchKeyEvent", {type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13});
  };
  await enter();
  checks.seriesQuality = await run(`
    await v.updateComplete;
    const row = path => root.querySelector('.quality-panel tr[data-path="' + path + '"]');
    const count = path => row(path).querySelector('td').textContent.trim();
    const control = row('temperature.indoor').querySelector('button');
    const counts = count('temperature.indoor') === '1 / 5' && count('temperature.setpoint') === '1 / 4'
      && count('setpoint.filtered_setpoint') === '0 / 1' && count('power.applied_percent') === '1 / 5';
    const longest = control.textContent === '20 min' && control.getAttribute('aria-label').includes('Intérieure mesurée');
    const dates = root.querySelector('.tracking-observed').textContent.includes('Couples observés du');
    const responsive = document.documentElement.scrollWidth <= innerWidth;
    control.focus();
    return {counts, longest, dates, responsive};
  `);
  await enter();
  checks.seriesQuality.focusedInterval = await run(`
    await v.updateComplete;
    const start = Date.parse('2026-12-10T18:00:00Z') / 1000;
    return v.range[0] === start + 180 && v.range[1] === start + 1620
      && root.activeElement.id === 'history-source' && root.activeElement.textContent.includes('Recorder')
      && root.querySelector('.tracking-observed').textContent.includes('Couples observés du');
  `);
  checks.seriesQuality.forecastCounts = await run(`
    v.tab = 'model'; await v.updateComplete;
    const quality = root.querySelector('.forecast-quality');
    const first = quality?.querySelector('tbody tr');
    return first?.cells[1].textContent === '—' && first.cells[3].textContent === '0'
      && quality.textContent.includes('Comparaisons conservées') && quality.textContent.includes('zoom historique ne change pas les scores');
  `);
  assert.ok(Object.values(checks.seriesQuality).every(Boolean), JSON.stringify(checks.seriesQuality));

  // 0.7.0. Exercise the shipped elements with synthetic samples only.
  checks.observations = await run(`
    p.hass = fixture.language("fr-FR");
    await p.updateComplete;
    const start = Date.parse("2026-12-10T00:00:00Z") / 1000;
    v.tab = "evolution";
    v.preferSession = true;
    v.followNow = false;
    v.range = [start, start+86400];
    v.inspection = undefined;
    const rows = Array.from({length:288}, (_,i)=>{
      const outdoor = Math.round((6 - 4.5*Math.cos(i/46))*10)/10;
      const indoor = 20 + Math.round(1.7*Math.sin(i/9)+.9*Math.sin(i/4)-(i>70&&i<100?3:0))/10;
      return {time:start+300*i, unit:"°C",state:"stable",context:"atelier/heat",live:{},
        history:{temperature:{indoor:i%41===0?null:indoor,setpoint:20,outdoor:i%23===0?null:outdoor},
        power:{applied_percent:i===1?0:Math.round(70-4*outdoor+7*Math.sin(i/5))}}};
    }).filter((_,i)=>i<36||i>=72);
    v.session = rows;
    await v.updateComplete;
    const histogram = root.querySelector("smartpi-error-distribution");
    const outdoor = root.querySelector(".outdoor smartpi-diagnostic-projection");
    const chart = root.querySelector("smartpi-time-chart");
    await Promise.all([histogram.updateComplete, outdoor.updateComplete, chart.updateComplete]);
    const initialData = chart.data;
    const h = histogram.shadowRoot;
    const buttons = h.querySelectorAll(".slots button");
    const totals = h.querySelectorAll("tbody tr").length===7
      && [...h.querySelectorAll("tbody td")].reduce((n,c)=>n+Number(c.textContent),0)===rows.filter(s=>s.history.temperature.indoor!==null).length;
    buttons[1].click(); await histogram.updateComplete;
    const empty = !h.querySelector(".bars") && h.querySelector("[role=status]").textContent.includes("Aucune publication");
    buttons[0].click(); await histogram.updateComplete;
    const partial = h.querySelector("[role=status]").textContent.includes("35 couples valides sur 36");
    h.querySelector("header button").click(); await histogram.updateComplete;
    const full = histogram.selected===-1 && buttons.length===8;
    const projection = outdoor.projection.valid===rows.filter(s=>s.history.temperature.outdoor!==null).length
      && outdoor.projection.points[0].y===0 && outdoor.shadowRoot.querySelector(".x-label").textContent.includes("°C");
    outdoor.shadowRoot.querySelector("button").click();
    await v.updateComplete; await chart.updateComplete;
    const inspect = v.inspection.time===outdoor.projection.points.at(-2).time && chart.data===initialData;
    v.inspection=undefined; await v.updateComplete;
    return {totals,empty,partial,full,projection,inspect};
  `);
  assert.ok(Object.values(checks.observations).every(Boolean), JSON.stringify(checks.observations));
  for (const [width, height] of [[1440,1000],[390,844],[320,844]]) {
    await send("Emulation.setDeviceMetricsOverride", {width,height,deviceScaleFactor:1,mobile:width<500});
    for (const theme of ["light","dark"]) {
      await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:theme}]});
      await settle();
      await run(`
        const card = root.querySelector(".workspace");
        card.getBoundingClientRect();
        await Promise.allSettled(card.getAnimations().map(animation=>animation.finished));
      `);
      for (const name of ["distribution","outdoor"]) {
        const bounds=await run(`
          const area=root.querySelector(".${name}");
          area.scrollIntoView({block:"center"});
          const b=area.getBoundingClientRect();
          const inner=area.firstElementChild.shadowRoot;
          const fits=[...inner.querySelectorAll("button,.labels,section")].every(e=>e.scrollWidth<=e.clientWidth+1);
          return {clip:{x:b.left+scrollX,y:b.top+scrollY,width:b.width,height:b.height,scale:1},
            fits:fits&&document.documentElement.scrollWidth<=innerWidth&&b.left>=0&&b.right<=innerWidth};
        `);
        assert.ok(bounds.fits, name+" overflow at "+width);
        const shot=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:true,clip:bounds.clip});
        await writeFile(output+"/"+name+"-"+theme+"-"+width+".png",Buffer.from(shot.data,"base64"));
      }
    }
  }
  checks.roomSelector = await run(`
    const select=p.shadowRoot.querySelector(".room-switch");
    const id=select.value;
    select.value=[...select.options].find(o=>o.value!==id).value;
    select.dispatchEvent(new Event("change"));
    await p.updateComplete; await v.updateComplete;
    return v.diagnostic.entityId===select.value && select.value!==id &&
      p.shadowRoot.querySelector(".tile[aria-pressed=true] .tile-name").textContent===v.diagnostic.name &&
      fixture.counts.writes===0;
  `);
  assert.ok(checks.roomSelector);

  assert.equal(errors.length, 0, JSON.stringify(errors.slice(0, 2).map(error => error.exception?.description ?? error.text)));
  await writeFile(
    output + "/checks.json",
    JSON.stringify(checks, null, 2) + "\n",
  );
  console.log(JSON.stringify(checks, null, 2));
} catch (error) {
  await writeFile(
    output + "/failure.json",
    JSON.stringify({ checks, error: String(error) }, null, 2),
  ).catch(() => {});
  console.log(JSON.stringify(checks, null, 2));
  await send("Runtime.terminateExecution").catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  await send("Page.close").catch(() => {});
  socket.close();
}
