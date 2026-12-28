import {LitElement, html, css, nothing} from "lit";
import {customElement, property, state} from "lit/decorators.js";
import {discover, reliableValue, display, at, num, hasDiagnosticValue, inBootstrap, isSmartPIV1, setpointPath, explanations, type HassLike, type SmartPIDiagnostic} from "./adapter";

import "./components/visual-diagnostics";
import "./components/thermal-journey";
import type {ClimateConnection} from "./services/climate";
import "./components/publication-quality";
import "./components/smartpi-explanations";
import "./components/room-comparison";
import {SessionHistory, timestamp, learningObservationRange} from "./utils/timeseries";
import {ThermalJourney} from "./utils/thermal-journey";
import {diagnosticLabel, learningSummary} from "./utils/smartpi-explanations";
import type {HistoryConnection} from "./services/history";
import {tr, N_, dateTimeFormat, numberFormat, setLanguage} from "./i18n";

type Field = {label: string, path: string, unit?: string, digits?: number, reliable?: string, labelValue?: (value: unknown) => string | null};
type Section = {title: string, note: string, fields: Field[], applies?: (live: Record<string, unknown>) => boolean};

const publicationFormat = () => dateTimeFormat({
  dateStyle: "medium",
  timeStyle: "short",
});

const v1Sections: Section[] = [
  {title: N_("Modèle A/B (1R1C)"), note: N_("Le gain A et les pertes B décrivent le modèle appris utilisé par la régulation."), fields: [
    {label: N_("Gain thermique estimé A"), path: "model.a", unit: " °C/min/u", digits: 6},
    {label: N_("Pertes B"), path: "model.b", unit: " min⁻¹", digits: 6},
    {label: N_("Confiance A/B"), path: "model.confidence"},
  ]},
  {title: N_("Modèle de réponse"), note: N_("Les valeurs et la confiance sont celles du mode actif."), fields: [
    {label: N_("Temps mort du modèle de réponse"), path: "model.dead_time_s", unit: " s"},
    {label: N_("Constante de temps de l’émetteur"), path: "model.response_time_constant_s", unit: " s"},
    {label: N_("Temps mort effectif"), path: "analysis.control.effective_dead_time_s", unit: " s"},
    {label: N_("Source du modèle de réponse"), path: "model.response_source"},
    {label: N_("Confiance du modèle de réponse"), path: "model.response_confidence"},
    {label: N_("Constante thermique τ"), path: "model.tau_min", unit: " min", reliable: "model.tau_reliable"},
  ]},
  {title: N_("Anticipation et bande morte"), note: N_("SmartPI publie la température anticipée et l’horizon utilisé par la régulation."), fields: [
    {label: N_("Température anticipée"), path: "temperature.anticipated", unit: " °C"},
    {label: N_("Horizon d’anticipation"), path: "analysis.control.anticipation_horizon_s", unit: " s"},
    {label: N_("Source de l’horizon d’anticipation"), path: "analysis.control.anticipation_horizon_source"},
    {label: N_("Vitesse intégrale en bande morte"), path: "analysis.control.deadband_integral_percent", unit: " %"},
  ]},
  {title: N_("Calibration par impulsions"), note: N_("Dernier état publié par SmartPI."), fields: [
    {label: N_("État"), path: "calibration.state"},
    {label: N_("Impulsions effectuées"), path: "calibration.pulses_done", digits: 0},
    {label: N_("Résultat de la calibration"), path: "calibration.result"},
    {label: N_("État de la calibration automatique"), path: "calibration.automatic_status"},
    {label: N_("Décision sur le gain thermique"), path: "calibration.heating_rate_decision"},
  ]},
  {title: N_("Chauffage à eau"), note: N_("Compensation publiée par SmartPI."),
    applies: live => hasDiagnosticValue(at(live, "water.mode")) && at(live, "water.mode") !== "off", fields: [
    {label: N_("Mode"), path: "water.mode"},
    {label: N_("Température de l’eau"), path: "water.water_temperature", unit: " °C"},
    {label: N_("Facteur de puissance thermique"), path: "water.heat_output_factor", digits: 3},
    {label: N_("Eau trop froide"), path: "water.water_too_cold"},
  ]},
  {title: N_("Modèle de pièce expérimental"), note: N_("SmartPI publie ce modèle pour l’observation uniquement."), fields: [
    {label: N_("État"), path: "room_model.status"},
    {label: N_("Suivi du modèle de pièce"), path: "room_model.tracking"},
    {label: N_("Erreur de prévision à 1 h"), path: "room_model.forecast_error_c.1h", unit: " °C", digits: 3},
    {label: N_("Erreur de prévision à 12 h"), path: "room_model.forecast_error_c.12h", unit: " °C", digits: 3},
  ]},
  {title: N_("Vanne"), note: N_("Compensation de la plage d’ouverture de Versatile Thermostat par SmartPI."),
    applies: live => typeof at(live, "valve.opening_remap_compensated") === "boolean", fields: [
    {label: N_("Plage d’ouverture compensée"), path: "valve.opening_remap_compensated"},
  ]},
];

