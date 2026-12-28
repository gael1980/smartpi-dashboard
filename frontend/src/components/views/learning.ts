import { html, nothing, type TemplateResult } from "lit";
import { tr, locale, N_ } from "../../i18n";
import type { WindowView, ModelMetrics } from "./types";
import { at } from "../../adapter";
import type { LearningMark } from "../../utils/timeseries";
import type { Curve } from "../time-chart";

const learningKinds = ["A", "B", N_("Chauffe"), N_("Refroidissement")] as const;

export function learningView({
  samples,
  fromRecorder,
  marks,
  hiddenLearning,
  setHidden,
  quietPeriods,
  temperatureHeading,
  learningCurves,
  power,
  chart,
  responseMetrics,
  liveMetric,
  v1,
  useSession,
}: WindowView &
  ModelMetrics & {
    marks: LearningMark[];
    hiddenLearning: LearningMark["kind"][];
    setHidden: (kinds: LearningMark["kind"][]) => void;
    quietPeriods: TemplateResult | typeof nothing;
    temperatureHeading: string;
    learningCurves: Curve[];
    power: Curve[];
    useSession: () => void;
  }) {
  return html`<section class="pane">
                <div class="periods" role="group" aria-label="${tr("Repères d’apprentissage")}">
                  ${learningKinds.map(
                    (kind, i) => html`
                    <button type="button" aria-pressed=${!hiddenLearning.includes(kind)}
                      @click=${() => {
                        setHidden(
                          hiddenLearning.includes(kind)
                            ? hiddenLearning.filter((item) => item !== kind)
                            : [...hiddenLearning, kind],
                        );
                      }}>${["●", "◆", "↑", "↓"][i]} ${tr(kind)}</button>`,
                  )}
                </div>
                <p class="foot">${tr("Les repères sont datés à la publication ou à l’observation. Les lettres A et B indiquent une hausse du compteur de mises à jour acceptées ou de mesures collectées entre deux publications. Le détail distingue les deux. Deux lettres à la même date peuvent regrouper des apprentissages survenus à des instants différents.")}
                  ${
                    samples.some((sample) => at(sample.live, "learning") !== undefined)
                      ? tr("Consultez le détail pour connaître l’intervalle observé.")
                      : tr(
                          "Cette source ne contient pas les compteurs historiques. Les repères A/B sont indisponibles ici. La session conserve les diagnostics reçus pendant l’ouverture du panneau.",
                        )
                  }
                  ${tr("Zoomez pour séparer les repères rapprochés.")}</p>
                <p class="foot">${tr("Fond orange · température en hausse. Fond bleu · température en baisse. Fond neutre · valeur stable ou absente. Ces intervalles comparent les mesures successives.")}</p>
                ${
                  fromRecorder && !samples.some((sample) => at(sample.live, "learning") !== undefined)
                    ? html`<p class="notice">${tr("Le Recorder sélectionné contient les courbes, mais pas les compteurs d’apprentissage. Les événements passés ne peuvent pas être datés.")}
                    <button type="button" @click=${() => {
                      useSession();
                    }}>
                      ${tr("Observer les prochains apprentissages en session")}</button></p>`
                    : nothing
                }
                ${chart(temperatureHeading, learningCurves)}
                ${quietPeriods}
                ${chart(tr("Activité du régulateur · commande appliquée"), [power[0]], true)}
                <p class="foot">${tr("En mode chauffage, une commande positive correspond à une chauffe commandée, zéro à un arrêt de commande. La température peut encore monter après l’arrêt. La commande est exprimée en pourcentage.")}</p>
                ${
                  samples.some(
                    (sample) =>
                      at(sample.live, "learning.emea_samples_a") !== undefined ||
                      at(sample.live, "learning.emea_samples_b") !== undefined,
                  )
                    ? chart(tr("Collecte du modèle · nombre de mesures conservées"), [
                        {
                          label: tr("Mesures A"),
                          path: "live.learning.emea_samples_a",
                          color: "#17638d",
                          unit: "mesures",
                          step: true,
                        },
                        {
                          label: tr("Mesures B"),
                          path: "live.learning.emea_samples_b",
                          color: "#6f448a",
                          unit: "mesures",
                          step: true,
                        },
                      ])
                    : nothing
                }
                ${
                  v1
                    ? html`<div class="metrics">${responseMetrics}</div>`
                    : html`
                <div class="metrics">
                  ${liveMetric(tr("Temps mort en chauffe"), "model.deadtime_heat_s", " s", "model.deadtime_heat_reliable")}
                  ${liveMetric(tr("Temps mort en refroidissement"), "model.deadtime_cool_s", " s", "model.deadtime_cool_reliable")}
                </div>
                <p class="foot">${tr("↑ Chauffe et ↓ Refroidissement repèrent des publications. Les durées sont des médianes. Les bornes des épisodes ne sont pas publiées.")}
                  ${
                    samples.some(
                      (sample) =>
                        at(sample.live, "analysis.deadtime") ||
                        at(sample.live, "model.deadtime_heat_reliable") !== undefined ||
                        at(sample.live, "model.deadtime_cool_reliable") !== undefined,
                    )
                      ? tr("La couverture dépend des données présentes dans chaque publication.")
                      : tr("Cette fenêtre ne contient pas de diagnostics historiques de temps mort.")
                  }</p>`
                }
                <details>
                  <summary>${tr("Détail des repères (")}${marks.length})</summary>
                  ${
                    marks.length
                      ? html`<ol>
                    ${marks
                      .slice(-60)
                      .reverse()
                      .map(
                        (mark) => html`<li>
                      <time datetime=${new Date(mark.time * 1000).toISOString()}>${new Date(mark.time * 1000).toLocaleString(locale())}</time>
                      ${mark.observedAt ? tr(" (observation)") : ""} · ${mark.label}
                    </li>`,
                      )}
                  </ol>
                  ${marks.length > 60 ? html`<p class="foot">${tr("60 derniers repères. Zoomez pour consulter une plage plus courte.")}</p>` : nothing}`
                      : html`<p>${tr("Aucun repère observable avec les filtres et les données de cette fenêtre.")}</p>`
                  }
                </details>
              </section>`;
}
