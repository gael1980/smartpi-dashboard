import {LitElement, html, svg, css, nothing} from "lit";
import {customElement, property} from "lit/decorators.js";
import {ComparisonTrace} from "../utils/evidence";
import type {Sample} from "../utils/timeseries";
import {display, isSmartPIV1} from "../adapter";
import {dateTimeFormat, locale, numberFormat, tr} from "../i18n";

export interface ComparisonRoom {
  id: string;
  name: string;
  unit: string | null;
  samples: Sample[];
  reading?: {
    indoor: number | null;
    setpoint: number | null;
    applied: number | null;
    phase: string | null;
    reason: string | null;
    published: number | null;
  };
}

@customElement("smartpi-room-comparison")
export class RoomComparison extends LitElement {
  @property({attribute: false}) rooms: ComparisonRoom[] = [];
  @property({type: Number}) end = Date.now() / 1000;
  @property({type: String}) selected = "";

  private age(published: number | null | undefined) {
    if (published == null || published > this.end + 60) return "—";
    const seconds = Math.max(0, Math.floor(this.end - published));
    return seconds < 60 ? display(seconds, " s", 0) : display(Math.floor(seconds / 60), " min", 0);
  }

  private chart(room: ComparisonRoom, trace: ComparisonTrace | null, start: number, max: number) {
    if (!trace?.valid) return html`<small>${tr("En attente de publications datées avec unité enregistrée.")}</small>`;
    const x = (time: number) => 300 * (time - start) / 3600;
    const points = trace.segments.map(segment => segment.slice(-600));
    return html`
      <svg preserveAspectRatio="none" viewBox="0 0 300 90" role="img"
        aria-label=${tr("{0} : écart en haut, commande en bas, {1} publications", room.name, trace.valid)}>
        <path d="M0 24H300 M0 82H300" stroke="var(--divider-color)"/>
        ${points.map(segment => svg`
          <polyline vector-effect="non-scaling-stroke" points=${segment.map(p => `${x(p.time)},${24 - 18 * p.error / max}`).join(" ")} fill="none" stroke="#3288c5" stroke-width="2"/>
          <polyline vector-effect="non-scaling-stroke" points=${segment.map(p => `${x(p.time)},${82 - .31 * p.applied}`).join(" ")} fill="none" stroke="#c07339" stroke-width="2"/>
          ${segment.length === 1 ? svg`
            <circle cx=${x(segment[0].time)} cy=${24 - 18 * segment[0].error / max} r="2" fill="#3288c5"/>
            <circle cx=${x(segment[0].time)} cy=${82 - .31 * segment[0].applied} r="2" fill="#c07339"/>` : nothing}
        `)}
      </svg>
      <details>
        <summary>${tr("Valeurs accessibles")}</summary>
        <table class="trace-table">
          <thead><tr><th>${tr("Date")}</th><th>${tr("Écart")}</th><th>${tr("Commande %")}</th></tr></thead>
          <tbody>${trace.segments.flat().slice(-60).map(p => html`<tr>
            <td>${dateTimeFormat({timeStyle: "medium"}).format(p.time * 1000)}</td>
            <td>${display(p.error, room.unit ? " " + room.unit : "")}</td><td>${display(p.applied, " %")}</td>
          </tr>`)}</tbody>
        </table>
      </details>`;
  }

