import { html, nothing, type TemplateResult } from "lit";
import { tr, locale } from "../../i18n";
import type { WindowView, Chart } from "./types";
import { at, display } from "../../adapter";
import { valueAt, type Sample } from "../../utils/timeseries";
import type { Curve } from "../time-chart";
import "../error-distribution";

export function supervisionView({
  d,
  samples,
  fromRecorder,
  range,
  chart,
  temperatureHeading,
  temperatureCurves,
  power,
  hasV1,
  mixed,
  inspector,
  tracking,
  chartUnit,
  deadbandOpen,
  piMemoryOpen,
  bandSettings,
  selected,
  bandLive,
  bandState,
  bandCurves,
  toggle,
  useSession,
  inspect,
}: WindowView & {
  chart: Chart;
  temperatureHeading: string;
  temperatureCurves: Curve[];
  power: Curve[];
  hasV1: boolean;
  mixed: boolean;
  inspector: TemplateResult;
  tracking: TemplateResult;
  chartUnit: string;
  deadbandOpen: boolean;
  piMemoryOpen: boolean;
  bandSettings: string[][];
  selected?: Sample;
  bandLive: Record<string, unknown>;
  bandState: boolean;
  bandCurves: Curve[];
  toggle: (panel: "deadbandOpen" | "piMemoryOpen", open: boolean) => void;
  useSession: () => void;
  inspect: (time: number) => void;
}) {
  return html`<div class="supervision">
            ${inspector}
            <div class="trends">
            ${chart(temperatureHeading, temperatureCurves)}
            ${chart(tr("Commande du régulateur · pas des watts"), power, true)}
            ${
              hasV1 &&
              samples.some(
                (s) => valueAt(s, "power.p_percent") !== null || valueAt(s, "power.i_percent") !== null,
              )
                ? chart(tr("Contributions P et I"), [
                    {
                      label: tr("Terme proportionnel P"),
                      path: "power.p_percent",
                      color: "#2689ca",
                      unit: "%",
                      step: true,
                    },
                    {
                      label: tr("Terme intégral I"),
                      path: "power.i_percent",
                      color: "#9d78bd",
                      unit: "%",
                      step: true,
                    },
                  ])
                : nothing
            }
            ${
              mixed
                ? chart(tr("Écarts par référence"), [
                    { label: tr("Écart filtré"), path: "error.filtered", color: "#bc7254", unit: "°C" },
                    {
                      label: tr("Écart à la consigne"),
                      path: "error.published",
                      color: "#2689ca",
                      unit: "°C",
                    },
                  ])
                : chart(
                    hasV1
                      ? tr("Écart à la consigne publiée")
                      : tr("Écart consigne filtrée − température intérieure"),
                    [
                      {
                        label: hasV1 ? tr("Écart à la consigne") : tr("Écart filtré"),
                        path: "error",
                        color: "#bc7254",
                        unit: "°C",
                      },
                    ],
                  )
            }
            <p class="foot">
              ${tr("Écart calculé uniquement avec deux valeurs du même état. Ce n’est pas l’erreur de l’intégrateur ni une mesure de confort. Aucune zone de bande morte n’est extrapolée. Les points sont des publications irrégulières ; une ligne ne constitue pas une mesure intermédiaire.")}
            </p>
            ${mixed ? html`<p class="foot">${tr("Avant SmartPI 1.0, l’écart utilise la consigne filtrée. À partir de 1.0, il utilise la consigne publiée. Le résumé requiert des publications d’une même génération.")}</p>` : nothing}
            ${tracking}
            <section class="pane distribution">
              <smartpi-error-distribution .samples=${samples} .range=${range}
                .source=${fromRecorder ? "Recorder" : "Session"} .language=${locale()}
                .unit=${chartUnit}></smartpi-error-distribution>
            </section>
            <details class="pane deadband" ?open=${deadbandOpen}
              @toggle=${(event: Event) => {
                toggle("deadbandOpen", (event.currentTarget as HTMLDetailsElement).open);
              }}>
              <summary>${tr("Bande morte")}</summary>
              ${
                deadbandOpen
                  ? html`
                ${
                  bandSettings.length
                    ? html`<p class="foot">${selected ? tr("Publication sélectionnée") : tr("Instantané SmartPI")}</p>
                  <dl class="metrics">${bandSettings.map(
                    ([label, path, unit]) => html`<div>
                    <dt>${label}</dt><dd>${display(at(bandLive, path), unit)}</dd>
                  </div>`,
                  )}</dl>`
                    : nothing
                }
                ${
                  bandState
                    ? chart(tr("État publié de la bande morte"), [
                        {
                          label: tr("Bande morte"),
                          path: "band.state",
                          color: "#39a38a",
                          unit: "",
                          step: true,
                          states: { 0: tr("Hors bande"), 1: tr("Dans la bande") },
                        },
                      ])
                    : html`<p class="foot">${tr("Cette fenêtre ne contient aucun état archivé de la bande morte.")}</p>`
                }
                ${
                  bandCurves.length
                    ? chart(
                        bandCurves.some((curve) => curve.path === "band.below" || curve.path === "band.above")
                          ? tr("Écarts et seuils de bande proche")
                          : tr("Écarts autour de la consigne"),
                        bandCurves,
                      )
                    : nothing
                }
                <p class="foot">${tr("SmartPI publie l’état de la bande morte. Ses seuils d’entrée et de sortie ne sont pas publiés. Les pointillés indiquent les seuils d’entrée de la bande proche en chauffe, lorsque le mode et les seuils figurent dans la même observation.")}</p>
                ${
                  fromRecorder && !bandState
                    ? html`<button type="button" @click=${() => {
                        useSession();
                      }}>
                  ${tr("Observer la bande morte en session")}</button>`
                    : nothing
                }
              `
                  : nothing
              }
            </details>
            <details class="pane pi-memory" ?open=${piMemoryOpen}
              @toggle=${(event: Event) => {
                toggle("piMemoryOpen", (event.currentTarget as HTMLDetailsElement).open);
              }}><summary>${tr("Gains et mémoire du PI")}</summary>
              <p class="foot">${tr("Valeurs internes natives publiées par SmartPI, sur trois échelles séparées et sans conversion d’unité. L’état de l’intégrale décrit sa mémoire interne, pas sa contribution à la commande ni un pourcentage de chauffe. Seuls les champs archivés dans la source et la fenêtre sélectionnées sont tracés ; une valeur absente reste un trou.")}</p>
              ${
                piMemoryOpen
                  ? html`${chart(tr("Gain proportionnel Kp"), [{ label: tr("Kp publié"), path: "control.kp", color: "#2689ca", unit: "", step: true }], false, true)}
              ${chart(tr("Gain intégral Ki"), [{ label: tr("Ki publié"), path: "control.ki", color: "#9d78bd", unit: "", step: true }], false, true)}
              ${chart(tr("État de l’intégrale"), [{ label: tr("Mémoire intégrale publiée"), path: "temperature.integral_error", color: "#bc7254", unit: "" }], false, true)}`
                  : nothing
              }
            </details>
            <section class="chart"><smartpi-diagnostic-projection .samples=${samples} kind="scatter" .language=${locale()}
              .source=${fromRecorder ? "Recorder" : "Session"} .contextId=${`${d.entityId}/${fromRecorder}/${range.join("/")}`}
              .inspectable=${true} @inspect-publication=${(e: CustomEvent<number>) => inspect(e.detail)}></smartpi-diagnostic-projection></section>
            <section class="chart outdoor">
              <smartpi-diagnostic-projection .samples=${samples} kind="outdoor" .language=${locale()}
                .source=${fromRecorder ? "Recorder" : "Session"} .contextId=${`${d.entityId}/${fromRecorder}/${range.join("/")}`}
                .inspectable=${true} @inspect-publication=${(e: CustomEvent<number>) => inspect(e.detail)}>
              </smartpi-diagnostic-projection>
            </section>
            </div></div>`;
}
