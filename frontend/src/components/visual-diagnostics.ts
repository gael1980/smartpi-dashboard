import type {ModelMetrics} from "./views/types";
import {diagnosticsStyles} from "./diagnostics-styles";
import { LitElement, html, svg, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import {
  display,
  at,
  hasDiagnosticValue,
  setpointPath,
  isSmartPIV1,
  reliableValue,
  record,
  type HassLike,
  type SmartPIDiagnostic,
} from "../adapter";
import { readHistory, type HistoryConnection } from "../services/history";
import { RecorderFormatError, usable, learningMarks, observedEvents, observedTracking, seriesAvailability, stateSegments, timestamp, valueAt, archivedUnit, compatibleSampleUnits, type LearningMark, type Sample } from "../utils/timeseries";
import { roomForecastScores } from "../utils/evidence";
import { ControlPresentation } from "../utils/control";
import { diagnosticLabel } from "../utils/smartpi-explanations";
import "./time-chart";
import {archivedDiagnostic} from "../utils/archived-diagnostic";
import "./control-diagram";
import "./diagnostic-projection";
import {supervisionView} from "./views/supervision";
import {regulationView} from "./views/regulation";
import {modelView} from "./views/model";
import {learningView} from "./views/learning";
import type { Curve, TimeChart } from "./time-chart";
import {dateTimeFormat, tr, N_, numberFormat, perLanguage, locale} from "../i18n";
// Curve labels are translated once per language; identities stay stable for comparisons.
const curveSets = perLanguage(() => {
  const temp: Curve[] = [
    {
      label: tr("Intérieure mesurée"),
      path: "temperature.indoor",
      color: "#2689ca",
      unit: "°C",
    },
    {
      label: tr("Consigne filtrée"),
      path: "setpoint.filtered_setpoint",
      color: "#d6892e",
      unit: "°C",
      step: true,
    },
  ];
  const learningTemp = temp.map((curve) => curve.step ? { ...curve, dash: [6, 4] } : curve);
  const power: Curve[] = [
    {
      label: tr("Appliquée"),
      path: "power.applied_percent",
      color: "#2689ca",
      unit: "%",
      step: true,
    },
    {
      label: tr("Demandée"),
      path: "power.command_percent",
      color: "#d6892e",
      unit: "%",
      step: true,
    },
    {
      label: "PI",
      path: "power.pi_percent",
      color: "#9d78bd",
      unit: "%",
      step: true,
    },
    {
      label: "FF",
      path: "power.ff_percent",
      color: "#39a38a",
      unit: "%",
      step: true,
    },
  ];
  return {temp, learningTemp, power};
});

const signedDegrees = () => numberFormat({
  maximumFractionDigits: 2,
  signDisplay: "exceptZero",
});

@customElement("smartpi-visual-diagnostics")
export class VisualDiagnostics extends LitElement {
  @property({ attribute: false }) hass?: HassLike & Partial<HistoryConnection>;
  @property({ attribute: false }) diagnostic?: SmartPIDiagnostic;
  @property({ attribute: false }) session: Sample[] = [];
  @state() private tab = "evolution";
  @state() private hiddenLearning: LearningMark["kind"][] = [];
  @state() private expert = false;
  @state() private hours = 24;
  @state() private end = Date.now() / 1000;
  @state() private range: [number, number] = [this.end - 86400, this.end];
  @state() private recorder: Sample[] = [];
  @state() private loading = false;
  @state() private error = "";
  @state() private preferSession = false;
  @state() private followNow = true;
  @state() private inspection?: { entityId: string; recorder: boolean; time: number };
  @state() private replay = false;
  @state() private livePublicationMissing = false;
  @state() private deadbandOpen = false;
  @state() private qualityOpen = false;
  @state() private piMemoryOpen = false;
  @state() private block?: "pi" | "ff" | "model";

  private async inspectBlock(block: "pi" | "ff" | "model") {
    this.block = block;
    if (block !== "model")
      this.renderRoot.querySelector<TimeChart>(".command-chart smartpi-time-chart")
        ?.showCurve(`power.${block}_percent`);
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>("#block-title")?.focus();
  }

  private inspect(time: number) {
    if (!this.diagnostic) return;
    this.livePublicationMissing = false;
    this.followNow = false;
    this.inspection = { entityId: this.diagnostic.entityId, recorder: this.usingRecorder, time };
  }
  private async inspectEvent(time: number) {
    this.inspect(time);
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>("#inspection-title")?.focus();
  }
  private async openLivePublication() {
    const time = timestamp(this.diagnostic?.lastUpdated);
    const source = this.usingRecorder ? this.recorder : this.session;
    const match = this.diagnostic?.available && time !== null
      ? this.windowData(source).samples.find((sample) => !sample.observedAt && sample.time === time)
      : undefined;
    this.tab = "evolution";
    this.inspection = undefined;
    this.livePublicationMissing = !match;
    if (match) this.inspect(match.time);
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>("#inspection-title")?.focus();
  }
  private eventCache?: {all:Sample[]; locale:string; events:ReturnType<typeof observedEvents>};
  private filteredCache?: {
    all: Sample[];
    locale: string;
    start: number;
    end: number;
    samples: Sample[];
    events: ReturnType<typeof observedEvents>;
    tracking: ReturnType<typeof observedTracking>;
    complete: number;
    gaps: number;
    hasV1: boolean;
    hasLegacy: boolean;
    unit: string;
    compatible: boolean;
  };
  private get usingRecorder() {
    return (
      this.recorderEntity === this.diagnostic?.entityId &&
      !this.preferSession &&
      usable(this.recorder)
    );
  }
  protected willUpdate(changed: Map<string, unknown>) {
    if (
      this.followNow &&
      !this.usingRecorder &&
      (changed.has("session") ||
        changed.has("preferSession") ||
        changed.has("recorder"))
    ) {
      const latest = this.session.at(-1)?.time;
      if (latest !== undefined && latest > this.range[1]) {
        this.end = latest;
        this.range = [latest - this.hours * 3600, latest];
      }
    }
  }
  private windowData(all: Sample[]) {
    if (
      this.filteredCache?.all === all &&
      this.filteredCache.locale === locale() &&
      this.filteredCache.start === this.range[0] &&
      this.filteredCache.end === this.range[1]
    )
      return this.filteredCache;
    const samples = all.filter(
      (s) => s.time >= this.range[0] && s.time <= this.range[1],
    );
    if (this.eventCache?.all !== all || this.eventCache.locale !== locale()) {
      this.eventCache = {all,locale:locale(),events:observedEvents(all)};
    }
    return (this.filteredCache = {
      all,
      locale: locale(),
      start: this.range[0],
      end: this.range[1],
      samples,
      tracking: observedTracking(samples),
      complete: samples.filter(s => valueAt(s, "error") !== null && valueAt(s, "power.applied_percent") !== null).length,
      gaps: samples.filter((s,i) => i>0 && s.time-samples[i-1].time>600).length,
      hasV1: samples.some(isSmartPIV1),
      hasLegacy: samples.some(s => !isSmartPIV1(s) && valueAt(s, "setpoint.filtered_setpoint") !== null),
      unit: archivedUnit(samples),
      compatible: compatibleSampleUnits(samples),
      events: this.eventCache.events.filter(
        (e) => e.time >= this.range[0] && e.time <= this.range[1],
      ),
    });
  }
  private generation = 0;
  private recorderEntity = "";
  protected updated(changed: Map<string, unknown>) {
    const old = changed.get("diagnostic") as SmartPIDiagnostic | undefined;
    if (
      changed.has("diagnostic") &&
      old?.entityId !== this.diagnostic?.entityId
    ) {
      this.recorder = [];
      this.preferSession = false;
      this.livePublicationMissing = false;
      this.reset();
      void this.load();
    }
  }
  disconnectedCallback() {
    ++this.generation;
    this.filteredCache = undefined;
    this.eventCache = undefined;
    this.recorder = [];
    this.session = [];
    this.loading = false;
    super.disconnectedCallback();
  }
  connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) void this.load();
  }
  private reset() {
    this.followNow = true;
    this.end = Date.now() / 1000;
    this.range = [this.end - this.hours * 3600, this.end];
  }
  private shift(direction: number) {
    this.followNow = false;
    const width = this.range[1] - this.range[0],
      now = Date.now() / 1000,
      min = this.end - 48 * 3600;
    const end = Math.min(
      now,
      Math.max(min + width, this.range[1] + (direction * width) / 2),
    );
    this.range = [end - width, end];
  }
  private zoom(factor: number) {
    this.followNow = false;
    const [a, b] = this.range,
      width = Math.max(60, Math.min(48 * 3600, (b - a) * factor));
    this.range = [b - width, b];
  }
  private async load() {
    this.inspection = undefined;
    this.livePublicationMissing = false;
    const generation = ++this.generation,
      d = this.diagnostic;
    this.loading = true;
    this.error = "";
    this.recorder = [];
    if (!d || !this.hass?.callWS) {
      this.error =
        N_("Lecture Recorder non disponible dans cette connexion. Historique de session utilisé.");
      this.loading = false;
      return;
    }
    try {
      const end = Date.now() / 1000;
      const samples = await readHistory(
        this.hass as HistoryConnection,
        d.entityId,
        end - 48 * 3600,
        end,
        () => generation !== this.generation,
      );
      if (generation !== this.generation) return;
      this.recorderEntity = d.entityId;
      this.recorder = samples;
      if (!usable(samples))
        this.error =
          N_("Recorder ne fournit aucune série v2 exploitable. Historique de session utilisé.");
    } catch (error) {
      if (generation !== this.generation) return;
      this.error =
        error instanceof RecorderFormatError
          ? error.message
          : N_("Lecture Recorder refusée ou impossible. Historique de session utilisé ; vérifier les droits et Recorder.");
    } finally {
      if (generation === this.generation) this.loading = false;
    }
  }
  private trackingPanel(tracking: ReturnType<typeof observedTracking>, total: number, unit: string, v1: boolean, mixed: boolean) {
    const { pairs, signedMedian, absoluteMedian, largestInterval, firstTime, lastTime } = tracking;
    return html`<section class="pane tracking" aria-labelledby="tracking-heading">
      <div class="tracking-title">
        <h3 id="tracking-heading">${mixed ? tr("Écarts par référence") : v1 ? tr("Écart à la consigne") : tr("Écart à la consigne filtrée")}</h3>
        <span>${mixed ? tr("Consigne filtrée ou publiée selon la période") : v1 ? tr("Consigne − température intérieure") : tr("Consigne filtrée − température intérieure")}</span>
      </div>
      <dl class="metrics">
        <div><dt>${tr("Couples valides")}</dt><dd>${pairs} / ${total}</dd></div>
        <div><dt>${tr("Médiane signée")}</dt><dd>${signedMedian === null ? tr("Indisponible") : `${signedDegrees().format(signedMedian)} ${unit}`}</dd></div>
        <div><dt>${tr("Médiane absolue")}</dt><dd>${display(absoluteMedian, " " + unit)}</dd></div>
        <div><dt>${tr("Plus long intervalle entre couples")}</dt><dd>${display(largestInterval === null ? null : largestInterval / 60, " min", 1)}</dd></div>
      </dl>
      ${firstTime === null || lastTime === null ? nothing : html`<p class="foot tracking-observed">
        ${firstTime === lastTime
          ? tr("Couple observé le {0}", new Date(firstTime * 1000).toLocaleString(locale()))
          : tr("Couples observés du {0} au {1}", new Date(firstTime * 1000).toLocaleString(locale()), new Date(lastTime * 1000).toLocaleString(locale()))}
      </p>`}
      ${!mixed && pairs >= 2 && signedMedian === null ? html`<p>${tr("Résumé indisponible : les couples traversent des unités ou des contextes enregistrés différents. Réduisez la période.")}</p>` : nothing}
      <p>${mixed ? tr("Références ou contextes différents. Zoomez sur une période homogène.") : pairs < 2
        ? tr("Deux couples valides dans la fenêtre sont nécessaires pour résumer l’écart.")
        : v1 ? tr("Un écart positif indique une température sous la consigne. La médiane absolue indique la taille typique de l’écart observé.")
          : tr("Un écart positif indique une température sous la consigne filtrée. La médiane absolue indique la taille typique de l’écart observé.")}</p>
      <details>
        <summary>${tr("Méthode et limites")}</summary>
        <p>${tr("Chaque couple provient d’une même publication et compte une fois, indépendamment de l’intervalle entre les points. Les publications incomplètes sont exclues des médianes. Le plus long intervalle décrit l’espacement des couples valides.")}</p>
        <p>${tr("Ces valeurs décrivent les publications de la source et de la fenêtre affichées. L’évaluation d’une durée de confort ou d’une réponse à un changement de consigne demande des données et un protocole adaptés.")}</p>
      </details>
    </section>`;
  }
  private async focusSeriesInterval([from, to]: [number, number]) {
    const margin = Math.max(30, (to - from) / 10);
    this.followNow = false;
    this.inspection = undefined;
    this.replay = false;
    this.livePublicationMissing = false;
    this.range = [Math.max(this.range[0], from - margin), Math.min(this.range[1], to + margin)];
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLElement>("#history-source")?.focus();
  }
  private renderSeriesQuality(samples: Sample[], temperatureCurves: Curve[], power: Curve[], hasV1: boolean, bandCurves: Curve[]) {
    const series: Array<{path: string; label: string; v1?: boolean; optional?: boolean}> = [
      ...temperatureCurves.map(({path, label}) => ({
        path, label,
        v1: path === "setpoint.filtered_setpoint" ? false : path === "temperature.indoor" ? undefined : true,
      })),
      ...power,
      {path: "temperature.outdoor", label: tr("Température extérieure"), optional:true},
      ...(hasV1 ? [{path:"error.published", label:tr("Écart à la consigne"), v1:true}] : []),
      ...(temperatureCurves.some(c=>c.path==="setpoint.filtered_setpoint")
        ? [{path:"error.filtered", label:tr("Écart filtré"), v1:false}] : []),
      ...(hasV1 ? [
        {path: "power.p_percent", label: tr("Terme proportionnel P"), v1: true},
        {path: "power.i_percent", label: tr("Terme intégral I"), v1: true},
        {path: "model.dead_time_s", label: tr("Temps mort du modèle de réponse"), v1: true},
        {path: "model.response_time_constant_s", label: tr("Constante de temps de l’émetteur"), v1: true},
      ] : []),
      {path: "control.kp", label: tr("Kp publié")},
      {path: "control.ki", label: tr("Ki publié")},
      {path: "temperature.integral_error", label: tr("Mémoire intégrale publiée")},
      {path: "model.a", label: tr("A appris")},
      {path: "model.b", label: tr("B appris")},
      {path: "water.water_temperature", label: tr("Température de l’eau"), optional: true},
      {path: "live.learning.emea_samples_a", label: tr("Mesures A"), optional: true},
      {path: "live.learning.emea_samples_b", label: tr("Mesures B"), optional: true},
      {path: "band.state", label: tr("Bande morte"), optional: true},
      ...bandCurves,
    ];
    const rows = series.map(s => ({...s, ...seriesAvailability(samples, s.path, s.v1)}))
      .filter(s => !s.optional || s.present > 0);
    return html`<div class="forecast-wrap quality-series" tabindex="0" role="region" aria-label=${tr("Disponibilité par série")}>
      <table>
        <caption>${tr("Disponibilité par série")}</caption>
        <thead><tr>
          <th scope="col">${tr("Série")}</th>
          <th scope="col">${tr("Valeurs absentes / publications")}</th>
          <th scope="col">${tr("Plus long intervalle entre valeurs")}</th>
        </tr></thead>
        <tbody>${rows.map(({path, label, present, missing, longest}) => {
          const duration = longest ? display((longest[1] - longest[0]) / 60, " min", 1) : null;
          return html`<tr data-path=${path}>
            <th scope="row">${label}</th>
            <td>${present + missing ? html`${display(missing, "", 0)} / ${display(present + missing, "", 0)}` : "—"}</td>
            <td>${longest && duration ? html`<button type="button" aria-label=${tr("Afficher l’intervalle de {0} ({1})", label, duration)}
              @click=${() => void this.focusSeriesInterval(longest)}>${duration}</button>` : "—"}</td>
          </tr>`;
        })}</tbody>
      </table>
    </div>
    <p>${tr("Les lignes propres à une génération comptent les publications de cette génération. Le plus long intervalle relie deux valeurs disponibles de même contexte, même si des publications intermédiaires sont incomplètes.")}</p>`;
  }
  private inspectionPanel(d: SmartPIDiagnostic, sample: Sample | undefined, fromRecorder: boolean) {
    const snapshot = sample ? archivedDiagnostic(d, sample) : d;
    const view = new ControlPresentation(snapshot);
    const {route, v1} = view;
    const source = sample ? (fromRecorder ? "Recorder" : "Session") : tr("Instantané SmartPI");
    const time = sample ? new Date(sample.time * 1000) : d.lastUpdated ? new Date(d.lastUpdated) : null;
    const format = (value: unknown, unit = "", digits = 2) =>
      value == null && sample && snapshot.available ? tr("Non archivé") : display(value, unit.replace("°C",sample ? sample.unit ?? tr("unité source") : d.temperatureUnit ?? tr("unité source")), digits);
    const row = (label: string, value: unknown, unit = "", digits = 2, required = false) =>
      required || hasDiagnosticValue(value) ? html`<dt>${label}</dt><dd>${format(value, unit, digits)}</dd>` : nothing;
    const published = (label: string, path: string, unit = "", digits = 2, required = false) =>
      row(label, at(snapshot.live, path), unit, digits, required);
    const fields = [
      [tr("Température intérieure mesurée"), "temperature.indoor", " °C"],
      [view.setpointTitle, setpointPath(snapshot), " °C"],
      ...(v1 ? [[tr("Température anticipée"), "temperature.anticipated", " °C"]] : []),
      [tr("Commande demandée"), "power.command_percent", " %"],
      [tr("Commande appliquée"), "power.applied_percent", " %"],
    ];
    const block = this.block;
    const blockButton = (id: "pi" | "ff" | "model", label: string) =>
      html`<button type="button" aria-pressed=${block === id} aria-controls="block-detail"
        @click=${() => void this.inspectBlock(id)}>${label}</button>`;
    const path = route === "direct"
      ? [tr("Consigne et mesure"), view.directMode, tr("Commande publiée"), tr("Pièce")]
      : [tr("Consigne et mesure"), html`<span>${tr("Voies P et I")}</span> → ${blockButton("pi", "PI")}`,
          html`+ ${blockButton("ff", v1 ? tr("Feedforward") : tr("Anticipation"))}`, tr("Limites et temporisation"), tr("Commande publiée"), tr("Pièce")];
    const blockFields = {
      pi: [
        [tr("Contribution PI"), "power.pi_percent", " %"],
        ...(v1 ? [
          [tr("Terme proportionnel P"), "power.p_percent", " %"],
          [tr("Terme intégral I"), "power.i_percent", " %"],
        ] as const : []),
      ],
      ff: [
        [v1 ? tr("Feedforward de maintien") : tr("Anticipation retenue"), "power.ff_percent", " %"],
        ...(v1 ? [
          [tr("Consigne"), "temperature.setpoint", " °C"],
          [tr("Température extérieure"), "temperature.outdoor", " °C"],
        ] as const : []),
      ],
      model: [[tr("Gain thermique estimé A"), "model.a", " °C/min/u"], [tr("Pertes estimées B"), "model.b", tr(" min⁻¹")]],
    } as const;
    const twinPath = "analysis.twin.twin_T_steady";
    const twin = reliableValue(snapshot.live, twinPath, "analysis.twin.twin_T_steady_reliable");
    const blockRows = block ? [
      ...blockFields[block].map(([label, path, unit]) => published(label, path, unit, block === "model" ? 6 : 2)),
      ...(block === "pi" ? [
        published(tr("Erreur de la voie P"), "analysis.control.error_p", " °C"),
        published(tr("Erreur brute de la voie I"), "temperature.error", " °C"),
      ] : []),
      block === "ff" && v1 && hasDiagnosticValue(at(snapshot.live, "analysis.feedforward.reason"))
        ? row(tr("Motif ou contexte publié"), view.feedforwardReason) : nothing,
      block === "ff" && !v1 ? published(tr("État FF3"), "feedforward.ff3_status") : nothing,
      block === "model" && !v1 ? row(tr("Équilibre estimé par le Twin"), twin, " °C") : nothing,
    ].filter(item => item !== nothing) : [];
    return html`${sample ? html`<section class="replay-bar">
      <strong>${tr("Historique")} · ${source} · ${time?.toLocaleString(locale())}</strong>
      <label>${tr("Parcourir les publications")} <input aria-label="${tr("Publication historique")}" type="range" min="0" max=${Math.max(0,this.windowData(fromRecorder?this.recorder:this.session).samples.length-1)}
        .value=${String(this.windowData(fromRecorder?this.recorder:this.session).samples.findIndex(s=>s.time===sample.time))}
        @input=${(e:Event)=>{const sample=this.windowData(fromRecorder?this.recorder:this.session).samples[Number((e.target as HTMLInputElement).value)];if(sample)this.inspect(sample.time);}}></label>
      <button type="button" aria-pressed=${this.replay} @click=${()=>{this.replay=!this.replay;}}>${tr("Schéma de cette publication")}</button>
      <p>${fromRecorder ? tr("Recorder conserve les champs publiés pour l’historique. Le détail disponible dépend de la génération et de l’enregistrement du direct.") : tr("Seuls les champs de la publication sélectionnée sont affichés.")}</p>
      ${this.replay ? html`<smartpi-control-diagram .historical=${true} .diagnostic=${snapshot} .expert=${this.expert}></smartpi-control-diagram>`:nothing}
    </section>`:nothing}<section class="synoptic" aria-labelledby="synoptic-title">
        <h3 id="synoptic-title">${tr("Synoptique de régulation")}</h3>
        <ol class="signal-path" aria-label=${route === "unavailable" ? tr("Schéma de référence") : tr("Voie déclarée")}>
          ${path.map((label, i) => html`<li class=${route === "unavailable" ? "" : "active-path"}>
            ${i ? html`<span aria-hidden="true">${i === 2 && route !== "direct" ? "" : "→"}</span>` : nothing}
            ${label}</li>`)}
        </ol>
        <p>${route === "pi" ? tr("Voie PI active") : route === "direct" ? tr("Voie directe déclarée") : tr("Chemin actif non vérifié")}</p>
        <p>${tr("↶ Retour de la mesure")} · ${blockButton("model", tr("Modèle thermique"))}</p>
      </section>
      <aside class="publication" aria-labelledby="inspection-title">
        <h3 id="inspection-title" tabindex="-1">${sample ? tr("Publication sélectionnée") : tr("En direct")}</h3>
        <p role="status" class="inspection-status">
          ${source} · ${sample?.observedAt ? tr("Observation de session") : tr("Publication")} ·
          ${time && Number.isFinite(time.valueOf())
            ? html`<time datetime=${time.toISOString()}>${time.toLocaleString(locale())}</time>`
            : tr("Horodatage indisponible")}
        </p>
        <dl>
          <dt>${tr("État publié")}</dt><dd>${snapshot.state}</dd>
          ${snapshot.available ? html`
            ${fields.map(([label, path, unit]) => published(label, path, unit, 2, !sample && path !== "temperature.anticipated"))}
            ${sample ? row(v1 ? tr("Écart à la consigne") : tr("Écart à la consigne filtrée"),
              valueAt(sample, "error"), " °C") : nothing}
            ${v1 ? html`
              ${published(tr("Phase de régulation"), "control.phase")}
              ${published(tr("Étape d’apprentissage"), "learning.stage")}
              ${row(tr("Situation signalée"), diagnosticLabel(at(snapshot.live, "learning.block_reason")))}
              ${published(tr("État de calibration"), "calibration.state")}` : nothing}
            ${published(tr("État de l’intégrale"), "temperature.integral_mode")}
            ${published(tr("Saturation déclarée"), "control.saturation_state")}
            ${published(tr("Limitation par temporisation"), "analysis.control.forced_by_timing")}
          ` : row(tr("Diagnostics"), tr("Indisponible"))}
        </dl>
        <div id="block-detail">
          ${block ? html`<h4 id="block-title" tabindex="-1">
              ${{ pi: tr("Détails PI"), ff: v1 ? tr("Détails du feedforward") : tr("Détails anticipation"), model: tr("Détails du modèle") }[block]}
            </h4>
            ${blockRows.length ? html`<dl>${blockRows}</dl>` : html`<p>${tr("Aucun détail publié.")}</p>`}` : nothing}
        </div>
        <button type="button" aria-disabled=${!sample} @click=${() => { this.inspection = undefined; }}>
          ${tr("Revenir au direct")}
        </button>
        <button type="button" @click=${() => this.renderRoot.querySelector<HTMLElement>("#journal-title")?.focus()}>
          ${tr("Voir le journal")}
        </button>
      </aside>`;
  }
  private renderStateTimeline(samples: Sample[], fromRecorder: boolean, selectedTime?: number) {
    const lanes = [
      {label: tr("Phase de régulation"), segments: stateSegments(samples, "control.phase")},
      {label: tr("État de l’intégrale"), segments: stateSegments(samples, "temperature.integral_mode")},
      {label: tr("Apprentissage et calibration"), segments: stateSegments(samples, "learning.stage", "learning.block_reason", "calibration.state")},
    ];
    const [start, end] = this.range;
    if (!lanes.some(lane => lane.segments.length)) return nothing;
    const x = (time: number) => 1000 * (time - start) / (end - start);
    const date = dateTimeFormat({dateStyle: "short", timeStyle: "medium"});
    const palette = ["#2985bc", "#30917d", "#a46bc5", "#b87635", "#ae556e"];
    const changes = lanes.flatMap(lane => lane.segments.map(segment => ({lane: lane.label, ...segment})))
      .sort((a, b) => b.start - a.start).slice(0, 60);
    return html`<section class="state-timeline" slot="context-bars">
      <h3>${tr("Chronologie des états")}</h3>
      <p class="foot">${fromRecorder ? "Recorder" : "Session"} · ${tr("Les traits relient deux publications du même état à 10 min d’intervalle au plus. Les espaces vides signalent un intervalle sans état établi.")}</p>
      ${lanes.filter(lane => lane.segments.length).map(lane => {
        const paths = new Map<string, string>();
        for (const segment of lane.segments) {
          const left = Math.min(998, Math.max(0, x(segment.start)));
          const right = Math.min(1000, Math.max(left + 2, x(segment.end)));
          paths.set(segment.label, (paths.get(segment.label) ?? "") + `M${left.toFixed(2)},9H${right.toFixed(2)}`);
        }
        return html`<div class="state-lane">
          <strong>${lane.label}</strong>
          <svg viewBox="0 0 1000 18" preserveAspectRatio="none" aria-hidden="true"
            @click=${(event: MouseEvent) => {
              const bounds = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
              if (!bounds.width) return;
              const time = start + (end - start) * (event.clientX - bounds.left) / bounds.width;
              const segment = lane.segments.find(segment => segment.start <= time && time <= segment.end);
              if (segment) void this.inspectEvent(segment.start);
              else {
                const near = lane.segments.find(segment => Math.abs(x(segment.start) - x(time)) < 1000 * 4 / bounds.width);
                if (near) void this.inspectEvent(near.start);
              }
            }}>
            ${[...paths].map(([label, path], index) => svg`<path d=${path} stroke=${palette[index % palette.length]} stroke-width="12"><title>${label}</title></path>`)}
            ${selectedTime === undefined ? nothing : svg`<line x1=${x(selectedTime)} x2=${x(selectedTime)} y1="0" y2="18" stroke="currentColor" vector-effect="non-scaling-stroke" />`}
          </svg>
          <div class="state-legend">${[...paths.keys()].map((label, index) => html`<span><i style=${"background:" + palette[index % palette.length]} aria-hidden="true"></i>${label}</span>`)}</div>
        </div>`;
      })}
      ${changes.length ? html`<details><summary>${tr("Publications de la frise ({0} dernières au maximum)", 60)}</summary>
        <ul class="state-publications">${changes.map(change => html`<li>
          <button type="button" aria-pressed=${selectedTime === change.start} @click=${() => void this.inspectEvent(change.start)}>
            ${date.format(change.start * 1000)} · ${change.lane} · ${change.label}
          </button>
        </li>`)}</ul>
      </details>` : nothing}
    </section>`;
  }

  private renderForecastQuality(d: SmartPIDiagnostic) {
    const scores = roomForecastScores(d.live);
    const max = Math.max(0, ...scores.map(score => Math.max(score.model ?? 0, score.unchanged ?? 0)));
    const hasErrors = scores.some(score => score.model !== null || score.unchanged !== null);
    const hasCounts = scores.some(score => score.checks !== null);
    const published = timestamp(d.lastUpdated);
    const formatted = (n: number | null) => n === null ? "—" : display(n, " °C", 3);
    return html`<section class="pane forecast-quality">
      <h3>${tr("Qualité du modèle de pièce")}</h3>
      <p class="foot">${tr("Instantané SmartPI · erreurs quadratiques moyennes glissantes (RMSE).")}</p>
      <p class="foot">${published === null ? nothing : html`<time datetime=${new Date(published * 1000).toISOString()}>${new Date(published * 1000).toLocaleString(locale())}</time> · `}
        ${tr("SmartPI publie le nombre de comparaisons conservées par horizon. Les dates de ces comparaisons ne sont pas publiées et le zoom historique ne change pas les scores.")}</p>
      ${hasErrors || hasCounts ? html`<div class="forecast-wrap" tabindex="0" role="region" aria-label=${tr("Qualité du modèle de pièce")}>
        <table>
          <thead><tr>
            <th scope="col">${tr("Horizon")}</th><th scope="col">${tr("Modèle de pièce")}</th>
            <th scope="col">${tr("Température inchangée")}</th><th scope="col">${tr("Comparaisons conservées")}</th>
            ${hasErrors ? html`<th scope="col">${tr("Échelle commune · 0 à {0}", formatted(max))}</th>` : nothing}
          </tr></thead>
          <tbody>${scores.map(score => html`<tr>
            <th scope="row">${score.hours} h</th>
            <td>${formatted(score.model)}</td><td>${formatted(score.unchanged)}</td>
            <td>${score.checks === null ? "—" : display(score.checks, "", 0)}</td>
            ${hasErrors ? html`<td><svg viewBox="0 0 124 22" aria-hidden="true">
              <path d="M5 11H119" stroke="var(--divider-color)"/>
              ${score.model === null ? nothing : svg`<circle cx=${5 + 114 * score.model / (max || 1)} cy="7" r="4" fill="#3288c5"/>`}
              ${score.unchanged === null ? nothing : svg`<rect x=${2 + 114 * score.unchanged / (max || 1)} y="13" width="6" height="6" fill="#c07339"/>`}
            </svg></td>` : nothing}
          </tr>`)}</tbody>
        </table>
        ${hasErrors ? html`<p class="foot">${tr("Point bleu : modèle de pièce. Carré orange : température inchangée.")}</p>` : nothing}
      </div>` : html`<p>${tr("SmartPI n’a pas encore publié de valeurs d’erreur pour le modèle de pièce.")}</p>`}
      <p class="foot">${tr("Le modèle est évalué avec la commande appliquée et la température extérieure mesurée. La référence conserve la température de départ. Le modèle de pièce est expérimental et sert à l’observation.")}</p>
    </section>`;
  }

  private renderQuietPeriods(d: SmartPIDiagnostic) {
    const periods = at(d.live, "room_model.quiet_periods");
    if (!d.available || !record(periods)) return nothing;
    const count = typeof periods.count === "number" && Number.isSafeInteger(periods.count) && periods.count >= 0
      ? periods.count : null;
    const start = timestamp(at(periods, "last.start")), end = timestamp(at(periods, "last.end"));
    const last = start !== null && end !== null && start < end ? {start, end} : null;
    const reason = typeof periods.reason === "string" && periods.reason.trim() ? periods.reason : null;
    if (count === null && last === null && reason === null) return nothing;
    const date = dateTimeFormat({dateStyle: "short", timeStyle: "short", timeZone: this.hass?.config?.time_zone});
    const label = (time: number) => date.format(time * 1000);
    return html`<section class="pane quiet-periods">
      <h3>${tr("Périodes calmes détectées")}</h3>
      <p class="foot">${tr("Dernier diagnostic publié par SmartPI.")}</p>
      ${count !== null ? html`<p>${tr("Périodes calmes recensées : {0}", display(count, "", 0))}</p>` : nothing}
      ${last ? html`<p>${tr("Dernière période calme du {0} au {1}", label(last.start), label(last.end))}</p>` : nothing}
      ${reason ? html`<p class="foot">${reason}</p>` : nothing}
    </section>`;
  }

  render() {
    const {temp, learningTemp, power} = curveSets();
    const d = this.diagnostic;
    if (!d) return nothing;
    const fromRecorder = this.usingRecorder,
      all = fromRecorder ? this.recorder : this.session;
    const windowData = this.windowData(all);
    const {samples, events, tracking, unit: chartUnit, compatible: unitCompatible} = windowData;
    const v1 = isSmartPIV1(d);
    const hasV1 = samples.length ? windowData.hasV1 : v1;
    const hasLegacy = samples.length ? windowData.hasLegacy : !v1;
    const mixed = hasV1 && hasLegacy;
    const temperatureCurves = hasV1 ? [
      ...(hasLegacy ? temp : temp.slice(0, 1)),
      {label: tr("Consigne"), path: "temperature.setpoint", color: "#9b6ac1", unit: "°C", step: true},
      {label: tr("Température anticipée"), path: "temperature.anticipated", color: "#437f8a", unit: "°C", dash: [6, 4]},
    ] : temp;
    const learningCurves = hasV1 ? temperatureCurves.map(curve => curve.step ? {...curve, dash: [6, 4]} : curve) : learningTemp;
    const temperatureHeading = hasV1 ? tr("Températures et consigne") : tr("Température et consigne filtrée");
    const learning = this.tab === "learning";
    const marks = learning ? learningMarks(all).filter((mark) =>
      mark.time >= this.range[0] && mark.time <= this.range[1]
      && !this.hiddenLearning.includes(mark.kind)) : [];
    const liveView = this.tab === "regulation";
    const supervision = this.tab === "evolution";
    const point = this.inspection;
    const selected = supervision && point?.entityId === d.entityId && point.recorder === fromRecorder
      ? samples.find((sample) => sample.time === point.time)
      : undefined;
    const liveUnit = d.temperatureUnit ?? tr("unité source");
    const liveMetric = (label: string, path: string, unit = "", reliability?: string, digits = 2) => {
      const value = reliableValue(d.live, path, reliability);
      return hasDiagnosticValue(value)
        ? html`<div><span>${label}</span><strong>${display(value, unit.replace("°C", liveUnit), digits)}</strong></div>`
        : nothing;
    };
    const responseMetrics: ModelMetrics["responseMetrics"] = [
      liveMetric(tr("Temps mort du modèle de réponse"), "model.dead_time_s", " s"),
      liveMetric(tr("Constante de temps de l’émetteur"), "model.response_time_constant_s", " s"),
    ];
    const windowView = {d, samples, fromRecorder, range:this.range};
    const useSession = () => {this.preferSession = true; this.inspection = undefined; this.replay = false;};
    const setRange = (range: [number,number]) => {
      if (range[1] > range[0]) {this.followNow = false; this.range = range;}
    };
    const chart = (heading: string, curves: Curve[], percent = false, unitSensitive = curves.some(c=>c.unit.includes("°C"))) =>
      html`<section class=${percent ? "chart command-chart" : "chart"}>
        ${unitSensitive && !unitCompatible ? html`<p role="status">${tr("Unités archivées différentes dans cette fenêtre. Réduisez la période pour comparer des valeurs de même unité.")}</p>` : nothing}
        <smartpi-time-chart
          .heading=${heading}
          .marks=${learning && curves === learningCurves ? marks : []}
          .thermalPhases=${learning && curves === learningCurves}
          .samples=${!unitSensitive || unitCompatible ? samples : []}
          .curves=${curves.map(c=>({...c,unit:c.unit.replace("°C",chartUnit)}))}
          .range=${this.range}
          .recorder=${fromRecorder}
          .percent=${percent}
          .syncKey=${d.entityId}
          .inspectable=${supervision}
          .selectedTime=${selected?.time ?? null}
          @inspect-publication=${(e: CustomEvent<number>) => this.inspect(e.detail)}
          @time-range=${(e: CustomEvent<[number, number]>) => {
            setRange(e.detail);
          }}
          @plot-layout=${(event: CustomEvent<{left: number; right: number}>) => {
            if (supervision && curves === temperatureCurves) {
              const style = (event.currentTarget as HTMLElement).style;
              style.setProperty("--state-plot-left", `${Math.max(0, event.detail.left)}px`);
              style.setProperty("--state-plot-right", `${Math.max(0, event.detail.right)}px`);
            }
          }}>
          ${supervision && curves === temperatureCurves ? this.renderStateTimeline(samples, fromRecorder, selected?.time) : nothing}
        </smartpi-time-chart>
      </section>`;
    const metrics = {chart, liveMetric, responseMetrics, v1};
    const bandSnapshot = this.deadbandOpen && selected ? archivedDiagnostic(d, selected) : d;
    const bandLive = bandSnapshot.live;
    const bandSettings = this.deadbandOpen ? [
      [tr("Bande morte active"), "control.in_deadband", ""],
      [tr("Cœur de la bande morte"), "analysis.control.in_core_deadband", ""],
      [tr("Bande proche active"), "control.in_near_band", ""],
      [tr("État de l’intégrale"), "temperature.integral_mode", ""],
      [tr("Vitesse intégrale en bande morte"), "analysis.control.deadband_integral_percent", " %"],
      [tr("Option P en bande morte"), "analysis.control.deadband_proportional", ""],
      [tr("Mode proportionnel publié"), "feedforward.deadband_p_mode", ""],
      [tr("Source des seuils de bande proche"), "analysis.control.near_band_source", ""],
    ].filter(([, path]) => hasDiagnosticValue(at(bandLive, path))) : [];
    const bandCurves: Curve[] = this.deadbandOpen || this.qualityOpen ? ([
      {label: tr("Écart brut à la consigne"), path: "band.deviation", color: "#bc7254", unit: "°C"},
      {label: tr("Écart filtré de la bande proche"), path: "band.filtered", color: "#2689ca", unit: "°C"},
      {label: tr("Entrée bande proche · sous la consigne"), path: "band.below", color: "#39a38a", unit: "°C", step: true, dash: [6, 4]},
      {label: tr("Entrée bande proche · au-dessus de la consigne"), path: "band.above", color: "#9d78bd", unit: "°C", step: true, dash: [6, 4]},
    ] satisfies Curve[]).filter(curve => samples.some(sample => valueAt(sample, curve.path) !== null)) : [];
    const bandState = this.deadbandOpen && samples.some(sample => valueAt(sample, "band.state") !== null);
    return html`<ha-card class="workspace">
      <div class="top">
        <div>
          <h2>${tr("Diagnostic de la régulation")}</h2>
          <span class="subtitle">${d.name}</span>
        </div>
        <label class="expert"
          ><input
            type="checkbox"
            .checked=${this.expert}
            @change=${(e: Event) =>
              (this.expert = (e.target as HTMLInputElement).checked)}
          />
          ${tr("Mode expert")}</label
        >
      </div>
      <nav aria-label="${tr("Vues de diagnostic")}">
        ${[
          ["evolution", tr("Supervision")],
          ["regulation", tr("Régulation en direct")],
          ["model", tr("Santé du modèle")],
          ["learning", tr("Apprentissage")],
        ].map(
          ([id, label]) =>
            html`<button
              class=${this.tab === id ? "active" : ""}
              aria-pressed=${this.tab === id}
              @click=${() => { this.livePublicationMissing = false; this.tab = id; }}
            >
              ${label}
            </button>`,
        )}
      </nav>
      ${liveView ? html`<p class="foot">${tr("La période et la source ci-dessous concernent le graphe historique. Le schéma reste l’instantané actuel.")}</p>` : nothing}
      <div class="toolbar">
        <div class="periods" role="group" aria-label="${tr("Plage temporelle")}">
          ${[1, 3, 6, 12, 24, 48].map(
            (h) =>
              html`<button
                aria-pressed=${h === this.hours}
                class=${h === this.hours ? "chosen" : ""}
                @click=${() => {
                  this.hours = h;
                  this.reset();
                }}
              >
                ${h} h
              </button>`,
          )}
        </div>
        <div class="tools">
          <button
            aria-label="${tr("Période précédente")}"
            @click=${() => this.shift(-1)}
          >
            ←</button
          ><button aria-label="${tr("Période suivante")}" @click=${() => this.shift(1)}>
            →</button
          ><button aria-label="${tr("Zoom avant")}" @click=${() => this.zoom(0.5)}>
            +</button
          ><button aria-label="${tr("Zoom arrière")}" @click=${() => this.zoom(2)}>
            −</button
          ><button @click=${() => this.reset()}>${tr("Réinitialiser")}</button
          ><button
            ?disabled=${this.loading}
            @click=${() => {
              this.reset();
              void this.load();
            }}
          >
            ${tr("Actualiser Recorder")}
          </button>
        </div>
      </div>
      <div class="source" id="history-source" tabindex="-1">
        <strong
          >${fromRecorder
            ? tr("Recorder · historique persistant")
            : tr("Historique de session · mémoire temporaire")}</strong
        ><span
          >${samples.length} ${tr("publications")} ·
          ${new Date(this.range[0] * 1000).toLocaleString(locale())} →
          ${new Date(this.range[1] * 1000).toLocaleString(locale())}</span
        ><label
          ><input
            type="checkbox"
            .checked=${this.preferSession}
            @change=${(e: Event) => {
              this.inspection = undefined;
              this.replay = false;
              this.livePublicationMissing = false;
              this.preferSession = (e.target as HTMLInputElement).checked;
            }}
          />
          ${tr("Session uniquement")}</label
        >
      </div>

      ${!fromRecorder
        ? html`<label class="follow"
            ><input
              type="checkbox"
              .checked=${this.followNow}
              @change=${(e: Event) => {
                this.followNow = (e.target as HTMLInputElement).checked;
                if (this.followNow) this.reset();
              }}
            />
            ${tr("Suivre les nouvelles publications de session")}</label
          >`
        : nothing}
      ${this.loading
        ? html`<p role="status" class="notice">
            ${tr("Lecture de l’historique… La collecte de session continue.")}
          </p>`
        : nothing}
      ${this.error
        ? html`<p role="status" class="notice">${tr(this.error)}</p>`
        : nothing}
      ${!samples.length
        ? html`<p class="notice">
            ${tr("Aucune publication dans cette fenêtre. Sélectionner une plage plus large ou attendre une mise à jour normale de Home Assistant.")}
          </p>`
        : nothing}
      <details class="pane quality-panel" @toggle=${(e: Event) => {this.qualityOpen = (e.currentTarget as HTMLDetailsElement).open;}}>
        <summary>${tr("Qualité des données de la fenêtre")}</summary>
      ${fromRecorder ? html`<p class="foot">${tr("Pointillés entre publications espacées de plus de 10 min et de 30 min au plus. Sur une courbe en escalier, seuls deux points de même valeur sont reliés.")}</p>` : nothing}
        <p>${fromRecorder?"Recorder":"Session"} · ${samples.length} ${tr("publications")} · ${windowData.complete} ${hasV1 ? tr("avec mesure, consigne et commande.") : tr("avec mesure, consigne filtrée et commande.")}
        ${windowData.gaps} ${tr("interruption(s) entre publications > 10 min.")}</p>
        <p>${tr("Unité historique :")} ${chartUnit}${tr(". Une unité absente des archives n’est pas remplacée par celle du thermostat actuel.")}</p>
        <p>${tr("Les publications sont irrégulières. Ces nombres ne constituent pas un pourcentage de couverture temporelle. Aucun trou n’est rempli et aucune confiance actuelle n’est appliquée au passé.")}</p>
        ${this.qualityOpen && samples.length ? this.renderSeriesQuality(samples, temperatureCurves, power, hasV1, bandCurves) : nothing}
      </details>
      ${supervision && this.livePublicationMissing
        ? html`<p class="notice" role="status">${tr("La publication du direct est introuvable dans la source et la fenêtre affichées. L’inspecteur affiche l’instantané actuel.")}</p>`
        : nothing}
      ${supervision ? supervisionView({
        ...windowView, chart, temperatureHeading, temperatureCurves, power, hasV1, mixed, chartUnit,
        inspector: this.inspectionPanel(d, selected, fromRecorder),
        tracking: this.trackingPanel(tracking, samples.length, chartUnit, hasV1, mixed),
        deadbandOpen:this.deadbandOpen, piMemoryOpen:this.piMemoryOpen,
        bandSettings, selected, bandLive, bandState, bandCurves, useSession,
        toggle: (panel,open) => {this[panel] = open;},
        inspect: time => this.inspect(time),
      }) : liveView ? regulationView({
        ...windowView, expert:this.expert, power, openLivePublication:()=>this.openLivePublication(), setRange,
      }) : learning ? learningView({
        ...windowView, ...metrics, marks, hiddenLearning:this.hiddenLearning,
        setHidden:kinds=>{this.hiddenLearning=kinds;}, quietPeriods:this.renderQuietPeriods(d),
        temperatureHeading, learningCurves, power, useSession,
      }) : modelView({
        ...windowView, ...metrics, hasV1, forecastQuality:()=>this.renderForecastQuality(d),
      })}
      ${liveView || learning ? nothing : html`<section class="timeline">
        <h3 id="journal-title" tabindex="-1">
          ${tr("Journal des publications")}
          <span>${events.length} ${tr("variations observées")}</span>
        </h3>
        <p class="foot">
          ${tr("Annotations issues d’une comparaison d’états, pas d’événements internes explicitement horodatés. Les motifs absents de Recorder ne sont pas reconstruits.")}
        </p>
        <ol>
          ${events
            .slice(-60)
            .reverse()
            .map(
              (e) =>
                html`<li>
                  <time>${new Date(e.time * 1000).toLocaleString(locale())}</time>
                  <div>
                    ${supervision
                      ? html`<button type="button" aria-pressed=${selected?.time === e.time}
                          @click=${() => void this.inspectEvent(e.time)}>${e.label}</button>`
                      : html`<strong>${e.label}</strong>`}${this.expert
                      ? html`<p>${e.provenance}</p>`
                      : nothing}
                  </div>
                </li>`,
            )}
        </ol>
        ${events.length === 0
          ? html`<p>${tr("Aucune transition observable sur cette fenêtre.")}</p>`
          : html`<p class="foot">
              ${tr("60 dernières variations affichées au maximum.")}
            </p>`}
      </section>`}
      ${this.expert
        ? html`<details class="provenance">
            <summary>${tr("Provenance et interactions")}</summary>
            <p>
              ${tr("attributes.history pour les huit séries ; attributes.live pour le schéma actuel. Glisser horizontalement pour zoomer, légende cliquable, curseurs synchronisés ; boutons de zoom/déplacement accessibles au clavier et au tactile. Dates affichées dans le fuseau du navigateur, avec détails dans les tables.")}
            </p>
            <p>
              ${tr("Requête officielle history/history_during_period, attributs complets. Aucun service ni changement d’état. La source choisie reste distincte : aucune fusion silencieuse entre Recorder et session.")}
            </p>
          </details>`
        : nothing}
    </ha-card>`;
  }
  static styles = diagnosticsStyles;
}