  render() {
    const start = this.end - 3600;
    const signed = numberFormat({maximumFractionDigits: 2, signDisplay: "exceptZero"});
    const hasLegacy = this.rooms.some(room => room.samples.some(sample => !isSmartPIV1(sample)));
    return html`<details class="all-rooms"><summary>${tr("Toutes les pièces")}</summary>
      <p>${tr("Dernière heure de session · bleu : écart · orange : commande appliquée.")} ${hasLegacy ? tr("Avant SmartPI 1.0, l’écart utilise la consigne filtrée.") : nothing}</p>
      ${["°C", "°F", null].map(unit => {
        const group = this.rooms.filter(room => unit === "°C" || unit === "°F" ? room.unit === unit : !["°C", "°F"].includes(room.unit ?? ""))
          .map(room => ({room, trace: unit ? new ComparisonTrace(room.samples, unit, start, this.end) : null}));
        if (!group.length) return nothing;
        let max = 1;
        for (const {trace} of group) for (const segment of trace?.segments ?? []) {
          for (const point of segment) max = Math.max(max, Math.abs(point.error));
        }
        const heading = unit ? `${unit} · ${tr("Échelle de l’écart : ±{0}", display(max))}` : tr("Unité non vérifiable");
        return html`<h3>${heading}</h3>
          <div class="rooms table" tabindex="0" role="region" aria-label=${heading}>
            <table class="summary-table">
              <thead><tr>
                <th scope="col">${tr("Pièce")}</th><th scope="col">${tr("Température / consigne SmartPI")}</th>
                <th scope="col">${tr("Écart")}</th><th scope="col">${tr("Commande appliquée")}</th>
                <th scope="col">${tr("Phase et motif")}</th><th scope="col">${tr("Âge de la publication")}</th>
                <th scope="col">${tr("Dernière heure")}</th>
              </tr></thead>
              <tbody>${group.map(({room, trace}) => {
                const r = room.reading;
                const suffix = unit ? " " + unit : "";
                const format = (value: number | null | undefined) => value == null ? "—" : display(value, suffix);
                const error = r?.indoor != null && r.setpoint !== null ? r.setpoint - r.indoor : null;
                return html`<tr>
                  <th scope="row"><button type="button" aria-current=${this.selected === room.id ? "true" : "false"}
                    @click=${() => this.dispatchEvent(new CustomEvent("select-room", {detail: room.id}))}>${room.name}</button></th>
                  <td>${format(r?.indoor)} / ${format(r?.setpoint)}</td>
                  <td>${error === null ? "—" : signed.format(error) + suffix}</td>
                  <td>${r?.applied != null ? display(r.applied, " %") : "—"}</td>
                  <td>${r?.phase ?? "—"}${r?.reason ? html`<small class="reason">${r.reason}</small>` : nothing}</td>
                  <td class=${r?.published != null && this.end - r.published > 600 ? "older" : ""}>${this.age(r?.published)}</td>
                  <td>${this.chart(room, trace, start, max)}</td>
                </tr>`;
              })}</tbody>
            </table>
          </div>`;
      })}
      <p>${tr("Session seulement, sans fusion Recorder. Pas de raccord entre données absentes, changement de contexte ou interruption > 10 min. Les segments relient des publications ; ce ne sont pas des mesures intermédiaires.")}</p>
    </details>`;
  }

  static styles = css`
    :host { display: block; min-width: 0; margin: 18px 0; color: var(--primary-text-color); }
    @media(max-width:520px){
      :host{margin:var(--ha-space-2,8px) 0}
      details.all-rooms{padding:0}
      details.all-rooms > summary{box-sizing:border-box;font-size:var(--ha-font-size-m,14px)}
    }
    .all-rooms { border-top: 1px solid var(--divider-color); padding: 10px 0; }
    summary, button { cursor: pointer; }
    .all-rooms > summary { min-height: 44px; padding: 12px 0; font-weight: 600; }
    summary:focus-visible, button:focus-visible, .rooms:focus-visible { outline: 3px solid var(--primary-color); outline-offset: -2px; }
    p, small { font-size: 12px; line-height: 1.5; color: var(--secondary-text-color); }
    h3 { font-size: 13px; }
    .table { max-width: 100%; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .summary-table { min-width: 780px; }
    th, td { text-align: start; padding: 7px; border-bottom: 1px solid var(--divider-color); vertical-align: middle; }
    button { font: inherit; color: var(--primary-text-color); border: 1px solid var(--divider-color); border-radius: 6px; min-height: 44px; padding: 5px 9px; background: transparent; text-align: start; }
    button[aria-current="true"] { border-color: var(--primary-color); }
    .reason { display: block; overflow-wrap: anywhere; max-width: 18em; }
    .older { font-weight: 700; }
    svg { width: 100%; min-width: 125px; height: 58px; display: block; }
    .trace-table { width: 100%; white-space: nowrap; }
  `;
}