const sections: Section[] = [
  {title: N_("Régulation PI et chaîne U"), note: N_("Séparer commande calculée, limitation et commande appliquée."), fields: [
    {label:N_("Phase"),path:"control.phase"}, {label:N_("Mode"),path:"control.mode"},
    {label:"Kp",path:"control.kp",digits:6}, {label:"Ki",path:"control.ki",digits:6},
    {label:"Ti",path:"control.ti_min",unit:" min"},
    {label:N_("Part PI"),path:"power.pi_percent",unit:" %"},
    {label:N_("Part FF"),path:"power.ff_percent",unit:" %"},
    {label:N_("Commande demandée"),path:"power.command_percent",unit:" %"},
    {label:N_("Commande limitée"),path:"power.limited_percent",unit:" %"},
    {label:N_("Commande appliquée"),path:"power.applied_percent",unit:" %"},
    {label:N_("Cycle en cours"),path:"power.current_cycle_percent",unit:" %"},
    {label:N_("Cycle suivant"),path:"power.next_cycle_percent",unit:" %"},
    {label:N_("État saturation"),path:"control.saturation_state"},
    {label:N_("Intégrale"),path:"temperature.integral_error",digits:6},
    {label:N_("Gestion intégrale"),path:"temperature.integral_mode"},
    {label:N_("Anti-windup Δu"),path:"analysis.control.aw_du",digits:6},
    {label:N_("Bande morte"),path:"control.in_deadband"},
    {label:N_("Proche consigne"),path:"control.in_near_band"},
  ]},
  {title: N_("Modèle thermique A / B"), note: N_("Le modèle 1R1C est appris (A : °C/min à commande unitaire ; B : min⁻¹) ; sa fiabilité est distincte de la valeur affichée."), fields: [
    {label:N_("Gain de chauffe A"),path:"model.a",digits:6},
    {label:N_("Pertes B"),path:"model.b",digits:6},
    {label:N_("Confiance A/B"),path:"model.confidence"},
    {label:N_("Constante τ"),path:"model.tau_min",unit:" min",reliable:"model.tau_reliable"},
    {label:N_("Fiabilité τ"),path:"model.tau_reliable"},
    {label:N_("Temps mort de chauffe"),path:"model.deadtime_heat_s",unit:" s",digits:0,reliable:"model.deadtime_heat_reliable"},
    {label:N_("Fiabilité chauffe"),path:"model.deadtime_heat_reliable"},
    {label:N_("Temps mort de refroidissement"),path:"model.deadtime_cool_s",unit:" s",digits:0,reliable:"model.deadtime_cool_reliable"},
    {label:N_("Fiabilité refroidissement"),path:"model.deadtime_cool_reliable"},
    {label:N_("Stabilité A"),path:"model.a_stability_ratio",digits:3},
    {label:N_("Stabilité B"),path:"model.b_stability_ratio",digits:3},
    {label:N_("Détection du temps mort"),path:"analysis.deadtime.state"},
    {label:N_("Dernière issue chauffe"),path:"analysis.deadtime.heat_last_outcome"},
    {label:N_("Dernière issue refroidissement"),path:"analysis.deadtime.cool_last_outcome"},
  ]},
  {title: N_("Apprentissage et gouvernance"), note: N_("Voir les fenêtres, le bootstrap, les rejets et les décisions de gouvernance."), fields: [
    {label:N_("Apprentissage autorisé"),path:"learning.enabled"},
    {label:N_("Étape"),path:"learning.stage"},
    {label:N_("État du bootstrap"),path:"learning.bootstrap_status"},
    {label:N_("Mesures A"),path:"learning.emea_samples_a",digits:0},
    {label:N_("Mesures B"),path:"learning.emea_samples_b",digits:0},
    {label:N_("Mises à jour A acceptées"),path:"learning.accepted_updates_a",digits:0},
    {label:N_("Mises à jour B acceptées"),path:"learning.accepted_updates_b",digits:0},
    {label:N_("Dernier motif"),path:"learning.last_reason"},
    {label:N_("Dérive A"),path:"learning.a_drift_state"},
    {label:N_("Dérive B"),path:"learning.b_drift_state"},
    {label:N_("Régime thermique"),path:"governance.regime"},
    {label:N_("Décision thermique"),path:"governance.thermal_update_decision"},
    {label:N_("Raison décision"),path:"governance.thermal_update_reason"},
    {label:N_("Décision gains"),path:"analysis.governance.last_decision_gains"},
    {label:N_("Source Kp"),path:"analysis.governance.kp_source"},
    {label:N_("Délai de réponse"),path:"analysis.learning.response_lag.lag_s",unit:" s",digits:0},
    {label:N_("Motif délai"),path:"analysis.learning.response_lag.last_reason"},
  ]},
  {title: N_("Feedforward FF1 / FF2 / FF3"), note: N_("Les contributions u_ff sont des ratios (1 = 100 % de commande), pas des watts. Comprendre le refus éventuel d’une correction."), fields: [
    {label:N_("État FF3"),path:"feedforward.ff3_status"},
    {label:N_("Raison FF"),path:"analysis.feedforward.reason"},
    {label:"FF1",path:"analysis.feedforward.u_ff1",digits:6},
    {label:"FF2",path:"analysis.feedforward.u_ff2",digits:6},
    {label:"FF3",path:"analysis.feedforward.u_ff3",digits:6},
    {label:N_("FF effectif"),path:"analysis.feedforward.u_ff_effective",digits:6},
    {label:N_("FF2 gelé"),path:"analysis.feedforward.ff2_frozen"},
    {label:N_("Raison gel FF2"),path:"analysis.feedforward.ff2_freeze_reason"},
    {label:N_("Observateur stationnaire"),path:"feedforward.fftrim.stationary.state"},
    {label:N_("Rejet stationnaire"),path:"feedforward.fftrim.stationary.last_reject_reason"},
    {label:N_("Observateur périodique"),path:"feedforward.fftrim.periodic.state"},
    {label:N_("Rejet périodique"),path:"feedforward.fftrim.periodic.last_reject_reason"},
    {label:N_("Transfert FFTrim"),path:"feedforward.fftrim.transfer.state"},
    {label:N_("Motif transfert"),path:"feedforward.fftrim.transfer.reason"},
  ]},
  {title: N_("Thermal Twin"), note: N_("Une prédiction doit avoir son propre drapeau de fiabilité."), fields: [
    {label:N_("État Twin"),path:"feedforward.twin_status"},
    {label:N_("Modèle Twin fiable"),path:"analysis.twin.twin_model_reliable"},
    {label:N_("Température estimée"),path:"analysis.twin.twin_T_hat",unit:" °C"},
    {label:N_("Température prédite"),path:"analysis.twin.twin_T_pred",unit:" °C"},
    {label:N_("Innovation"),path:"analysis.twin.twin_innovation",unit:" °C",digits:4},
    {label:N_("RMSE de l’innovation · EMA"),path:"analysis.twin.twin_rmse_30",unit:" °C",digits:4},
    {label:N_("Équilibre estimé"),path:"analysis.twin.twin_T_steady",unit:" °C",reliable:"analysis.twin.twin_T_steady_reliable"},
    {label:N_("Fiabilité équilibre"),path:"analysis.twin.twin_T_steady_reliable"},
    {label:N_("Consigne atteignable (prédiction)"),path:"analysis.twin.twin_setpoint_reachable",reliable:"analysis.twin.twin_T_steady_reliable"},
    {label:"ETA",path:"analysis.twin.eta_s",unit:" s",digits:0},
    {label:N_("Motif ETA"),path:"analysis.twin.eta_reason"},
  ]},
  {title: N_("Consigne, trajectoire, calibration"), note: N_("Les états internes restent affichés sans action de pilotage."), fields: [
    {label:N_("Consigne filtrée"),path:"setpoint.filtered_setpoint",unit:" °C"},
    {label:N_("Trajectoire active"),path:"setpoint.trajectory_active"},
    {label:N_("Source de trajectoire"),path:"setpoint.trajectory_source"},
    {label:"Boost",path:"setpoint.boost_active"},
    {label:N_("Phase trajectoire"),path:"analysis.trajectory.phase"},
    {label:N_("Freinage nécessaire"),path:"analysis.trajectory.braking_needed"},
    {label:N_("Autocalibration"),path:"autocalib.state"},
    {label:N_("Modèle dégradé"),path:"autocalib.model_degraded"},
    {label:N_("État de calibration"),path:"calibration.state"},
    {label:N_("Tentatives"),path:"calibration.retry_count",digits:0},
  ]},
];

