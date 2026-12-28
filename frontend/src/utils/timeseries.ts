import {
  at,
  setpointPath,
  isSmartPIV1,
  num,
  record,
  reliableValue,
  type HAState,
  type Rec,
  type SmartPIDiagnostic,
} from "../adapter";
import {tr, N_, locale} from "../i18n";
import {diagnosticLabel} from "./smartpi-explanations";

export const HISTORY_PATHS = [
  "temperature.indoor",
  "setpoint.filtered_setpoint",
  "temperature.setpoint",
  "temperature.anticipated",
  "power.applied_percent",
  "power.command_percent",
  "power.pi_percent",
  "power.ff_percent",
  "model.a",
  "model.b",
  "control.kp",
  "control.ki",
  "temperature.integral_error",
] as const;
export interface Sample {
  time: number;
  observedAt?: boolean;
  unit?: string | null;
  context?: string;
  hvacMode?: string;
  state: string;
  history: Rec;
  live: Rec;
}
export interface DiagnosticEvent {
  time: number;
  label: string;
  provenance: string;
}
export function timestamp(value: unknown): number | null {
  if (typeof value === "number")
    return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(value))
    return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms / 1000 : null;
}
export class RecorderFormatError extends Error {}

export function decodeRows(rows: unknown): Sample[] {
  if (!Array.isArray(rows))
    throw new RecorderFormatError(N_("Réponse Recorder invalide (liste attendue)."));
  const samples: Sample[] = [];
  for (const row of rows) {
    if (!record(row)) continue;
    const time = timestamp(row.lu ?? row.last_updated);
    if (time === null) continue;
    const attrs = record(row.a)
      ? row.a
      : record(row.attributes)
        ? row.attributes
        : {};
    const state =
      typeof row.s === "string"
        ? row.s
        : typeof row.state === "string"
          ? row.state
          : "unknown";
    const valid =
      attrs.schema_version === 2 &&
      state !== "unavailable" &&
      state !== "unknown";
    samples.push({
      time,
      state,
      history: valid && record(attrs.history) ? attrs.history : {},
      live: valid && record(attrs.live) ? attrs.live : {},
    });
  }
  return normalize(samples);
}
export function normalize(samples: Sample[]): Sample[] {
  return [...new Map(samples.map((s) => [s.time, s])).values()].sort(
    (a, b) => a.time - b.time,
  );
}
function sampleUnit(sample: Pick<Sample, "unit">): "°C" | "°F" | null {
  return sample.unit === "°C" || sample.unit === "°F" ? sample.unit : null;
}
/** Only recorded metadata can label archived values; unknown stays unknown. */
export function archivedUnit(samples: readonly Pick<Sample, "unit">[]): string {
  const units = new Set(samples.map(sampleUnit));
  return units.size === 1 ? sampleUnit(samples[0]) ?? tr("unité source") : tr("unité source");
}
export function compatibleSampleUnits(samples: readonly Pick<Sample, "unit">[]): boolean {
  return new Set(samples.map(sampleUnit)).size <= 1;
}
/** Missing historical context may match missing context, never an explicit one. */
export function sameSampleContext(a: Sample, b: Sample): boolean {
  return sampleUnit(a) === sampleUnit(b) && isSmartPIV1(a) === isSmartPIV1(b) && (a.context ?? null) === (b.context ?? null);
}
/** Published state and near-band thresholds. The mode must belong to this sample. */
function bandValue(sample: Sample, path: string): number | null {
  if (["unknown", "unavailable", "inactive"].includes(sample.state)) return null;
  const mode = at(sample.live, "control.mode");
  const phase = at(sample.live, "control.phase");
  const pulse = at(sample.live, "learning.start.pulse");
  const calibration = at(sample.live, "calibration.state");
  const direct = (mode !== undefined && mode !== "smartpi") || phase === "Calibration" ||
    phase === "Hysteresis" || calibration === "CoolDown" || calibration === "HeatUp" ||
    calibration === "CoolDownFinal" || pulse === "rest" || pulse === "full power" || pulse === "stop";
  const direction = sample.hvacMode === "heat" ? 1 : sample.hvacMode === "cool" ? -1 : null;
  if (path === "band.deviation") {
    if (isSmartPIV1(sample)) {
      const field = (key: string) => {
        const archived = at(sample.history, key);
        return num(archived === undefined ? at(sample.live, key) : archived);
      };
      const target = field("temperature.setpoint"), indoor = field("temperature.indoor");
      return target === null || indoor === null ? null : num(target - indoor);
    }
    const error = num(at(sample.live, "temperature.error"));
    return direction === null || error === null ? null : direction * error;
  }
  if (direct) return null;
  if (path === "band.state") {
    const active = at(sample.live, "control.in_deadband");
    return typeof active === "boolean" ? Number(active) : null;
  }
  if (path === "band.filtered") {
    const error = num(at(sample.live, "analysis.control.error_filtered"));
    return direction === null || error === null ? null : direction * error;
  }
  if (sample.hvacMode !== "heat" || at(sample.live, "model.tau_reliable") !== true) return null;
  const below = path === "band.below";
  if (!below && path !== "band.above") return null;
  const threshold = num(at(sample.live, below ? "analysis.control.near_band_below_deg" : "analysis.control.near_band_above_deg"));
  return threshold === null || threshold <= 0 ? null : below ? threshold : -threshold;
}

