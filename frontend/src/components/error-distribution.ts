import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { dateTimeFormat, numberFormat, tr } from "../i18n";
import { observedDistribution, type Sample } from "../utils/timeseries";

@customElement("smartpi-error-distribution")
export class ErrorDistribution extends LitElement {
  @property({ attribute: false }) samples: Sample[] = [];
  @property({ attribute: false }) range: [number, number] = [0, 1];
  @property() source = "";
  @property() unit = "";
  @property() language = "";
  @state() private selected = -1;
  private data = observedDistribution([], [0, 1]);

  protected willUpdate(changed: Map<string, unknown>) {
    if (changed.has("samples") || changed.has("range") || changed.has("source")) {
      this.data = observedDistribution(this.samples, this.range);
      this.selected = -1;
    }
  }

  render() {
    const data = this.data;
    const slot = data.slots[this.selected];
    const current = slot ?? data;
    const peak = Math.max(1, ...current.counts);
    const fmt = numberFormat({ maximumFractionDigits: 1 });
    const low = fmt.format(0.1),
      high = fmt.format(0.2);
    const labels = [
      ["<−" + high],
      ["−" + high, "−" + low],
      ["−" + low, "0"],
      ["0"],
      ["0", "+" + low],
      ["+" + low, "+" + high],
      [">+" + high],
    ];
    const intervals = [
      "x < −" + high,
      "−" + high + " ≤ x < −" + low,
      "−" + low + " ≤ x < 0",
      "x = 0",
      "0 < x ≤ " + low,
      low + " < x ≤ " + high,
      high + " < x",
    ];
    const full = dateTimeFormat({ dateStyle: "short", timeStyle: "medium" });
    const clock = dateTimeFormat({
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      ...(this.range[1] - this.range[0] < 480 ? { second: "2-digit" } : {}),
    });
    const dates = ({ start, end }: { start: number; end: number }) =>
      full.format(start * 1000) + " – " + full.format(end * 1000);
    return html`<section aria-labelledby="distribution">
      <header>
        <h3 id="distribution">${tr("Répartition des écarts")}</h3>
        <button type="button" aria-pressed=${!slot} @click=${() => (this.selected = -1)}>${tr("Toute la fenêtre")}</button>
      </header>
      <p>${this.source} · ${!data.compatible ? tr("Écarts par référence") : data.filtered ? tr("Consigne filtrée − température intérieure") : tr("Consigne − température intérieure")} (${this.unit})</p>
      <p role="status">${slot ? dates(slot) + " · " : ""}${current.total ? tr("{0} couples valides sur {1} publications", current.valid, current.total) : tr("Aucune publication dans cette tranche.")}</p>
      ${
        !data.compatible
          ? html`<p>${tr("Références ou contextes différents. Zoomez sur une période homogène.")}</p>`
          : current.valid
            ? html`
        <div class="bars" aria-hidden="true">${current.counts.map(
          (count, i) => html`
          <div title=${intervals[i]}><b>${count}</b><i style=${"height:" + (100 * count) / peak + "%"}></i></div>`,
        )}
        </div>
        <div class="labels" aria-hidden="true">${labels.map(([from, to]) => html`<span>${from}${to ? html`<br>… ${to}` : nothing}</span>`)}</div>
        <div class="legend"><span>${tr("Au-dessus de la consigne")}</span><span>${tr("Sous la consigne")}</span></div>
        <details><summary>${tr("Intervalles et effectifs")}</summary>
          <table><thead><tr><th scope="col">${tr("Écart")} x (${this.unit})</th><th scope="col">${tr("Couples valides")}</th></tr></thead>
          <tbody>${intervals.map((label, i) => html`<tr><th scope="row">${label}</th><td>${current.counts[i]}</td></tr>`)}</tbody></table>
        </details>`
            : nothing
      }
      <h4>${tr("Disponibilité par tranche")}</h4>
      <p>${tr("Couples valides / publications reçues. Choisissez une tranche pour filtrer la répartition.")}</p>
      <div class="slots">${data.slots.map(
        (s, i) => html`<button type="button" title=${dates(s)}
        aria-label=${dates(s) + " · " + tr("{0} couples valides sur {1} publications", s.valid, s.total)}
        aria-pressed=${this.selected === i} @click=${() => (this.selected = i)}>
        ${this.range[1] - this.range[0] > 86400 ? html`<span>${dateTimeFormat({ day: "2-digit", month: "2-digit" }).format(s.start * 1000)}</span><br>` : nothing}
        ${clock.format(s.start * 1000)}<strong>${s.total ? s.valid + "/" + s.total : "—"}</strong>
      </button>`,
      )}</div>
      <p>${tr("Chaque couple compte une fois. Le tiret indique une tranche sans publication. Ces effectifs ne mesurent pas une durée de confort.")}</p>
    </section>`;
  }

