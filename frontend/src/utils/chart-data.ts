import type uPlot from "uplot";
import { commandPair, DiagnosticProjection } from "./diagnostic-projection";
import { sameSampleContext, valueAt, type Sample } from "./timeseries";

export function continuous(previous: Sample, current: Sample) {
  const elapsed = current.time - previous.time;
  return elapsed > 0 && elapsed <= DiagnosticProjection.GAP_SECONDS && sameSampleContext(previous, current);
}

export function seriesValue(sample: Sample, path: string, comparison: boolean) {
  if (!comparison) return valueAt(sample, path);
  const pair = commandPair(sample);
  if (!pair) return null;
  if (path === "power.command_percent") return pair[0];
  return path === "power.applied_percent" ? pair[1] : null;
}

/** Compiled once per chart input. Cursor movement only looks up the selected sample. */
export class ChartData {
  readonly aligned: uPlot.AlignedData;
  readonly breaks: number[] = [];
  readonly recorderIntervals: number[] = [];
  readonly latest?: Sample;
  readonly count: number = 0;

  constructor(
    private readonly samples: Sample[],
    curves: { path: string }[],
    private readonly range: [number, number],
    comparison: boolean,
    recorder: boolean,
  ) {
    const columns = curves.map(() => [] as (number | null)[]);
    const times: number[] = [];
    this.aligned = [times, ...columns];
    for (let i = 0; i < samples.length; ++i) {
      const current = samples[i],
        previous = samples[i - 1];
      times.push(current.time);
      if (current.time >= range[0] && current.time <= range[1]) this.latest = current;
      let present = false;
      for (let j = 0; j < curves.length; ++j) {
        const value = seriesValue(current, curves[j].path, comparison);
        columns[j].push(value);
        if (value !== null) present = true;
      }
      if (present) ++this.count;
      if (!previous || continuous(previous, current)) continue;
      this.breaks.push(i);
      const elapsed = current.time - previous.time;
      if (
        recorder &&
        elapsed > DiagnosticProjection.GAP_SECONDS &&
        elapsed <= 1800 &&
        sameSampleContext(previous, current) &&
        ![previous.state, current.state].some((state) =>
          ["inactive", "unavailable", "unknown"].includes(state),
        )
      ) {
        this.recorderIntervals.push(i);
      }
    }
  }

  at(time: number | null) {
    if (time === null || time < this.range[0] || time > this.range[1]) return;
    let low = 0,
      high = this.samples.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const sample = this.samples[mid];
      if (sample.time === time) return sample;
      if (sample.time < time) low = mid + 1;
      else high = mid - 1;
    }
  }
}
