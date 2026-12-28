import {archivedUnit, compatibleSampleUnits, sameSampleContext, normalize, valueAt, type Sample} from "./timeseries";

export type ProjectionKind = "scatter" | "outdoor" | "model";
export interface ProjectionPoint {
  time: number;
  lastTime: number;
  x: number;
  y: number;
  segment: number;
  publications: number;
  observedAt: boolean;
}

/** Same-publication command pair; absence and invalid output are never zero. */
export function commandPair(sample: Sample): [number, number] | null {
  if (["unknown", "unavailable"].includes(sample.state)) return null;
  const requested = valueAt(sample, "power.command_percent"), applied = valueAt(sample, "power.applied_percent");
  return requested !== null && applied !== null && applied >= 0 && applied <= 100 ? [requested, applied] : null;
}

/** Descriptive views of published samples, without fitting or confidence inference. */
export class DiagnosticProjection {
  static readonly MAX_POINTS = 600;
  static readonly GAP_SECONDS = 600;
  readonly total: number;
  readonly valid: number;
  readonly points: ProjectionPoint[];
  readonly reduced: boolean;
  readonly distinct: number;
  readonly publishedReference: boolean;
  readonly mixedReferences: boolean;
  readonly unit: ReturnType<typeof archivedUnit>;
  readonly compatibleUnits: boolean;

  constructor(samples: Sample[], readonly kind: ProjectionKind) {
    const ordered = normalize(samples);
    this.total = ordered.length;
    this.unit = archivedUnit(ordered);
    this.compatibleUnits = compatibleSampleUnits(ordered);
    this.publishedReference = kind === "scatter" && ordered.some(s => valueAt(s,"error.published") !== null);
    this.mixedReferences = this.publishedReference && ordered.some(s => valueAt(s,"error.filtered") !== null);
    if (!this.compatibleUnits || this.mixedReferences) {
      this.valid = 0; this.points = []; this.reduced = false; this.distinct = 0;
      return;
    }
    const points: ProjectionPoint[] = [];
    let valid = 0, segment = 0, previousTime: number | null = null;
    let previousSample: Sample | undefined;
    for (const sample of ordered) {
      if (previousSample && !sameSampleContext(previousSample, sample)) ++segment;
      previousSample = sample;
      if (previousTime !== null && sample.time - previousTime > DiagnosticProjection.GAP_SECONDS) ++segment;
      previousTime = sample.time;
      const x = valueAt(sample, kind === "scatter" ? "error" : kind === "outdoor" ? "temperature.outdoor" : "model.a");
      const y = valueAt(sample, kind === "model" ? "model.b" : "power.applied_percent");
      if (!Number.isFinite(sample.time) || sample.time < 0 || sample.time > 8.64e12 ||
          ["unknown", "unavailable"].includes(sample.state) || x === null || y === null ||
          (kind !== "model" && (sample.state === "inactive" || y < 0 || y > 100))) {
        ++segment;
        continue;
      }
      ++valid;
      const previous = points.at(-1);
      if (kind === "model" && previous?.segment === segment && previous.x === x && previous.y === y && previous.observedAt === !!sample.observedAt) {
        previous.lastTime = sample.time;
        ++previous.publications;
      } else {
        points.push({time: sample.time, lastTime: sample.time, x, y, segment, publications: 1, observedAt: !!sample.observedAt});
      }
    }
    this.valid = valid;
    this.distinct = points.length;
    this.reduced = points.length > DiagnosticProjection.MAX_POINTS;
    this.points = !this.reduced ? points : kind === "model" ? points.slice(-DiagnosticProjection.MAX_POINTS)
      : Array.from({length: DiagnosticProjection.MAX_POINTS}, (_, i) => points[Math.round(i * (points.length - 1) / (DiagnosticProjection.MAX_POINTS - 1))]);
  }
}
