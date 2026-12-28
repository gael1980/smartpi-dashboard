import type { TemplateResult, nothing } from "lit";
import type { SmartPIDiagnostic } from "../../adapter";
import type { Sample } from "../../utils/timeseries";
import type { Curve } from "../time-chart";

export interface WindowView {
  d: SmartPIDiagnostic;
  samples: Sample[];
  fromRecorder: boolean;
  range: [number, number];
}

export type Chart = (
  heading: string,
  curves: Curve[],
  percent?: boolean,
  unitSensitive?: boolean,
) => TemplateResult;
export interface ModelMetrics {
  v1: boolean;
  chart: Chart;
  responseMetrics: (TemplateResult | typeof nothing)[];
  liveMetric: (
    label: string,
    path: string,
    unit?: string,
    reliability?: string,
    digits?: number,
  ) => TemplateResult | typeof nothing;
}