@customElement("smartpi-dashboard-panel")
export class SmartPIDashboardPanel extends LitElement {
  @property({attribute:false}) hass?: HassLike & Partial<HistoryConnection> & Partial<ClimateConnection>;
  @property({attribute:false}) panel?: unknown;
  @property({type:Boolean}) narrow = false;
  @state() private selectedId = "";

  private sessionHistory = new SessionHistory();
  private freshnessTimer?: ReturnType<typeof setInterval>;
  connectedCallback(){super.connectedCallback();this.freshnessTimer=setInterval(()=>this.requestUpdate(),30_000);}

  protected willUpdate(changed: Map<string, unknown>) {
    if(changed.has("hass") && this.hass) setLanguage(this.hass.locale?.language ?? this.hass.language);
    if(changed.has("hass") && this.hass) this.sessionHistory.collect(discover(this.hass), this.hass.states,Date.now()/1000,this.hass.config?.unit_system?.temperature);
  }
  disconnectedCallback(){clearInterval(this.freshnessTimer);this.freshnessTimer=undefined;this.sessionHistory.clear();super.disconnectedCallback();}

  private metric(label: string, value: unknown, unit = "", digits = 2, date = "") {
    return html`<div class="metric"><span>${label}</span><strong>${display(value,unit,digits)}</strong><smartpi-publication-quality .now=${Date.now()/1000} .value=${value} .date=${date}></smartpi-publication-quality></div>`;
  }

  private power(label: string, value: unknown, cssName: string) {
    const v = num(value);
    const width = v === null ? 0 : Math.min(100, Math.max(0, v));
    return html`<div class="power"><div class="power-label"><span>${label}</span><strong>${display(value," %",1)}</strong></div>
      <div class="track" aria-label=${label+" "+display(value," %",1)}>
        <div class=${"fill "+cssName} style=${"width:"+width+"%"}></div>
      </div></div>`;
  }

  private field(f: Field, live: Record<string, unknown>, unit: string) {
    const value = reliableValue(live, f.path, f.reliable);
    if (!hasDiagnosticValue(value)) return nothing;
    const formatted = f.labelValue ? f.labelValue(value) : display(value, (f.unit ?? "").replace("°C",unit), f.digits ?? 2);
    if (formatted === null) return nothing;
    return html`<div class="detail" title=${f.path}><span>${tr(f.label)}</span><strong>${formatted}</strong></div>`;
  }