export function valueAt(s: Sample, path: string): number | null {
  if (path.startsWith("band.")) return bandValue(s, path);
  if (path === "error" || path === "error.filtered" || path === "error.published") {
    if (["inactive","unknown","unavailable"].includes(s.state)) return null;
    if (path !== "error" && (path === "error.published") !== isSmartPIV1(s)) return null;
    const temp = num(at(s.history, "temperature.indoor")),
      target = num(at(s.history, setpointPath(s)));
    return temp === null || target === null ? null : num(target - temp);
  }
  if (path.startsWith("live."))
    return num(reliableValue(s.live, path.slice(5)));
  return num(at(s.history, path));
}

/** Counts publications and measures spacing between valid values in a single context. */
export function seriesAvailability(samples: readonly Sample[], path: string, v1?: boolean) {
  let present = 0, missing = 0;
  let previous: Sample | undefined;
  let longest: [number, number] | null = null;
  for (const sample of samples) {
    if (["inactive", "unavailable", "unknown"].includes(sample.state)) {
      if (v1 === undefined) missing++;
      continue;
    }
    if (v1 !== undefined && isSmartPIV1(sample) !== v1) {
      previous = undefined;
      continue;
    }
    if (previous && !sameSampleContext(previous, sample)) previous = undefined;
    if (valueAt(sample, path) === null) {
      missing++;
      continue;
    }
    present++;
    if (previous && sample.time > previous.time &&
        (longest === null || sample.time - previous.time > longest[1] - longest[0])) {
      longest = [previous.time, sample.time];
    }
    previous = sample;
  }
  return {present, missing, longest};
}

function median(values: number[]): number | null {
  if (values.length < 2) return null;
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2
    ? values[middle]
    : values[middle - 1] / 2 + values[middle] / 2;
}

