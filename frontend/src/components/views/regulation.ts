import { html } from "lit";
import { tr, locale } from "../../i18n";
import type { WindowView } from "./types";
import type { Curve } from "../time-chart";
import "../command-chain";

export function regulationView({
  d,
  samples,
  fromRecorder,
  range,
  expert,
  power,
  openLivePublication,
  setRange,
}: WindowView & {
  expert: boolean;
  power: Curve[];
  openLivePublication: () => void;
  setRange: (range: [number, number]) => void;
}) {
  return html`<section class="pane">
                <smartpi-control-diagram
                  .diagnostic=${d}
                  .expert=${expert}
                ></smartpi-control-diagram>
                <button class="open-supervision" type="button"
                  @click=${() => void openLivePublication()}>${tr("Voir dans Supervision")}</button>
              </section>
              <details class="pane chain-details">
                <summary>${tr("Chaîne de commande détaillée")}</summary>
                <smartpi-command-chain .diagnostic=${d}></smartpi-command-chain>
              </details>
              <section class="pane command-comparison">
                <p class="foot">${fromRecorder ? "Recorder" : "Session"} · ${new Date(range[0] * 1000).toLocaleString(locale())} → ${new Date(range[1] * 1000).toLocaleString(locale())}</p>
                <smartpi-time-chart .heading=${tr("Demande et sortie · écart de commande")}
                  .samples=${samples} .range=${range} .percent=${true} .commandComparison=${true} .syncKey=${d.entityId}
                  .recorder=${fromRecorder}
                  .curves=${[power[1], power[0]]}
                  @time-range=${(e: CustomEvent<[number, number]>) => {
                    setRange(e.detail);
                  }}></smartpi-time-chart>
                <p class="foot">${tr("La zone montre l’écart entre demande publiée et sortie appliquée. Elle s’interrompt dès qu’une valeur manque ou que deux publications sont espacées de plus de 10 min.")}</p>
              </section>`;
}
