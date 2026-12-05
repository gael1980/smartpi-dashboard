import {at, num} from "../adapter";
import {normalize, sameSampleContext, timestamp, valueAt, type Sample} from "./timeseries";
import {tr} from "../i18n";

export class PublicationQuality {
  static describe(value: unknown, date: unknown, available = true, now = Date.now()/1000) {
    const time = timestamp(date);
    if (!available) return tr("Source indisponible");
    if (value === null || value === undefined || (typeof value === "number" && !Number.isFinite(value))) return tr("Valeur absente");
    if (time === null || time > now + 60) return tr("Horodatage non vérifiable");
    return now - time > 600 ? tr("Publication ancienne") : tr("Publication récente");
  }
}

/** Same-recorded-unit, same-time-axis comparison of the session's published samples. */
export class ComparisonTrace {
  readonly segments: {time:number; error:number; applied:number}[][]=[];
  readonly valid: number;
  constructor(samples: Sample[], unit: string, start: number, end: number) {
    let segment: {time:number;error:number;applied:number}[]=[];
    let previous: Sample | undefined, count=0;
    for(const s of normalize(samples).filter(s=>s.time>=start&&s.time<=end)){
      const error=valueAt(s,"error"),applied=valueAt(s,"power.applied_percent");
      const valid=!s.observedAt && s.unit===unit && !["unknown","unavailable"].includes(s.state) && error!==null && applied!==null && applied>=0 && applied<=100;
      if(!valid || (previous && (s.time-previous.time>600 || !sameSampleContext(s,previous)))){if(segment.length)this.segments.push(segment);segment=[];}
      if(valid){segment.push({time:s.time,error:error!,applied:applied!});count++;}
      previous=s;
    }
    if(segment.length)this.segments.push(segment);
    this.valid=count;
  }
}

/** The live room-model scores are rolling conditional evaluations. */
export function roomForecastScores(live: unknown) {
  const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
  const error = (value: unknown) => {
    const score = num(value);
    return score !== null && score >= 0 ? score : null;
  };
  return ([1, 2, 6, 12] as const).map(hours => {
    const horizon = `${hours}h`;
    const checks = count(at(live, `room_model.forecast_checks.${horizon}`));
    return {
      hours, checks,
      model: checks === 0 ? null : error(at(live, `room_model.forecast_error_c.${horizon}`)),
      unchanged: checks === 0 ? null : error(at(live, `room_model.unchanged_temperature_error_c.${horizon}`)),
    };
  });
}
