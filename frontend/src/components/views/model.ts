import { html, nothing, type TemplateResult } from "lit";
import { tr, locale } from "../../i18n";
import type { WindowView, ModelMetrics } from "./types";
import { at, display, record } from "../../adapter";
import { valueAt } from "../../utils/timeseries";

export function modelView({
  d,
  samples,
  fromRecorder,
  range,
  hasV1,
  forecastQuality,
  chart,
  responseMetrics,
  liveMetric,
  v1,
}: WindowView &
  ModelMetrics & {
    hasV1: boolean;
    forecastQuality: () => TemplateResult;
  }) {
  return html`<div class="model-heading"><h3>${v1 ? tr("Modèle A/B (1R1C)") : tr("Modèle appris")}</h3>
                <span
                  >${tr("Confiance actuelle :")}
                  ${display(at(d.live, "model.confidence"))}</span
                >
              </div>
              ${chart(tr("A · gain de chauffe estimé"), [
                {
                  label: tr("A appris"),
                  path: "model.a",
                  color: "#2689ca",
                  unit: "°C/min/u",
                  step: true,
                },
              ])}
              ${chart(tr("B · pertes thermiques estimées"), [
                {
                  label: tr("B appris"),
                  path: "model.b",
                  color: "#39a38a",
                  unit: "min⁻¹",
                  step: true,
                },
              ])}
              ${
                hasV1
                  ? chart(tr("Délais du modèle de réponse"), [
                      {
                        label: tr("Temps mort du modèle de réponse"),
                        path: "model.dead_time_s",
                        color: "#2689ca",
                        unit: "s",
                        step: true,
                      },
                      {
                        label: tr("Constante de temps de l’émetteur"),
                        path: "model.response_time_constant_s",
                        color: "#39a38a",
                        unit: "s",
                        step: true,
                      },
                    ])
                  : nothing
              }
              ${
                samples.some((s) => valueAt(s, "water.water_temperature") !== null)
                  ? chart(tr("Température de l’eau"), [
                      {
                        label: tr("Température de l’eau"),
                        path: "water.water_temperature",
                        color: "#2689ca",
                        unit: "°C",
                      },
                    ])
                  : nothing
              }
              <p class="foot">
                ${tr("La confiance actuelle ne valide pas rétroactivement ces séries. Le contrat history ne contient pas de confiance historique ni de mesures de référence A/B.")}
              </p>
              <section class="pane"><smartpi-diagnostic-projection .samples=${samples} kind="model" .language=${locale()}
                .source=${fromRecorder ? "Recorder" : "Session"} .contextId=${`${d.entityId}/${fromRecorder}/${range.join("/")}`}>
              </smartpi-diagnostic-projection></section>
              ${
                v1
                  ? html`
              <section class="pane">
                <h3>${tr("Modèle de réponse")}</h3>
                <div class="metrics">
                  ${responseMetrics}
                  ${liveMetric(tr("Constante thermique τ"), "model.tau_min", " min", "model.tau_reliable")}
                  ${liveMetric(tr("Source du modèle de réponse"), "model.response_source")}
                  ${liveMetric(tr("Confiance du modèle de réponse"), "model.response_confidence")}
                </div>
                ${
                  d.available && !responseMetrics.some((metric) => metric !== nothing)
                    ? html`<p>${tr("SmartPI n’a pas encore publié les délais du modèle de réponse.")}</p>`
                    : nothing
                }
              </section>
              ${
                record(at(d.live, "room_model"))
                  ? html`<section class="pane">
                <h3>${tr("Modèle de pièce expérimental")}</h3>
                <p>${tr("SmartPI publie ce modèle pour l’observation uniquement.")}</p>
                <div class="metrics">
                  ${liveMetric(tr("État"), "room_model.status")}
                  ${liveMetric(tr("Suivi du modèle de pièce"), "room_model.tracking")}
                </div>
              </section>${forecastQuality()}`
                  : nothing
              }`
                  : html`<section class="pane">
                <h3>${tr("Temps morts · instantané")}</h3>
                <div class="metrics">
                  ${liveMetric(tr("Temps mort en chauffe"), "model.deadtime_heat_s", " s", "model.deadtime_heat_reliable")}
                  ${liveMetric(tr("Temps mort en refroidissement"), "model.deadtime_cool_s", " s", "model.deadtime_cool_reliable")}
                  ${liveMetric(tr("Constante τ"), "model.tau_min", " min", "model.tau_reliable")}
                  ${liveMetric(tr("Détection :"), "analysis.deadtime.state")}
                </div>
                ${
                  ["heat", "cool"].every((mode) => at(d.live, `model.deadtime_${mode}_reliable`) === false)
                    ? html`<p>${tr("En attente d’une mesure fiable")}</p>`
                    : nothing
                }
              </section>
              ${
                record(at(d.live, "analysis.twin"))
                  ? html`<section class="pane">
                <h3>${tr("Thermal Twin · instantané")}</h3>
                <div class="metrics">
                  ${liveMetric(tr("Modèle fiable :"), "analysis.twin.twin_model_reliable")}
                  ${liveMetric(tr("Initialisation du Twin :"), "analysis.twin.twin_warming_up")}
                  ${liveMetric(tr("Température estimée"), "analysis.twin.twin_T_hat", " °C", undefined, 4)}
                  ${liveMetric(tr("Température prédite"), "analysis.twin.twin_T_pred", " °C", undefined, 4)}
                  ${liveMetric(tr("Innovation"), "analysis.twin.twin_innovation", " °C", undefined, 4)}
                  ${liveMetric(tr("RMSE innovation · EMA"), "analysis.twin.twin_rmse_30", " °C", undefined, 4)}
                  ${liveMetric(tr("Perturbation estimée"), "analysis.twin.twin_perturbation_dTdt", " °C/min", undefined, 4)}
                  ${liveMetric(tr("Équilibre :"), "analysis.twin.twin_T_steady", " °C", "analysis.twin.twin_T_steady_reliable")}
                  ${liveMetric(tr("Consigne atteignable (prédiction) :"), "analysis.twin.twin_setpoint_reachable", "", "analysis.twin.twin_T_steady_reliable")}
                </div>
                <p class="foot">
                  ${tr("Aucune courbe Twin : ces valeurs ne font pas partie des huit séries Recorder standard. Fiabilité déclarée ≠ exactitude physique démontrée.")}
                </p>
              </section>`
                  : nothing
              }`
              }
            `;
}
