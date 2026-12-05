import {
  at,
  display,
  hasDiagnosticValue,
  inBootstrap,
  isSmartPIV1,
  setpointPath,
  num,
  reliableValue,
  type SmartPIDiagnostic,
} from "../adapter";
import {tr, N_} from "../i18n";
export interface ControlBlock {
  id: string;
  title: string;
  status: string;
  bypassed: boolean;
  value: string;
  path: string;
  explanation: string;
  reason: string;
  reasonPath: string;
}
type Signal = readonly [label: string, path: string, unit?: string, digits?: number, reliability?: string];
const signals: Record<string, readonly Signal[]> = {
  setpoint: [
    [N_("Trajectoire active"), "setpoint.trajectory_active"],
    [N_("Boost actif"), "setpoint.boost_active"],
  ],
  temperature: [
    [N_("Température extérieure"), "temperature.outdoor", " °C"],
    [N_("Pente intérieure publiée"), "analysis.control.temperature_slope_h", " °C/h", 3],
  ],
  pi: [
    [N_("Erreur de la voie P"), "analysis.control.error_p", " °C", 4],
    [N_("Erreur brute de la voie I"), "temperature.error", " °C", 4],
    [N_("État de l’intégrale"), "temperature.integral_error", "", 6],
    [N_("Gain proportionnel Kp"), "control.kp", "", 6],
    [N_("Gain intégral Ki"), "control.ki", "", 6],
    [N_("Temps intégral Ti"), "control.ti_min", " min"],
    [N_("Source de Kp"), "analysis.governance.kp_source"],
    [N_("Décision sur les gains"), "analysis.governance.last_decision_gains"],
  ],
  ff: [
    [N_("FF1 · anticipation thermique"), "analysis.feedforward.u_ff1", " (ratio)", 6],
    [N_("FF2 · correction apprise"), "analysis.feedforward.u_ff2", " (ratio)", 6],
    [N_("FF3 · correction prédictive"), "analysis.feedforward.u_ff3", " (ratio)", 6],
    [N_("Candidat avec FF3"), "analysis.feedforward.u_ff_effective", " (ratio)", 6],
    [N_("Bande morte active"), "control.in_deadband"],
    [N_("Anticipation avant FF3"), "analysis.feedforward.u_ff_final", " (ratio)", 6],
    [N_("Motif de gel de FF2"), "analysis.feedforward.ff2_freeze_reason"],
    [N_("Observateur stationnaire"), "feedforward.fftrim.stationary.state"],
    [N_("Dernier rejet stationnaire"), "feedforward.fftrim.stationary.last_reject_reason"],
    [N_("Observateur périodique"), "feedforward.fftrim.periodic.state"],
    [N_("Dernier rejet périodique"), "feedforward.fftrim.periodic.last_reject_reason"],
    [N_("Transfert de correction"), "feedforward.fftrim.transfer.state"],
    [N_("Motif du transfert"), "feedforward.fftrim.transfer.reason"],
  ],
  command: [
    [N_("Sortie PI publiée"), "power.pi_percent", " %"],
    [N_("Anticipation retenue"), "power.ff_percent", " %"],
  ],
  direct: [
    [N_("État de l’hystérésis"), "control.hysteresis_state"],
    [N_("Phase de calibration"), "calibration.state"],
    [N_("Autocalibration"), "autocalib.state"],
  ],
  limits: [
    [N_("Commande demandée"), "power.command_percent", " %"],
    [N_("Commande appliquée"), "power.applied_percent", " %"],
    [N_("Saturation déclarée"), "control.saturation_state"],
    [N_("Temporisation imposée"), "analysis.control.forced_by_timing"],
    [N_("Correction anti-windup Δu"), "analysis.control.aw_du", " (ratio)", 6],
    [N_("Source de protection de l’intégrale"), "temperature.integral_guard_source"],
  ],
  applied: [
    [N_("Cycle engagé"), "power.current_cycle_percent", " %"],
    [N_("Candidat au cycle suivant"), "power.next_cycle_percent", " %"],
    [N_("Linéarisation de vanne"), "power.valve_linearization_enabled"],
    [N_("Cycle engagé · espace linéaire"), "power.linear_current_cycle_percent", " %"],
    [N_("Candidat au cycle suivant · espace linéaire"), "power.linear_next_cycle_percent", " %"],
    [N_("Statut du retour de commande"), "feedforward.fftrim.command_ownership.status"],
  ],
  model: [
    [N_("Pertes B"), "model.b", " min⁻¹", 6],
    [N_("Constante thermique τ"), "model.tau_min", " min", 2, "model.tau_reliable"],
    [N_("Temps mort en chauffe"), "model.deadtime_heat_s", " s", 0, "model.deadtime_heat_reliable"],
    [N_("Temps mort en refroidissement"), "model.deadtime_cool_s", " s", 0, "model.deadtime_cool_reliable"],
    [N_("Étape d’apprentissage"), "learning.stage"],
    [N_("Dernier motif d’apprentissage"), "learning.last_reason"],
    [N_("Gouvernance thermique"), "governance.thermal_update_decision"],
    [N_("Motif de gouvernance"), "governance.thermal_update_reason"],
    [N_("État du jumeau thermique"), "feedforward.twin_status"],
    [N_("Température prédite"), "analysis.twin.twin_T_pred", " °C"],
    [N_("Équilibre prédit"), "analysis.twin.twin_T_steady", " °C", 2, "analysis.twin.twin_T_steady_reliable"],
  ],
};
const v1Signals: Record<string, readonly Signal[]> = {
  setpoint: [[N_("Boost actif"), "setpoint.boost_active"]],
  temperature: [
    [N_("Température anticipée"), "temperature.anticipated", " °C"],
    ...signals.temperature,
  ],
  pi: [
    ...signals.pi.slice(0, 2),
    [N_("Terme proportionnel P"), "power.p_percent", " %"],
    [N_("Terme intégral I"), "power.i_percent", " %"],
    [N_("Vitesse intégrale en bande morte"), "analysis.control.deadband_integral_percent", " %"],
    ...signals.pi.slice(2),
  ],
  ff: [
    [N_("Consigne"), "temperature.setpoint", " °C"],
    [N_("Température extérieure"), "temperature.outdoor", " °C"],
    [N_("Source du maintien"), "feedforward.source"],
    [N_("Bande morte active"), "control.in_deadband"],
  ],
  direct: [...signals.direct.slice(0, 2), [N_("Impulsion d’apprentissage"), "learning.start.pulse"]],
  limits: signals.limits.slice(0, -1),
  applied: signals.applied.slice(0, -1),
  model: [
    ...signals.model.slice(0, 2),
    [N_("Temps mort du modèle de réponse"), "model.dead_time_s", " s"],
    [N_("Constante de temps de l’émetteur"), "model.response_time_constant_s", " s"],
    [N_("Confiance du modèle de réponse"), "model.response_confidence"],
    ...signals.model.slice(4, 8),
  ],
};
const overviewSize: Record<string, number> = { pi: 6, ff: 5, limits: 5 };
/** Presentation context only; never reruns the controller or infers missing causes. */
export class ControlPresentation {
  constructor(private diagnostic: SmartPIDiagnostic) {}
  private get live() {
    return this.diagnostic.available ? this.diagnostic.live : {};
  }
  get v1() { return isSmartPIV1(this.diagnostic); }
  get setpointTitle() {
    return !this.v1 && (at(this.live, "setpoint.filtered_setpoint") !== undefined ||
      at(this.diagnostic.history, "setpoint.filtered_setpoint") !== undefined)
      ? tr("Consigne filtrée") : tr("Consigne");
  }
  get legacyFeedforward() {
    return !this.v1 && ["feedforward.ff3_status", "analysis.feedforward.u_ff2", "analysis.feedforward.u_ff3"]
      .some(path => hasDiagnosticValue(at(this.live, path)));
  }
  get directMode() {
    if (!this.diagnostic.available) return null;
    if (this.v1) {
      const mode = at(this.live, "control.mode");
      const phase = at(this.live, "control.phase");
      if (mode === "heating cut above the setpoint") return tr("Coupure de chauffe au-dessus de la consigne");
      if (phase === "Calibration") return tr("Calibration");
      const pulse = at(this.live, "learning.start.pulse");
      if (pulse === "rest" || pulse === "full power" || pulse === "stop") return tr("Impulsion d’apprentissage");
      return mode === "hysteresis" ? tr("Hystérésis") : null;
    }
    if (
      ["CoolDown", "HeatUp", "CoolDownFinal"].includes(
        String(at(this.live, "calibration.state")),
      ) ||
      at(this.live, "control.phase") === "Calibration"
    ) return tr("Calibration");
    if (inBootstrap(this.diagnostic) || at(this.live, "control.phase") === "Hysteresis")
      return tr("Hystérésis");
    return null;
  }
  get usesOutdoorFeedforward() {
    const reason = at(this.live, "analysis.feedforward.reason");
    return this.v1 && this.route === "pi" && num(at(this.live, "temperature.outdoor")) !== null &&
      reason === "ff_none";
  }
  get bypass() {
    return this.directMode !== null;
  }
  get route() {
    return this.bypass
      ? "direct"
      : at(this.live, "control.mode") === "smartpi"
        ? "pi"
        : "unavailable";
  }
  get timingForced() {
    const value = at(this.live, "analysis.control.forced_by_timing");
    return typeof value === "boolean" ? value : null;
  }
  get saturation() {
    const value = at(this.live, "control.saturation_state");
    if (value === "SAT_HI") return tr("Saturation haute déclarée");
    if (value === "SAT_LO") return tr("Saturation basse déclarée");
    return null;
  }
  private unit(value: string | undefined) {
    return value?.replace("°C",this.diagnostic.temperatureUnit === undefined ? "°C" : this.diagnostic.temperatureUnit ?? tr("unité source"));
  }
  detail(block: ControlBlock, expert: boolean) {
    const id = block.id === "command" && this.bypass ? "direct" : block.id;
    const fields = (this.v1 ? v1Signals[id] : undefined) ?? signals[id] ?? [];
    const published = fields.filter(([, path, , , reliability]) =>
      hasDiagnosticValue(reliableValue(this.live, path, reliability)));
    return (expert ? published : published.slice(0, overviewSize[id] ?? 4)).map(
      ([label, path, unit, digits, reliability]) => {
        const value = reliableValue(this.live, path, reliability);
        return { label: tr(label), path, reliability, value: display(unit === undefined ? value : num(value), this.unit(unit), digits) };
      },
    );
  }
  get feedforwardReason(): string {
    const reason = at(this.live, "analysis.feedforward.reason");
    if (reason === "ff_no_ext_temp") return tr("Aucune température extérieure reçue");

    if (reason === "no water sensor") return tr("Feedforward extérieur désactivé sur courbe de chauffe sans sonde d’eau");
    if (reason === "ff_none") return tr("Modèle A/B");
    return display(reason);
  }
  blocks(): ControlBlock[] {
    const v = this.live,
      bypass = this.bypass;
    const viaPI = this.route === "pi" ? tr("Voie SmartPI") : tr("Chemin non vérifié");
    const build = (
      id: string,
      title: string,
      path: string,
      unit: string,
      explanation: string,
      reasonPath: string,
      status?: string,
      bypassed = false,
    ): ControlBlock => ({
      id,
      title,
      path,
      value: display(num(at(v, path)), this.unit(unit), path === "model.a" ? 6 : 2),
      explanation,
      reason: (id === "ff" || id === "outdoor") && this.v1
        ? this.feedforwardReason
        : display(at(v, reasonPath)),
      reasonPath,
      bypassed,
      status:
        bypassed
          ? tr("Contourné")
          : num(at(v, path)) === null
          ? tr("Indisponible")
          : (status ?? tr("Publié")),
    });
    return [
      build(
        "setpoint",
        this.setpointTitle,
        setpointPath(this.diagnostic),
        " °C",
        this.v1 ? tr("Consigne utilisée par SmartPI.") : tr("Le façonnage agit sur la voie proportionnelle en régime Stable. La voie intégrale utilise la consigne brute, absente du contrat historique."),
        this.v1 ? "setpoint.boost_active" : "setpoint.trajectory_source",
      ),
      build(
        "temperature",
        tr("Température intérieure"),
        "temperature.indoor",
        " °C",
        tr("Mesure publiée par SmartPI, pas une prédiction du modèle."),
        "control.phase",
      ),
      build(
        "pi",
        tr("Régulateur PI"),
        "power.pi_percent",
        " %",
        this.v1 ? tr("P utilise l’erreur sur la température anticipée. I utilise l’erreur brute publiée.") : tr("P utilise une erreur de consigne filtrée ; I utilise une erreur brute signée par le mode HVAC. Le graphique d’écart filtré ne reconstruit pas cette intégrale."),
        "temperature.integral_mode",
        viaPI, bypass,
      ),
      build(
        "ff",
        "Feedforward",
        "power.ff_percent",
        " %",
        this.v1 ? tr("Le feedforward de maintien utilise le rapport B/A et l’écart entre la consigne et la température extérieure. SmartPI garde la dernière valeur extérieure reçue si la mesure manque. En chauffage, une courbe de chauffe sans sonde d’eau désactive le feedforward extérieur.") : this.legacyFeedforward ? tr("Entrées du feedforward : consigne brute, extérieur et modèle A/B ; corrections apprises et prédictives selon disponibilité. FF1 et FF2 sont combinés puis bornés ; FF3 modifie cette sortie avec une seconde borne, mais en bande morte le runtime retient FF final sans FF3. Ce n’est pas une somme libre de toutes les contributions.") : tr("Feedforward publié"),
        this.v1 ? "analysis.feedforward.reason" : "feedforward.ff3_status",
        viaPI, bypass,
      ),
      build(
        "command",
        this.directMode ?? tr("Commande demandée"),
        bypass ? "power.applied_percent" : "power.command_percent",
        " %",
        bypass
          ? this.v1 ? tr("SmartPI utilise une voie directe pour cette publication.") : tr("L’hystérésis ou la calibration utilise un chemin direct. PI + FF ne doit pas être relié à la commande appliquée dans ce régime.")
          : this.v1 ? tr("La commande publiée combine le PI et le feedforward avant les limites.") : tr("En voie PI : clamp(PI + FF retenu, 0, 1) en espace linéaire. FF retenu est power.ff_percent : en bande morte, SmartPI retient FF final sans FF3. Les valeurs sont publiées, sans recalcul."),
        bypass ? "control.phase" : "control.saturation_state",
        bypass ? tr("Voir sortie appliquée") : tr("Publié"),
      ),
      build(
        "limits",
        tr("Limitations et timing"),
        "power.limited_percent",
        " %",
        tr("La pente et le maximum précèdent les contraintes de timing ; une courbe de vanne peut ensuite changer l’espace de commande. Aucun motif n’est déduit d’un simple écart."),
        "analysis.control.forced_by_timing",
        viaPI, bypass,
      ),
      build(
        "applied",
        tr("Commande appliquée"),
        "power.applied_percent",
        " %",
        tr("Sortie publiée après les contraintes de sortie. Elle ne mesure ni énergie ni chaleur livrée ; le cycle en cours est publié séparément."),
        this.v1 ? "control.mode" : "feedforward.fftrim.command_ownership.reason",
      ),
      build(
        "model",
        this.v1 ? tr("Modèle A/B (1R1C)") : tr("Pièce et modèle A/B"),
        "model.a",
        " °C/min/u",
        tr("La pièce est un système physique. A/B ne sont que son modèle appris ; la confiance publiée ne constitue pas une validation physique indépendante."),
        "model.confidence",
      ),
      ...(this.v1 && num(at(v, "temperature.outdoor")) !== null ? [build(
        "outdoor",
        tr("Température extérieure"),
        "temperature.outdoor",
        " °C",
        tr("Température extérieure publiée par SmartPI pour la régulation."),
        "analysis.feedforward.reason",
      )] : []),
    ];
  }
  chain() {
    const v = this.live;
    return [
      ["PI", "power.pi_percent", false],
      ...(this.v1 ? [
        ["P", "power.p_percent", false],
        ["I", "power.i_percent", false],
        ["FF", "power.ff_percent", false],
      ] : [
      ["FF1", "analysis.feedforward.u_ff1", true],
      ["FF2", "analysis.feedforward.u_ff2", true],
      [tr("FF final"), "analysis.feedforward.u_ff_final", true],
      ["FF3", "analysis.feedforward.u_ff3", true],
      [tr("FF effectif"), "analysis.feedforward.u_ff_effective", true],
      ]),
      ["Hold", "power.hold_percent", false],
      [tr("Demandée"), "power.command_percent", false],
      [tr("Limitée"), "power.limited_percent", false],
      [tr("Appliquée"), "power.applied_percent", false],
    ].map(([label, path, ratio]) => {
      const n = num(at(v, path as string));
      return {
        label: label as string,
        path: path as string,
        value: n === null ? null : n * (ratio ? 100 : 1),
      };
    }).filter(row => row.value !== null);
  }
}