  private learningProgress(d: SmartPIDiagnostic) {
    const target = num(at(d.live, "learning.history_target"));
    if (target === null || target <= 0) return nothing;
    const samples = this.sessionHistory.get(d.entityId);
    const date = dateTimeFormat({day: "2-digit", month: "2-digit", year: "2-digit", timeZone: this.hass?.config?.time_zone});
    const progress = (["a", "b"] as const).map(key => {
      const count = num(at(d.live, `learning.emea_samples_${key}`));
      if (count === null || count < 0) return nothing;
      const initial = num(at(d.live, `learning.bootstrap_target_${key}`));
      const accepted = num(at(d.live, `learning.accepted_updates_${key}`));
      const bar = key.toUpperCase();
      const range = learningObservationRange(samples, key);
      return html`<div data-learning=${bar}>
        <div class="flex spread">
          <strong>${bar} · ${key === "a" ? tr("chauffe") : tr("pertes thermiques")}</strong>
          <span>${display(Math.min(100, 100 * count / target), " %", 0)}</span>
        </div>
        <progress aria-label=${tr("Historique de {0}", bar)} max=${target} value=${Math.min(count, target)}></progress>
        <p class="muted small">${display(count, "", 0)} / ${display(target, "", 0)}
          ${initial === null ? tr("mesures conservées") : html`${tr("mesures conservées · premier palier")} ${display(initial, "", 0)} ${count >= initial ? tr("atteint") : tr("en cours")}`}</p>
        ${range ? html`<p class="muted small learning-dates">
          ${tr("Changements observés du {0} au {1}", date.format(range[0] * 1000), date.format(range[1] * 1000))}
        </p>` : nothing}
        ${accepted === null ? nothing : html`<p class="muted small">${tr("Mises à jour acceptées")} · ${display(accepted, "", 0)}</p>`}
      </div>`;
    }).filter(row => row !== nothing);
    if (!progress.length) return nothing;
    return html`<div class="columns">${progress}</div>
      <p class="muted small">${tr("SmartPI ne publie pas les dates des mesures conservées. Les plages affichées décrivent les changements de compteur vus pendant cette session.")}</p>`;
  }

  private snapshot(d: SmartPIDiagnostic, stage: string | null) {
    const indoor = num(at(d.live, "temperature.indoor"));
    const target = num(at(d.live, setpointPath(d)));
    const applied = num(at(d.live, "power.applied_percent"));
    const delta = indoor === null || target === null ? null : num(target - indoor);
    const unit = " " + (d.temperatureUnit ?? tr("unité source"));
    const values = [
      [tr("Intérieure mesurée"), display(indoor,unit)],
      [isSmartPIV1(d) ? tr("Consigne SmartPI") : tr("Consigne filtrée"), display(target,unit)],
      [tr("Écart"), delta === null ? tr("Indisponible") : numberFormat({maximumFractionDigits:2,signDisplay:"exceptZero"}).format(delta)+unit],
      [tr("Commande appliquée"), display(applied !== null && applied >= 0 && applied <= 100 ? applied : null," %",1)],
      [tr("Apprentissage"), display(stage)],
    ];
    return html`<dl class="snapshot">${values.map(([label,value])=>html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>`;
  }