/** Describes complete publications in chronological order, with equal point weights. */
export function observedTracking(samples: readonly Sample[]) {
  const errors: number[] = [];
  let first: Sample | undefined, compatible = true;
  let previous: number | null = null;
  let largestInterval: number | null = null;
  for (const sample of samples) {
    const error = valueAt(sample, "error");
    if (error === null) continue;
    if (first && !sameSampleContext(first, sample)) compatible = false;
    first ??= sample;
    errors.push(error);
    if (previous !== null) {
      largestInterval = Math.max(largestInterval ?? 0, sample.time - previous);
    }
    previous = sample.time;
  }
  const absolute = errors.map(Math.abs);
  return {
    pairs: errors.length,
    signedMedian: compatible ? median(errors) : null,
    absoluteMedian: compatible ? median(absolute) : null,
    largestInterval: compatible ? largestInterval : null,
    firstTime: first?.time ?? null,
    lastTime: previous,
  };
}
/** Eight equal elapsed intervals. Only the last one includes its right boundary. */
export function observedDistribution(samples: readonly Sample[], [start,end]: [number,number]) {
  const width = (end - start) / 8;
  const empty = () => ({total:0, valid:0, counts:Array<number>(7).fill(0)});
  const slots = Array.from({length:8}, (_,i) => ({
    ...empty(), start:start+i*width, end:i===7 ? end : start+(i+1)*width,
  }));
  const summary = {...empty(), slots, compatible:true, filtered:false};
  if (!(width > 0) || !Number.isFinite(width)) return summary;
  let reference: Sample | undefined;
  for (const sample of samples) {
    if (!Number.isFinite(sample.time) || sample.time < start || sample.time > end) continue;
    const slot = slots[Math.min(7, Math.floor((sample.time-start)/width))];
    summary.total++;
    slot.total++;
    const error = valueAt(sample,"error");
    if (error === null) continue;
    if (!reference) {
      reference = sample;
      summary.filtered = !isSmartPIV1(sample);
    } else if (!sameSampleContext(reference, sample)) {
      summary.compatible = false;
    }
    // Allow cancellation noise at decimal boundaries without moving a small error into zero.
    const magnitude = Math.abs(error);
    const bin = 3 + Math.sign(error) * (magnitude <= .1 + 1e-12 ? 1 : magnitude <= .2 + 1e-12 ? 2 : 3);
    slot.valid++;
    slot.counts[bin]++;
    summary.valid++;
    summary.counts[bin]++;
  }
  return summary;
}

export interface StateSegment {
  label: string;
  start: number;
  end: number;
}

/** Link equal reported states across short gaps in a single observed context. */
export function stateSegments(samples: readonly Sample[], ...paths: string[]): StateSegment[] {
  const segments: StateSegment[] = [];
  let previous: Sample | undefined;
  let active: StateSegment | undefined;
  for (const sample of samples) {
    const parts = paths.map(path => {
      const archived = at(sample.history, path);
      const value = archived === undefined ? at(sample.live, path) : archived;
      return typeof value === "string" ? value.trim() : "";
    }).filter(Boolean);
    const label = [...new Set(parts)].join(" · ");
    if (!label || ["unknown", "unavailable", "inactive"].includes(sample.state)) {
      previous = undefined;
      active = undefined;
      continue;
    }
    const gap = previous ? sample.time - previous.time : Infinity;
    if (active?.label === label && previous && gap > 0 && gap <= 600 && sameSampleContext(previous, sample)) {
      active.end = sample.time;
    } else {
      active = {label, start: sample.time, end: sample.time};
      segments.push(active);
    }
    previous = sample;
  }
  return segments;
}

