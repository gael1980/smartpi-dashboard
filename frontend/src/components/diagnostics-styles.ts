import {css} from "lit";

export const diagnosticsStyles = css`
    .forecast-wrap { max-width: 100%; overflow-x: auto; }
    .forecast-wrap table { border-collapse: collapse; width: 100%; min-width: 470px; font-size: .88em; }
    .forecast-wrap th, .forecast-wrap td { padding: 6px 8px; text-align: start; border-bottom: 1px solid var(--divider-color); }
    .forecast-wrap svg { display: block; width: 124px; height: 22px; }
    .quality-series table { min-width: 380px; }
    .quality-series caption { text-align: start; font-weight: var(--ha-font-weight-medium, 500); padding-block: var(--ha-space-2, 8px); }
    .quality-series button { min-height: 32px; white-space: nowrap; }
    .state-timeline { display: grid; gap: 8px; margin-block: 10px 14px; }
    .state-timeline h3, .state-timeline p { margin: 0; }
    .state-lane { display: grid; gap: 5px; min-width: 0; }
    .state-lane svg {
      width: calc(100% - var(--state-plot-left, 0px) - var(--state-plot-right, 0px));
      margin-left: var(--state-plot-left, 0px); height: 18px;
      background: var(--divider-color); border-radius: 3px;
    }
    .state-lane svg path { cursor: pointer; }
    .state-legend { display: flex; gap: 5px 13px; flex-wrap: wrap; font-size: .83em; overflow-wrap: anywhere; }
    .state-legend i { display: inline-block; width: .65em; height: .65em; margin-inline-end: .4em; border-radius: 2px; }
    .state-publications { display: grid; gap: 4px; padding-inline-start: 1.1em; }
    .state-publications button { max-width: 100%; text-align: start; overflow-wrap: anywhere; }

    .replay-bar{grid-column:1/-1;border:2px solid var(--primary-color);border-radius:8px;padding:14px;margin:10px;color:var(--primary-text-color)}
    .replay-bar label{display:block;font-size:13px;margin:12px 0}.replay-bar input{display:block;width:100%;min-height:44px;accent-color:var(--primary-color)}
    .replay-bar button{min-height:44px}.replay-bar p,.quality-panel p{font-size:12px;line-height:1.5}.quality-panel summary{cursor:pointer;min-height:44px;padding-top:12px}

    :host {
      display: block;
      margin-top: 22px;
    }
    .workspace { display:block; overflow: hidden; }
    .workspace:not(:defined) {
      background:var(--ha-card-background,var(--card-background-color));
      border:var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color));
      border-radius:var(--ha-card-border-radius,var(--ha-border-radius-lg,12px));
      box-shadow:var(--ha-card-box-shadow,none);
    }
    .top {
      padding: 22px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .subtitle {
      font-size: 13px;
      color: var(--secondary-text-color);
    }
    h2 {
      font-size: 21px;
      margin: 6px 0;
    }
    h3 {
      font-size: 16px;
    }
    nav {
      display: flex;
      padding: 0 24px;
      border-bottom: 1px solid var(--divider-color);
      gap: 18px;
    }
    button {
      font: inherit;
      color: inherit;
      background: transparent;
      border: 1px solid var(--ha-color-border-neutral-normal,var(--divider-color));
      padding: var(--ha-space-2,8px) var(--ha-space-3,12px);
      border-radius: var(--ha-border-radius-md,8px);
      cursor: pointer;
      min-height: 40px;
    }
    button:disabled {
      opacity: 0.5;
      cursor: wait;
    }
    nav button {
      border: 0;
      border-radius: 0;
      border-bottom: 3px solid transparent;
      padding: 12px 2px;
    }
    nav button.active {
      border-bottom-color: var(--primary-color);
      font-weight: 650;
    }
    button.chosen {
      background: var(--primary-color);
      color: var(--text-primary-color, #fff);
    }
    .toolbar {
      padding: 18px 24px 12px;
      display: flex;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .periods,
    .tools {
      display: flex;
      gap: var(--ha-space-1,4px);
      flex-wrap: wrap;
    }
    .source {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 10px;
      padding: 0 24px 16px;
      font-size: 11px;
      color: var(--secondary-text-color);
      border-bottom: 1px solid var(--divider-color);
    }
    .source strong {
      color: var(--primary-text-color);
    }
    .expert {
      font-size: 12px;
      white-space: nowrap;
    }
    label {
      display: flex;
      align-items: center;
      gap: 5px;
      min-height: 32px;
    }
    input {
      accent-color: var(--primary-color);
    }
    .notice {
      padding: 12px 24px;
      background: var(--secondary-background-color);
      font-size: 13px;
    }
    .open-supervision, .chain-details summary { min-height: 44px; }
    .chain-details summary { cursor: pointer; }
    .chart,
    .pane {
      padding: 22px 24px;
      border-bottom: 1px solid var(--divider-color);
      min-width: 0;
    }
    .foot {
      color: var(--secondary-text-color);
      font-size: 12px;
      line-height: 1.6;
      margin: 14px 24px;
    }
    .supervision {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(220px, 1fr);
      grid-template-areas: "synoptic synoptic" "trends publication";
    }
    .synoptic { grid-area: synoptic; padding: 12px 24px; border-bottom: 1px solid var(--divider-color); }
    .trends { grid-area: trends; min-width: 0; }
    .publication { grid-area: publication; padding: 12px 18px; border-inline-start: 1px solid var(--divider-color); }
    .publication dt, .inspection-status, .synoptic p { color: var(--secondary-text-color); font-size: 13px; }
    .publication dd { margin: 4px 0 12px; overflow-wrap: anywhere; }
    .signal-path { display: flex; flex-wrap: wrap; gap: 8px; }
    .signal-path li { border: 1px solid var(--divider-color); border-radius: 6px; padding: 8px; }
    .signal-path .active-path, .timeline button[aria-pressed="true"] { border-color: var(--primary-color); }
    @media (max-width: 760px) {
      .supervision { grid-template-columns: minmax(0, 1fr); grid-template-areas: "trends" "publication" "synoptic"; }
      .publication { border-inline-start: 0; }
    }
    .model-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      gap: 12px;
    }
    .model-heading span {
      font-size: 12px;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 18px;
    }
    .metrics span,
    .metrics small {
      display: block;
      font-size: 12px;
      color: var(--secondary-text-color);
      margin: 7px 0;
    }
    .metrics strong {
      font-size: 20px;
      font-variant-numeric: tabular-nums;
    }
    .tracking {
      background: var(--secondary-background-color, var(--card-background-color));
      border-inline-start: 3px solid var(--primary-color);
    }
    .tracking-title h3 { margin: 0 0 5px; }
    .tracking-title span, .tracking dt {
      color: var(--secondary-text-color);
      font-size: 12px;
    }
    .tracking dl { margin: 16px 0 12px; }
    .tracking dd {
      margin: 4px 0 0;
      font-size: 19px;
      font-weight: 650;
      font-variant-numeric: tabular-nums;
    }
    .tracking p { margin: 10px 0; }
    .tracking summary { font-size: 13px; font-weight: 600; cursor: pointer; }
    .pane p {
      font-size: 13px;
      line-height: 1.6;
    }
    .timeline {
      padding: 16px 24px;
    }
    .timeline h3 {
      display: flex;
      justify-content: space-between;
      gap: 10px;
    }
    .timeline h3 span {
      font-size: 11px;
      font-weight: 400;
      color: var(--secondary-text-color);
    }
    .timeline .foot {
      margin: 10px 0;
    }
    ol {
      list-style: none;
      max-height: 350px;
      overflow: auto;
      padding: 0;
    }
    li {
      display: flex;
      gap: 20px;
      border-top: 1px solid var(--divider-color);
      padding: 12px 0;
      font-size: 12px;
    }
    li time {
      color: var(--secondary-text-color);
      white-space: nowrap;
    }
    li strong {
      font-weight: 500;
    }
    li p {
      color: var(--secondary-text-color);
      line-height: 1.5;
    }
    .provenance {
      padding: 18px 24px;
      font-size: 12px;
      line-height: 1.6;
    }
    :focus-visible {
      scroll-margin-block-start:calc(var(--header-height,56px) + var(--safe-area-inset-top,0px) + 8px);
      outline: 3px solid var(--primary-color);
      outline-offset: 2px;
    }
    @media (max-width: 600px) {
      .top { flex-wrap:wrap; gap:4px; padding-block:var(--ha-space-2,8px); }
      .toolbar { padding-block:var(--ha-space-2,8px); gap:8px; }
      .source { gap:4px; padding-bottom:4px; font-size:var(--ha-font-size-s,12px); }
      .quality-panel.pane { padding-block:0; }
      .top > div {overflow-wrap:anywhere;min-width:0}
      .periods button {padding:6px;min-height:44px}
      .tools button {min-height:44px}
      h2 {
        font-size: 18px;
      }
      nav {
        gap: 6px; padding:0 10px; flex-wrap:wrap;
        font-size: 13px;
      }
      nav button { flex:1; min-height:44px; text-align:start; }
      @media(max-width:365px){nav button {flex-basis:45%; text-align:center; padding:4px}}
      .chart,
      .pane {
        padding: 18px 10px;
      }
      .toolbar,
      .top,
      .source,
      .timeline {
        padding-left: 14px;
        padding-right: 14px;
      }
      .tools button {
        font-size: 12px;
        padding: 8px;
      }
      li {
        flex-direction: column;
        gap: 6px;
      }
      .metrics strong {
        font-size: 17px;
      }
      .model-heading {
        flex-direction: column;
        align-items: flex-start;
      }
      .timeline h3 {
        flex-direction: column;
      }
      .foot {
        margin: 12px 14px;
      }
    }
  `;