  static styles = css`
    :host {display:block;container-type:inline-size;font-variant-numeric:tabular-nums;color:var(--primary-text-color)}
    header,.legend {display:flex;align-items:center;justify-content:space-between;gap:var(--ha-space-2,8px);flex-wrap:wrap}
    h3,h4 {margin:0;font-size:var(--ha-font-size-l,16px);font-weight:var(--ha-font-weight-bold,700)}
    h4 {margin-block-start:var(--ha-space-4,16px)}
    p,summary,.legend {color:var(--secondary-text-color);font-size:var(--ha-font-size-s,12px);line-height:1.55}
    p {margin-block:var(--ha-space-2,8px)}
    p[role=status] {color:var(--primary-text-color);font-size:var(--ha-font-size-m,14px)}
    .bars,.labels {display:grid;grid-template-columns:repeat(7,minmax(0,1fr));text-align:center;direction:ltr}
    .bars {height:140px;margin-top:36px;border-bottom:1px solid var(--divider-color);
      background:none}
    .bars div {display:flex;flex-direction:column;justify-content:flex-end;align-items:center;min-height:0}
    b {margin-bottom:4px;font-size:clamp(10px,3.4cqi,14px);font-weight:var(--ha-font-weight-medium,500)}
    i {flex-shrink:0;width:76%;border-radius:var(--ha-border-radius-sm,4px) var(--ha-border-radius-sm,4px) 0 0;background:color-mix(in srgb,var(--state-climate-heat-color,var(--orange-color,#ff9800)) 76%,var(--primary-text-color))}
    .bars > div:nth-child(4) i {background:var(--secondary-text-color)}
    .bars > div:nth-child(n+5) i {background:var(--primary-color)}
    .labels {margin-block:8px;font-size:clamp(10px,3.6cqi,13px);line-height:1.35}
    .slots span {display:inline-block;margin-bottom:4px}
    .slots {display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:var(--ha-space-1,4px)}
    button {padding:8px 3px;border-radius:var(--ha-border-radius-md,8px);border:1px solid var(--divider-color);
      background:transparent;font:inherit;font-size:var(--ha-font-size-s,12px);color:inherit;min-height:44px;cursor:pointer;overflow-wrap:anywhere}
    header button {padding-inline:var(--ha-space-3,12px)}
    button[aria-pressed=true] {background:var(--primary-color);color:var(--text-primary-color)}
    strong {display:block;font-size:var(--ha-font-size-s,12px);margin-top:4px}
    summary {padding-block:12px;cursor:pointer;border-bottom:1px solid var(--divider-color)}
    :focus-visible {scroll-margin-block-start:calc(var(--header-height,56px) + 8px);outline:3px solid var(--primary-color);outline-offset:2px}
    table {width:100%;font-size:var(--ha-font-size-s,12px);border-collapse:collapse}
    th,td {padding:6px;text-align:start;border-bottom:1px solid var(--divider-color)}
    @container(max-width:680px){.slots{grid-template-columns:repeat(4,minmax(0,1fr))}}
    @container(max-width:360px){.legend{font-size:11px}.bars{height:110px}.slots button{font-size:11px}}
  `;
}