export function usable(samples: Sample[]): boolean {
  return samples.some((s) => HISTORY_PATHS.some((p) => valueAt(s, p) !== null));
}
export function observedEvents(samples: Sample[]): DiagnosticEvent[] {
  const events: DiagnosticEvent[] = [];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1],
      b = samples[i];
    const from = num(at(a.history, setpointPath(a))),
      to = num(at(b.history, setpointPath(b)));
    if (sameSampleContext(a, b) && from !== null && to !== null && from !== to)
      events.push({
        time: b.time,
        label: tr(isSmartPIV1(b) ? N_("Consigne {0} → {1} {2}") : N_("Consigne filtrée {0} → {1} {2}"), from.toLocaleString(locale()), to.toLocaleString(locale()), archivedUnit([a,b])),
        provenance:
          tr("Variation observée entre publications ; ce n’est pas nécessairement une modification utilisateur."),
      });
    if (a.state !== b.state)
      events.push({
        time: b.time,
        label: tr("Phase / état : {0} → {1}", a.state, b.state),
        provenance:
          tr("Transition observée entre deux états du capteur ; instant exact interne non disponible."),
      });
    if (isSmartPIV1(a) !== isSmartPIV1(b)) continue;
    const v1 = isSmartPIV1(b);
    for (const [path, label] of [
      ["control.saturation_state", tr("Saturation")],
      ...(v1 ? [["learning.block_reason", tr("Situation signalée")], ["calibration.state", tr("Calibration")]] : [["feedforward.ff3_status", "FF3"], ["autocalib.state", tr("Autocalibration")]]),
      ["control.in_deadtime_window", tr("Temps mort")],
      ["learning.last_reason", tr("Apprentissage")],
      ["governance.thermal_update_reason", tr("Gouvernance")],
    ]) {
      const publicationValue = (sample: Sample) => {
        const archived = at(sample.history, path);
        return archived === undefined ? at(sample.live, path) : archived;
      };
      const prev = publicationValue(a), next = publicationValue(b);
      if (
        prev !== undefined &&
        prev !== null &&
        next !== undefined &&
        next !== null &&
        prev !== next
      )
        events.push({
          time: b.time,
          label: `${label} : ${path.startsWith("learning.") ? diagnosticLabel(next) ?? String(next) : String(next)}`,
          provenance: tr("Comparaison des champs publiés dans cette source : {0}.", path),
        });
    }
  }
  return events;
}
/** Session only: publications received through normal HA updates; no polling or storage. */
export class SessionHistory {
  private buffers = new Map<string, Sample[]>();
  private revisions = new Map<string, string>();
  collect(
    diagnostics: SmartPIDiagnostic[],
    states: Record<string, HAState>,
    now = Date.now() / 1000,
    unitFallback?: string,
  ) {
    const present = new Set(diagnostics.map((d) => d.entityId));
    for (const id of this.buffers.keys())
      if (!present.has(id)) {
        this.buffers.delete(id);
        this.revisions.delete(id);
      }
    for (const d of diagnostics) {
      const revision = states[d.entityId]?.last_updated;
      const time = timestamp(revision);
      if (
        !revision ||
        time === null ||
        this.revisions.get(d.entityId) === revision
      )
        continue;
      this.revisions.set(d.entityId, revision);
      const samples = this.buffers.get(d.entityId) ?? [];
      // An entity may predate this session: first point is its time of observation.
      if (samples.length && time <= samples[samples.length - 1].time) continue;
      const seenTime = samples.length === 0 ? now : time;
      const climate = d.climateId ? states[d.climateId] : undefined;
      const configured = at(climate?.attributes, "configuration.temperature_unit") ?? climate?.attributes.temperature_unit;
      const unit = configured ?? unitFallback;
      const next = {
        time: seenTime,
        observedAt: samples.length === 0,
        unit: unit === "°C" || unit === "°F" ? unit : null,
        context: JSON.stringify([d.climateId,climate?.state,unit]),
        hvacMode: climate?.state,
        state: d.state,
        history: d.available ? d.history : {},
        live: d.live,
      };
      this.buffers.set(
        d.entityId,
        normalize([...samples, next])
          .filter((s) => s.time >= now - 48 * 3600)
          .slice(-12000),
      );
    }
  }
  get(entityId: string): Sample[] {
    return this.buffers.get(entityId) ?? [];
  }
  clear() {
    this.buffers.clear();
    this.revisions.clear();
  }
}

/**
 * Bound observed counter changes, without assigning dates to retained measurements.
 * A mode change, reset, or unavailable publication ends the previous observation range.
 */
