import {type SmartPIDiagnostic, at, isSmartPIV1, num, record} from "../adapter";
import {type Sample} from "./timeseries";

const numericFields = {
  temperature: ["indoor", "integral_error"],
  setpoint: ["filtered_setpoint"],
  power: ["applied_percent", "command_percent", "pi_percent", "ff_percent"],
  model: ["a", "b"],
  control: ["kp", "ki"],
};
const v1Fields = {
  temperature: ["setpoint", "anticipated", "outdoor", "integral_mode"],
  power: ["p_percent", "i_percent"],
  model: ["dead_time_s", "response_time_constant_s"],
  control: ["phase"],
  learning: ["stage", "block_reason", "last_reason"],
  governance: ["regime"],
  calibration: ["state"],
  water: ["water_temperature", "heat_output_factor"],
  feedforward: ["source"],
};

/** Only fields from this publication: never inherit today's values or confidence. */
export function archivedDiagnostic(diagnostic: SmartPIDiagnostic, sample: Sample): SmartPIDiagnostic {
  const available = !["unknown", "unavailable"].includes(sample.state);
  const live = available ? {...sample.live} : {};
  const history = available ? sample.history : {};
  const recorded = (section: string, key: string) => {
    const path = `${section}.${key}`;
    const value = at(history, path);
    return value === undefined ? at(live, path) : value;
  };
  if (available) {
    for (const [section, keys] of Object.entries(numericFields)) {
      const current = live[section];
      const fields = keys.flatMap(key => {
        const value = recorded(section, key);
        return value === undefined ? [] : [[key, num(value)]];
      });
      if (fields.length) live[section] = {...(record(current) ? current : {}), ...Object.fromEntries(fields)};
    }
    if (isSmartPIV1(sample)) {
      for (const [section, keys] of Object.entries(v1Fields)) {
        const current = live[section];
        const fields = keys.map(key => [key, recorded(section, key)] as const)
          .filter(([, value]) => value !== undefined);
        if (fields.length) live[section] = {...(record(current) ? current : {}), ...Object.fromEntries(fields)};
      }
    }
  }
  return {...diagnostic, state: sample.state, available,
    lastUpdated: new Date(sample.time * 1000).toISOString(), climateId: null, temperatureUnit: sample.unit ?? null,
    live, history};
}