  private showDiagnostic(d: SmartPIDiagnostic) {
    const v = d.live;
    const notes = explanations(d);
    const v1 = isSmartPIV1(d);
    const bootstrap = inBootstrap(d);
    const learningStage = at(v, "learning.stage");
    const summary = learningSummary(v);
    const hasStage = hasDiagnosticValue(learningStage);
    const hasLearning = summary !== null || hasStage || [
      "learning.enabled", "learning.start.mode", "learning.emea_samples_a", "learning.emea_samples_b",
    ].some(path => hasDiagnosticValue(at(v, path)));
    const phase = at(v, "control.phase");
    const detailSections = (v1 ? v1Sections : sections).filter(section => section.applies?.(v) ?? true).map(section => ({
      ...section,
      fields: section.fields.filter(field => hasDiagnosticValue(reliableValue(v, field.path, field.reliable))),
    })).filter(section => section.fields.length > 0);

    const monitoring = !bootstrap && learningStage === "monitoring";
    const learningDetails = v1 ? html`
      <div class="detail-grid">
        ${([
          [N_("Mode de démarrage"), "learning.start.mode"],
          [N_("Impulsion d’apprentissage"), "learning.start.pulse"],
          [N_("Impulsions effectuées"), "learning.start.pulses_done"],
          [N_("Confiance du modèle de réponse"), "model.response_confidence"],
        ] as const).map(([label, path]) => this.field({label, path}, v, ""))}
        ${this.field({label: N_("Situation signalée"), path: "learning.block_reason", labelValue: diagnosticLabel}, v, "")}
        ${this.field({label: N_("Dernier motif d’apprentissage"), path: "learning.last_reason", labelValue: diagnosticLabel}, v, "")}
        ${this.field({label: N_("Limite des impulsions d’apprentissage"), path: "learning.start.stage_limit", labelValue: diagnosticLabel}, v, "")}
      </div>` : html`
          <smartpi-explanations mode="learning" .diagnostic=${d} .now=${Date.now()/1000}></smartpi-explanations>
          <div class="detail-grid">
            ${this.field({label: N_("Confiance A/B"), path: "model.confidence"}, v, "")}
            ${this.field({label: N_("τ fiable"), path: "model.tau_reliable"}, v, "")}
          </div>
          <div class="columns">
            ${(["heat", "cool"] as const).map((direction) => {
              const reliable = at(v, `model.deadtime_${direction}_reliable`);
              if (typeof reliable !== "boolean") return nothing;
              const outcome = at(v, `analysis.deadtime.${direction}_last_outcome`);
              return html`<div><strong>${tr("Temps mort")} · ${direction === "heat" ? tr("chauffe") : tr("refroidissement")}</strong>
                <p>${reliable === true
                  ? display(at(v, `model.deadtime_${direction}_s`), " s", 0)
                  : reliable === false ? tr("En attente d’une mesure fiable") : tr("Indisponible")}</p>
                ${hasDiagnosticValue(outcome) ? html`<p class="muted small">${tr("Dernière issue")} · ${display(outcome)}</p>` : nothing}</div>`;
            })}
          </div>
          ${bootstrap ? html`<p><strong>${tr("Prochaine étape")}</strong> ·
            ${String(at(v, "learning.bootstrap_status")).includes("waiting response lag")
              ? tr("Les premières mesures sont collectées. SmartPI attend de résoudre le délai de réponse.")
              : at(v, "model.deadtime_heat_reliable") === false || at(v, "model.deadtime_cool_reliable") === false
                ? tr("Acquérir les temps morts encore en attente pour débloquer les observations correspondantes.")
                : tr("Collecter les premières mesures A et B acceptables par SmartPI.")}</p>` : nothing}
          <div class="detail-grid">
            ${bootstrap ? this.field({label: N_("Étape initiale"), path: "learning.bootstrap_status"}, v, "") : nothing}
            ${this.field({label: N_("Détection en cours"), path: "analysis.deadtime.state"}, v, "")}
            ${this.field({label: N_("Attente écoulée"), path: "analysis.deadtime.waiting_elapsed_s", unit: " s", digits: 0}, v, "")}
            ${this.field({label: N_("Délai de réponse"), path: "analysis.learning.response_lag.lag_s", unit: " s", digits: 0}, v, "")}
            ${this.field({label: N_("Motif d’apprentissage"), path: "learning.last_reason"}, v, "")}
            ${this.field({label: N_("Motif délai"), path: "analysis.learning.response_lag.last_reason"}, v, "")}
          </div>
          ${at(v, "learning.enabled") === false ? html`<p>${tr("Apprentissage désactivé selon SmartPI.")}</p>` : nothing}
          <p class="muted small">${tr("Si les compteurs restent à zéro, les états et motifs ci-dessus décrivent la dernière situation publiée. Une nouvelle mesure dépend d’une observation exploitable acceptée par SmartPI.")}</p>
`;
    const publication = timestamp(d.lastUpdated);
    const measurements = this.learningProgress(d);
    const stageLabel = summary?.step ?? diagnosticLabel(learningStage, {
      bootstrap: tr("Initialisation"), learning: tr("Collecte du modèle"), monitoring: tr("Surveillance"),
      degraded: tr("Modèle à consolider"), "measurement pulses": tr("Impulsions de mesure"),
    });
    return html`
      <ha-card class="hero">
        <div class="flex spread">
          <div><div class="eyebrow">${tr("THERMOSTAT SÉLECTIONNÉ")}</div><h2>${d.name}</h2>
            <div class="muted small">${d.climateId ?? d.entityId}</div></div>
          ${bootstrap || hasDiagnosticValue(phase)
            ? html`<span class="tag">${bootstrap ? tr("Apprentissage / hystérésis") : display(phase)}</span>`
            : nothing}
        </div>
        <p class="muted small">${tr("Dernière publication")} ${publication === null ? tr("indisponible") : html`<time datetime=${d.lastUpdated ?? ""}>${publicationFormat().format(publication * 1000)}</time>`}</p>
        ${this.snapshot(d,stageLabel)}
        <smartpi-thermal-journey .hass=${this.hass} .diagnostic=${d}></smartpi-thermal-journey>
        ${v1 ? nothing : html`<smartpi-explanations mode="maintenance" .diagnostic=${d} .now=${Date.now()/1000}></smartpi-explanations>`}
        <div class="metrics">
          ${this.metric(tr("Commande appliquée"),at(v,"power.applied_percent")," %",1,d.lastUpdated ?? "")}
          ${this.metric(tr("Température extérieure"),at(v,"temperature.outdoor"),new ThermalJourney(this.hass,d).unit ?? "",2,d.lastUpdated ?? "")}
        </div>
        ${hasLearning ? html`<section class="learn" aria-label="${tr("Avancement de l’apprentissage")}">
          <div class="flex spread"><h3>${summary ? tr("Apprentissage SmartPI") : monitoring ? tr("Surveillance du modèle") : tr("Apprentissage du modèle")}</h3>
            ${stageLabel === null ? nothing : html`<strong>${stageLabel}</strong>`}</div>
          ${summary ? html`<div class="learning-summary">
            ${summary.progress === null ? nothing : html`
              <div class="learning-step-progress"><span>${tr("Progression de l’étape")}</span><strong aria-hidden="true">${display(summary.progress, " %")}</strong></div>
              <progress max="100" .value=${summary.progress} aria-label=${tr("Progression de l’étape")}></progress>`}
            ${summary.activity === null ? nothing : html`<p>${summary.activity}</p>`}
            ${summary.waiting === null ? nothing : html`<p>${tr("Attente · {0}", summary.waiting)}</p>`}
          </div>
          <details class="learning-details"><summary>${tr("Mesures conservées et diagnostics")} <span class="chevron" aria-hidden="true">⌄</span></summary>
            ${measurements}${learningDetails}
          </details>` : html`${measurements}
          ${monitoring && !v1 ? html`<p class="muted small">${tr("Collecte initiale achevée · le modèle reste sous surveillance.")}</p>
            <details class="learning-details"><summary>${tr("Mesures, fiabilité et motifs")} <span class="chevron" aria-hidden="true">⌄</span></summary>${learningDetails}</details>` : learningDetails}`}
        </section>` : nothing}
      </ha-card>
      <smartpi-visual-diagnostics tabindex="-1" .hass=${this.hass} .diagnostic=${d} .session=${this.sessionHistory.get(d.entityId)}></smartpi-visual-diagnostics>
      <details class="surface technical"><summary>${tr("Diagnostics techniques complets")}</summary>
      <section><h3>${tr("Comprendre la situation")}</h3><ul>${notes.map(s=>html`<li>${s}</li>`)}</ul></section>
      <div class="subhead"><h2>${tr("Diagnostics techniques")}</h2><span class="muted small">${tr("Déplier pour comprendre les détails")}</span></div>
      <div class="details-list">
        ${detailSections.map(s=>html`<details class="surface">
          <summary>${tr(s.title)}<span class="chevron">⌄</span></summary>
          <p class="muted small">${tr(s.note)}</p>
          <div class="detail-grid">${s.fields.map(f=>this.field(f,v,d.temperatureUnit ?? tr("unité source")))}</div>
        </details>`)}
      </div>
      <details class="surface raw"><summary>${tr("Diagnostic brut JSON")} <span class="chevron">⌄</span></summary>
        <pre>${JSON.stringify({schema_version:2,state:d.state,live:d.live,history:d.history},null,2)}</pre>
      </details>
      </details>
    `;
  }

