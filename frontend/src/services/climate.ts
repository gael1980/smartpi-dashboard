import {discover, type HassLike, type SmartPIDiagnostic} from "../adapter";
import {ThermalJourney, type Choice} from "../utils/thermal-journey";
import {N_} from "../i18n";

export interface ClimateConnection {
  callService(domain: string, service: string, data: Record<string, unknown>): Promise<unknown>;
}

/** The only write capability: one explicit user choice, one bound climate entity. */
export async function applyClimateChoice(hass: HassLike & Partial<ClimateConnection>, diagnostic: SmartPIDiagnostic, choice: Choice, context: string, isCurrent: () => boolean = () => true) {
  // Keep the validated choice independent of the caller.
  choice = {...choice};
  const latest = discover(hass).find(d => d.entityId === diagnostic.entityId && d.climateId === diagnostic.climateId);
  if (!latest || typeof hass.callService !== "function") throw new Error(N_("Commande indisponible dans cette connexion."));
  const model = new ThermalJourney(hass, latest);
  if (!isCurrent() || model.context !== context) throw new Error(N_("Le thermostat a changé. Sélectionnez à nouveau votre choix."));
  if (!model.validate(choice)) throw new Error(N_("Ce réglage n’est plus disponible ou ne respecte pas les limites du thermostat."));
  if (choice.kind === "temperature") {
    await hass.callService("climate", "set_temperature", {entity_id: latest.climateId, temperature: choice.value});
  } else {
    await hass.callService("climate", "set_preset_mode", {entity_id: latest.climateId, preset_mode: choice.value});
  }
}