export function learningObservationRange(samples: readonly Sample[], coefficient: "a" | "b") {
  const count = (sample: Sample, path: string) => {
    const value = num(at(sample.live, `learning.${path}_${coefficient}`));
    return value !== null && Number.isSafeInteger(value) && value >= 0 ? value : null;
  };
  let range: [number, number] | null = null;
  for (let i = 1; i < samples.length; i++) {
    const [before, after] = [samples[i - 1], samples[i]];
    if (!sameSampleContext(before, after) ||
      [before, after].some(sample => ["unknown", "unavailable", "inactive"].includes(sample.state))) {
      range = null;
      continue;
    }
    const collected = count(after, "emea_samples");
    const previousCollected = count(before, "emea_samples");
    const accepted = count(after, "accepted_updates");
    const previousAccepted = count(before, "accepted_updates");
    if (collected === null || previousCollected === null || collected < previousCollected ||
      (accepted !== null && previousAccepted !== null && accepted < previousAccepted)) {
      range = null;
      continue;
    }
    if (collected > previousCollected || (accepted !== null && previousAccepted !== null && accepted > previousAccepted))
      range = [range?.[0] ?? before.time, after.time];
  }
  return range;
}

export interface LearningMark {
  time: number;
  kind: "A" | "B" | "Chauffe" | "Refroidissement";
  temperature: number | null;
  label: string;
  observedAt?: boolean;
}

export function learningMarks(samples: readonly Sample[]): LearningMark[] {
  const marks: LearningMark[] = [];
  const count = (sample: Sample, key: string) => {
    const value = num(at(sample.live, `learning.accepted_updates_${key}`));
    return value !== null && Number.isSafeInteger(value) && value >= 0 ? value : null;
  };
  for (let i = 1; i < samples.length; i++) {
    const [previous, current] = [samples[i - 1], samples[i]];
    if (!sameSampleContext(previous, current)) continue;
    if ([previous, current].some((s) => ["unknown", "unavailable", "inactive"].includes(s.state))) continue;
    const point = {
      time: current.time,
      observedAt: current.observedAt,
      temperature: valueAt(current, "temperature.indoor"),
    };
    for (const kind of ["A", "B"] as const) {
      const key = kind.toLowerCase();
      const before = count(previous, key), after = count(current, key);
      const value = valueAt(current, `model.${key}`);
      const unit = kind === "A" ? `${archivedUnit([current])}/min/u` : "min⁻¹";
      const published = value === null ? tr("valeur indisponible") : `${value} ${unit}`;
      if (before !== null && after !== null && after > before)
        marks.push({ ...point, kind, label: tr("{0} · +{1} accepté(s) entre {2} et cette publication · {3}", kind, after - before, new Date(previous.time * 1000).toLocaleString(locale()), published) });
      const oldSamples = num(at(previous.live, `learning.emea_samples_${key}`));
      const newSamples = num(at(current.live, `learning.emea_samples_${key}`));
      if (!(before !== null && after !== null && after > before)
          && oldSamples !== null && newSamples !== null && oldSamples >= 0 && newSamples > oldSamples)
        marks.push({ ...point, kind, label: tr("{0} · +{1} mesure(s) collectée(s) entre {2} et cette publication · {3}", kind, newSamples - oldSamples, new Date(previous.time * 1000).toLocaleString(locale()), published) });
    }
    for (const [direction, kind] of [["heat", "Chauffe"], ["cool", "Refroidissement"]] as const) {
      const estimate = (sample: Sample) => num(reliableValue(
        sample.live, `model.deadtime_${direction}_s`, `model.deadtime_${direction}_reliable`,
      ));
      const value = estimate(current);
      const path = `analysis.deadtime.${direction}_last_outcome`;
      const previousOutcome = at(previous.live, path);
      const detected = typeof previousOutcome === "string" && previousOutcome !== "detected"
        && at(current.live, path) === "detected";
      if (detected || (value !== null && value >= 0 && value !== estimate(previous))) {
        const duration = value !== null && value >= 0 ? tr("médiane {0} s", value) : tr("médiane indisponible");
        marks.push({ ...point, kind, label: `${tr(kind === "Chauffe" ? N_("Chauffe") : N_("Refroidissement"))} · ${detected ? tr("détection observée · ") : ""}${duration}` });
      }
    }
  }
  return marks;
}