  private thermostatTile(d: SmartPIDiagnostic, selected: boolean) {
    const journey = new ThermalJourney(this.hass, d);
    const mode = journey.available ? journey.climate!.state === "off" ? "off" : journey.attributes.preset_mode : undefined;
    const modes: Record<string, string> = {frost:tr("Hors gel"), eco:tr("Éco"), comfort:tr("Confort"), boost:"Boost", off:tr("Arrêt"), none:tr("Manuel"), activity:tr("Activité")};
    const knownMode = typeof mode === "string" && Object.hasOwn(modes, mode);
    const tone = knownMode ? mode : "unknown";
    const label = knownMode ? modes[mode] : typeof mode === "string" && mode.trim() ? mode : tr("Mode indisponible");
    const effort = journey.appliedEffort();
    const regulatorSetpoint = num(at(d.live, setpointPath(d)));
    const showRegulatorSetpoint = regulatorSetpoint !== null && (!isSmartPIV1(d) || regulatorSetpoint !== journey.target);
    const published = timestamp(d.lastUpdated);
    const stale = published !== null && Date.now() / 1000 - published > 600;
    return html`<ha-card class="thermostat-card"><button type="button" class=${"tile mode-" + tone}
      @click=${() => {this.selectedId = d.entityId;}} aria-pressed=${selected}>
      <span class="tile-level" style=${"height:" + (effort?.percent ?? 0) + "%"} aria-hidden="true"></span>
      <strong class="tile-name">${d.name}</strong>
      <span class="tile-mode"><span>${label}</span><span class="tile-check" aria-hidden="true">${selected ? "✓" : ""}</span></span>
      <span class="big">${display(journey.measured, journey.unit ? " " + journey.unit : "")}</span>
      <span class="tile-target" title=${tr("Thermostat · ") + (journey.climate?.last_updated ?? tr("Date absente"))}>${tr("Consigne")} <b>${display(journey.target, journey.unit ? " " + journey.unit : "")}</b></span>
      ${showRegulatorSetpoint ? html`<span class="tile-bottom" title=${tr("SmartPI · ") + (d.lastUpdated ?? tr("Date absente"))}>${isSmartPIV1(d) ? tr("Consigne SmartPI") : tr("Filtrée")} ${display(regulatorSetpoint, journey.unit ? " " + journey.unit : "")}</span>` : nothing}
      <span class="tile-command">${tr("Commande")} <b>${effort ? display(effort.percent, " %", 1) : "—"}</b></span>
      <smartpi-publication-quality .compact=${true} .now=${Date.now()/1000} .value=${journey.measured} .date=${d.lastUpdated ?? ""} .available=${d.available}></smartpi-publication-quality>
      ${!effort ? html`<span class="tile-status">${!d.available ? tr("Diagnostic indisponible") : stale ? tr("Publication ancienne") : tr("Commande indisponible")}</span>` : nothing}
    </button></ha-card>`;
  }

  private comparisonRoom(d: SmartPIDiagnostic) {
    const phase = at(d.live, "control.phase");
    const summary = learningSummary(d.live);
    const reason = summary ? summary.waiting : diagnosticLabel(at(d.live, "learning.block_reason"));
    const applied = num(at(d.live, "power.applied_percent"));
    return {
      id: d.entityId, name: d.name, unit: d.temperatureUnit ?? null,
      samples: this.sessionHistory.get(d.entityId),
      reading: {
        indoor: num(at(d.live, "temperature.indoor")),
        setpoint: num(at(d.live, setpointPath(d))),
        applied: applied !== null && applied >= 0 && applied <= 100 ? applied : null,
        phase: d.available ? typeof phase === "string" && phase.trim() ? phase : null : tr("Diagnostic indisponible"),
        reason: d.available ? reason : null,
        published: d.available ? timestamp(d.lastUpdated) : null,
      },
    };
  }

  private async openRoom(id: string) {
    this.selectedId = id;
    await this.updateComplete;
    const diagnostics = this.renderRoot.querySelector<HTMLElement>("smartpi-visual-diagnostics");
    diagnostics?.focus({preventScroll: true});
    diagnostics?.scrollIntoView({block: "start"});
  }

  private selectedDiagnostic(list: SmartPIDiagnostic[]) {
    return list.find(d => d.entityId === this.selectedId) ?? list[0];
  }

  render() {
    const list=discover(this.hass);
    const selected=this.selectedDiagnostic(list);
    return html`<header class="header">
        <ha-menu-button .hass=${this.hass} .narrow=${this.narrow}></ha-menu-button>
        <h1>SmartPI<span> Dashboard</span></h1>
        ${list.length > 1 ? html`<select class="room-switch" aria-label=${tr("Choisir une pièce")}
          @change=${(event:Event)=>{this.selectedId=(event.currentTarget as HTMLSelectElement).value;}}>
          ${list.map(room=>html`<option value=${room.entityId} .selected=${room.entityId===selected?.entityId}>${room.name}</option>`)}
        </select>` : nothing}
      </header>
      <main>
        <div class="flex spread intro"><h2>${tr("Mes thermostats")}</h2>
          <span class="muted small">${list.length} ${tr("diagnostic")}${list.length>1?"s":""} SmartPI v2</span></div>
        ${list.length===0 ? html`<section class="surface empty"><h3>${tr("Aucun diagnostic SmartPI v2 détecté")}</h3>
          <p>${tr("Rechercher les capteurs sensor.* dotés de schema_version=2 et des objets live/history dans les outils de développement de Home Assistant.")}</p></section>`:
          html`<div class="tiles">${list.map(d => this.thermostatTile(d, selected?.entityId === d.entityId))}</div>
          <smartpi-room-comparison .rooms=${list.map(d => this.comparisonRoom(d))}
            .end=${Date.now()/1000} .selected=${selected?.entityId ?? ""}
            @select-room=${(event: CustomEvent<string>) => void this.openRoom(event.detail)}></smartpi-room-comparison>
          ${selected?this.showDiagnostic(selected):nothing}`}
        <footer>${tr("Source : capteurs SmartPI Diagnostics v2 · Réglage de température et de preset sur sélection explicite")}</footer>
      </main>`;
  }

  static styles=css`
    :host{display:block;min-height:100vh;background:var(--primary-background-color);color:var(--primary-text-color);
      font-family:var(--ha-font-family-body,var(--primary-font-family,Roboto,Arial,sans-serif))}
    *{box-sizing:border-box}
    .room-switch{margin-inline-start:auto;max-width:48%;min-width:0;min-height:44px;
      padding-inline:var(--ha-space-2,8px);font:inherit;font-size:var(--ha-font-size-m,14px);
      border:1px solid var(--divider-color);border-radius:var(--ha-border-radius-md,8px);
      background:var(--ha-card-background,var(--card-background-color));color:var(--primary-text-color)}
    .room-switch:focus-visible{outline:3px solid var(--primary-color);outline-offset:2px}
    .snapshot{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin:var(--ha-space-4,16px) 0;
      gap:var(--ha-space-3,12px);border-block-start:1px solid var(--divider-color);padding-block-start:var(--ha-space-4,16px)}
    .snapshot dt{font-size:var(--ha-font-size-s,12px);color:var(--secondary-text-color)}
    .snapshot dd{margin:4px 0 0;font-size:var(--ha-font-size-l,18px);font-weight:var(--ha-font-weight-medium,500);
      font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
    .header{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:var(--ha-space-2,8px);min-height:var(--header-height,56px);
      padding-inline:var(--ha-space-3,12px);padding-block-start:var(--safe-area-inset-top,0px);
      background:var(--app-header-background-color,var(--card-background-color));
      color:var(--app-header-text-color,var(--primary-text-color));border-bottom:var(--app-header-border-bottom,1px solid var(--divider-color))}
    .header h1{margin:0;font-size:var(--ha-font-size-xl,20px);font-weight:var(--ha-font-weight-normal,400);overflow-wrap:anywhere}
    .eyebrow{font-size:11px;font-weight:700;letter-spacing:.12em;color:var(--secondary-text-color)}
    .tag{border:1px solid var(--divider-color);border-radius:30px;padding:7px 11px;font-size:12px;white-space:nowrap}
    main{max-width:1260px;margin:auto;padding:23px 18px}
    .flex{display:flex;gap:10px;align-items:center}.spread{justify-content:space-between}.intro{margin-bottom:14px}
    .intro h2,.subhead h2{font-size:22px;margin:5px 0}.small{font-size:12px}.muted{color:var(--secondary-text-color)}
    .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:var(--ha-space-3,12px);margin-bottom:var(--ha-space-4,16px)}
    .thermostat-card{display:flex;min-width:0}
    /* A cold custom panel can load before Home Assistant registers ha-card. */
    .thermostat-card:not(:defined),.hero:not(:defined){background:var(--ha-card-background,var(--card-background-color));
      border:var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color));
      border-radius:var(--ha-card-border-radius,var(--ha-border-radius-lg,12px));box-shadow:var(--ha-card-box-shadow,none)}
    .tile{position:relative;isolation:isolate;overflow:hidden;overflow-wrap:anywhere;min-width:0;width:100%;
      background:none;color:inherit;border:0;border-radius:var(--ha-card-border-radius,var(--ha-border-radius-lg,12px));
      font:inherit;cursor:pointer;text-align:start;
      display:flex;flex-direction:column;gap:var(--ha-space-1,4px);padding:var(--ha-space-3,12px)}
    button:focus-visible,summary:focus-visible{outline:3px solid var(--primary-color);outline-offset:3px}
    .tile[aria-pressed="true"]{box-shadow:inset 0 0 0 2px var(--primary-color)}
    .tile-level{position:absolute;inset:auto 0 0;background:var(--primary-color);opacity:.10;z-index:-1;pointer-events:none}
    .tile-name{line-height:var(--ha-line-height-condensed,1.3)}
    .tile-mode,.tile-target,.tile-command{display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--ha-space-1,4px);font-size:var(--ha-font-size-s,12px)}
    .tile-mode{color:var(--secondary-text-color)}
    .tile-mode span:first-child::before{content:"";display:inline-block;width:.55em;height:.55em;border-radius:50%;
      background:var(--mode-color,currentColor);margin-inline-end:var(--ha-space-1,4px);vertical-align:.12em}
    .mode-frost{--mode-color:var(--info-color)}.mode-eco{--mode-color:var(--success-color)}
    .mode-comfort,.mode-boost{--mode-color:var(--error-color)}
    .tile-check{color:var(--primary-text-color)}
    .tile-command{border-top:1px solid var(--divider-color);padding-top:var(--ha-space-2,8px)}
    .tile-status{font-size:var(--ha-font-size-s,12px);color:var(--secondary-text-color)}
    .learning-details{border-top:1px solid var(--divider-color);padding-top:12px}.learning-details summary{font-size:13px;min-height:30px}
    .learning-summary{display:grid;gap:var(--ha-space-2,8px);margin-block-end:var(--ha-space-3,12px);overflow-wrap:anywhere}
    .learning-summary p{margin:0;color:var(--secondary-text-color)}
    .learning-step-progress{display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:var(--ha-space-2,8px)}
    .big{font-size:var(--ha-font-size-2xl,24px);font-weight:var(--ha-font-weight-bold,700);font-variant-numeric:tabular-nums}
    .tile-bottom{font-size:var(--ha-font-size-s,12px);color:var(--secondary-text-color)}
    .surface{background:var(--ha-card-background,var(--card-background-color));border:var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color));border-radius:var(--ha-card-border-radius,var(--ha-border-radius-lg,12px))}
    .hero{display:block;padding:var(--ha-space-5,20px)}.hero h2{margin:4px 0;font-size:25px;overflow-wrap:anywhere}
    .metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px;margin-top:14px}
    .metric{background:var(--secondary-background-color,var(--primary-background-color));border-radius:10px;
      padding:14px;display:flex;flex-direction:column;gap:8px;min-width:0}
    .metric span{font-size:12px;color:var(--secondary-text-color)}.metric strong{font-size:21px;overflow-wrap:anywhere}
    .track{height:9px;background:var(--divider-color);border-radius:20px;overflow:hidden;margin-top:8px}
    .fill{height:100%;border-radius:20px}.applied{background:var(--primary-color)}.pi{background:#529ad8}.ff{background:#ab82c6}.cmd{background:#999}
    progress{width:100%;height:16px;accent-color:var(--primary-color)}
    .learn{margin-top:20px;font-size:13px}.columns{display:grid;grid-template-columns:1fr 1fr;gap:15px;margin-top:16px}
    .surface{padding:20px}.surface h3{margin:0 0 13px;font-size:17px}
    .surface p,.surface li{font-size:14px;line-height:1.55}.surface ul{margin:0;padding-left:18px}.surface li{margin-bottom:8px}
    .power{margin:14px 0}.power-label{display:flex;justify-content:space-between;gap:8px;font-size:13px}
    .foot{font-size:12px!important;color:var(--secondary-text-color)}
    .subhead{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:28px 0 12px}
    .details-list{display:grid;gap:10px;margin-bottom:10px}
    summary{display:flex;justify-content:space-between;cursor:pointer;list-style:none;font-weight:600;font-size:15px}
    summary::-webkit-details-marker{display:none}details[open] .chevron{transform:rotate(180deg)}
    .detail-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 18px;margin-top:12px}
    .detail{border-bottom:1px solid var(--divider-color);padding:11px 0;display:flex;justify-content:space-between;gap:12px;font-size:13px}
    .detail span{color:var(--secondary-text-color)}.detail strong{text-align:right;overflow-wrap:anywhere}
    .raw pre{overflow:auto;max-height:340px;background:var(--primary-background-color);padding:12px;border-radius:8px;font-size:11px}
    .soon{margin-top:10px}.empty{margin-bottom:18px}footer{padding:21px 0;color:var(--secondary-text-color);font-size:12px}
    smartpi-visual-diagnostics, :focus {scroll-margin-block-start:calc(var(--header-height,56px) + var(--safe-area-inset-top,0px) + 8px)}
    @media(max-width:760px){.snapshot{display:none}}
    @media(max-width:850px){.metrics{grid-template-columns:repeat(2,1fr)}.columns,.detail-grid{grid-template-columns:1fr}}
    @media(max-width:520px){main{padding:14px 11px}.hero,.surface{padding:15px}.tiles{grid-template-columns:1fr;gap:var(--ha-space-1,4px)}
      .header h1 span{display:none}
      .room-switch{max-width:58%}
      .intro{margin-bottom:var(--ha-space-2,8px)}
      .intro h2{font-size:var(--ha-font-size-l,18px)}
      .tile{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:2px 10px}
      .tile-name{font-size:var(--ha-font-size-m,14px)}
      .tile-mode{grid-column:1;grid-row:2}
      .tile .big{grid-column:2;grid-row:1;font-size:var(--ha-font-size-l,18px);text-align:end}
      .tile-target{grid-column:2;grid-row:2;justify-content:end}
      .tile-command{grid-area:1/3/3/4;display:grid;justify-items:end;align-content:center;
        border:0;border-inline-start:1px solid var(--divider-color);padding:0 0 0 8px}
      .tile-command b{font-size:var(--ha-font-size-m,14px)}
      .tile-bottom,.tile-status,.tile smartpi-publication-quality{grid-column:1/-1}
      .tile-bottom{display:none}
      .tile[aria-pressed=true] .tile-bottom{display:block}
      .tile smartpi-publication-quality{--smartpi-compact: none}
      .tile-check{font-weight:var(--ha-font-weight-bold,700)}
      .tile-mode{justify-content:start}
      .tile-name{grid-column:1;hyphens:auto}
      .tile-mode,.tile-name{min-width:0}
      .tile-target{font-size:var(--ha-font-size-s,12px)}
      .hero .spread{gap:4px}
      .tile{padding:var(--ha-space-2,8px)}.big{font-size:var(--ha-font-size-xl,20px)}
      .metric strong{font-size:18px}.hero h2{font-size:23px}.hero .spread{align-items:flex-start;flex-direction:column}
      .subhead{display:block}}
    @media(max-width:360px){
      .tile{column-gap:6px}
      .tile-name{grid-column:1/-1}
      .tile .big{grid-row:2;grid-column:1;text-align:start}
      .tile-mode{grid-row:3}
      .tile-target{grid-row:2/4;display:grid;justify-items:end}
      .tile-command{grid-row:2/4}
    }
  `;
}
