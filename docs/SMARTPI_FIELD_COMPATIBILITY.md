# Inventaire des champs SmartPI du tableau de bord

Audit des tags officiels 0.6.7 et 1.0.0. Les deux utilisent l’enveloppe
`schema_version: 2`. Les chemins du direct ont été vérifiés contre les fixtures
de contrat et les builders des deux tags. Les chemins Recorder viennent de
leurs projections `diagnostic_history.py`. Le tableau couvre les références
SmartPI interprétées par le panneau, y compris les familles de chemins dynamiques,
et tous les champs Recorder publiés par ces deux releases. Le diagnostic JSON brut
permet d’examiner les autres champs du direct.

- **D** désigne `attributes.live`. **R** désigne `attributes.history` enregistré
  par défaut. Recorder peut aussi contenir le direct lorsque l’enregistrement de
  celui-ci est activé dans SmartPI.
- Un champ optionnel absent ou nul disparaît de sa fiche. Une fonction absente
  de la version, telle que le Twin en 1.0, n’a pas de volet vide.
- Une mesure essentielle manquante, un diagnostic indisponible ou des délais
  encore en attente gardent un état explicite. Zéro et `false` sont des valeurs.
  Les champs protégés par un drapeau de fiabilité ne sont affichés que si la
  publication sélectionnée porte ce drapeau à `true`.
- Une relecture utilise les champs Recorder puis, pour un champ absent seulement,
  le direct de la même publication. Un null explicite prévaut. La session et
  Recorder conservent leurs lacunes. La génération est déterminée par publication.
- La consigne active du thermostat, ses presets, sa température minimale et
  maximale, son pas, ses capacités et ses motifs de priorité restent des
  attributs de l’entité `climate` liée. Ils ne sont jamais repris de l’état
  actuel pour annoter une publication passée.

| Vue | Cas vérifiés |
| --- | --- |
| Cartes et trajet thermique | Consigne du thermostat, consigne filtrée 0.6, consigne de régulation 1.0 si distincte, mesure, commande, modes et presets, Twin et ETA 0.6, liaison ou fraîcheur manquante |
| Supervision et relecture | Direct, Recorder standard, Recorder enrichi, session, fenêtres mixtes après migration, valeurs nulles et zéros, thermostat indisponible |
| Synoptique et chaîne U | PI et FF, hystérésis, calibration, impulsions v1, coupure de chauffe, limites, saturation, cycle engagé et candidat, commande linéaire et ouverture de vanne |
| Apprentissage | Bootstrap, démarrage par impulsions, pause, compteurs, barres A/B et dates de changement observées en session, modèle non établi et confiance |
| Santé du modèle | A/B, délais de réponse, τ fiable, Twin 0.6, modèle de pièce expérimental v1, eau facultative |
| Diagnostics techniques et comparaison des pièces | Champs applicables, valeurs publiées et unités de la source, aucun champ moderne réinjecté dans un ancien point |

| Champ | 0.6.7 | 1.0.0 | Règle particulière |
| --- | --- | --- | --- |
| `analysis.control.anticipation_horizon_s` | — | D | Direct v1. Recorder le place sous `control.anticipation_horizon_s`. |
| `analysis.control.anticipation_horizon_source` | — | D |  |
| `analysis.control.aw_du` | D | D |  |
| `analysis.control.deadband_integral_percent` | — | D |  |
| `analysis.control.effective_dead_time_s` | — | D |  |
| `analysis.control.error_p` | D | D |  |
| `analysis.control.forced_by_timing` | D | D | Une valeur `false` reste visible. |
| `analysis.control.temperature_slope_h` | D | D |  |
| `analysis.deadtime` | D | D |  |
| `analysis.deadtime.cool_last_outcome` | D | D · refroid. |  |
| `analysis.deadtime.heat_last_outcome` | D | D · chauffe |  |
| `analysis.deadtime.state` | D | D |  |
| `analysis.deadtime.waiting_elapsed_s` | D | D |  |
| `analysis.feedforward.ff2_freeze_reason` | D | — |  |
| `analysis.feedforward.ff2_frozen` | D | — |  |
| `analysis.feedforward.reason` | D | D | La v1 distingue la température extérieure jamais reçue et la courbe de chauffe sans sonde d’eau. |
| `analysis.feedforward.u_ff1` | D | D |  |
| `analysis.feedforward.u_ff2` | D | — |  |
| `analysis.feedforward.u_ff3` | D | — |  |
| `analysis.feedforward.u_ff_effective` | D | D |  |
| `analysis.feedforward.u_ff_final` | D | D |  |
| `analysis.governance.kp_source` | D | D |  |
| `analysis.governance.last_decision_gains` | D | D |  |
| `analysis.learning.ff_warmup_cycles` | D | D |  |
| `analysis.learning.ff_warmup_ok_count` | D | D |  |
| `analysis.learning.response_lag.episodes` | D | — |  |
| `analysis.learning.response_lag.episodes_target` | D | — |  |
| `analysis.learning.response_lag.estimates` | D | — |  |
| `analysis.learning.response_lag.lag_s` | D | — |  |
| `analysis.learning.response_lag.last_reason` | D | — |  |
| `analysis.trajectory.braking_needed` | D | — |  |
| `analysis.trajectory.phase` | D | — |  |
| `analysis.twin` | D | — |  |
| `analysis.twin.eta_reason` | D | — |  |
| `analysis.twin.eta_s` | D | — |  |
| `analysis.twin.twin_T_hat` | D | — |  |
| `analysis.twin.twin_T_pred` | D | — |  |
| `analysis.twin.twin_T_steady` | D | — | Drapeaux de fiabilité du Twin et de l’équilibre, après initialisation. |
| `analysis.twin.twin_T_steady_reliable` | D | — |  |
| `analysis.twin.twin_innovation` | D | — |  |
| `analysis.twin.twin_model_reliable` | D | — |  |
| `analysis.twin.twin_perturbation_dTdt` | D | — |  |
| `analysis.twin.twin_rmse_30` | D | — |  |
| `analysis.twin.twin_setpoint_reachable` | D | — |  |
| `analysis.twin.twin_status` | D | — |  |
| `analysis.twin.twin_warming_up` | D | — |  |
| `autocalib.model_degraded` | D | — |  |
| `autocalib.state` | D | — |  |
| `calibration.automatic_status` | — | D |  |
| `calibration.heating_rate_decision` | — | D |  |
| `calibration.pulses_done` | — | D |  |
| `calibration.result` | — | D |  |
| `calibration.retry_count` | D | — |  |
| `calibration.state` | D | D + R |  |
| `control.anticipation_horizon_s` | — | R |  |
| `control.hysteresis_state` | D | D |  |
| `control.in_deadband` | D | D |  |
| `control.in_deadtime_window` | D | D |  |
| `control.in_near_band` | D | D |  |
| `control.ki` | D + R | D + R |  |
| `control.kp` | D + R | D + R |  |
| `control.mode` | D | D |  |
| `control.phase` | D | D + R |  |
| `control.saturation_state` | D | D |  |
| `control.ti_min` | D | D |  |
| `feedforward.ff3_status` | D | — |  |
| `feedforward.fftrim` | D | — |  |
| `feedforward.fftrim.command_ownership.reason` | D | — |  |
| `feedforward.fftrim.command_ownership.status` | D | — |  |
| `feedforward.fftrim.last_reject_reason` | D | — |  |
| `feedforward.fftrim.last_transaction` | D | — |  |
| `feedforward.fftrim.last_transaction.applied_i_transfer` | D | — |  |
| `feedforward.fftrim.last_transaction.applied_trim_delta` | D | — |  |
| `feedforward.fftrim.last_transaction.net_command_delta` | D | — |  |
| `feedforward.fftrim.last_transaction.observation_mode` | D | — |  |
| `feedforward.fftrim.last_transaction.quality` | D | — |  |
| `feedforward.fftrim.last_transaction.reason` | D | — |  |
| `feedforward.fftrim.last_transaction.requested_i_transfer` | D | — |  |
| `feedforward.fftrim.last_transaction.requested_trim_delta` | D | — |  |
| `feedforward.fftrim.last_transaction.state` | D | — |  |
| `feedforward.fftrim.last_transaction.stored_trim_delta` | D | — |  |
| `feedforward.fftrim.last_transaction.timestamp_utc` | D | — |  |
| `feedforward.fftrim.last_transaction.transferable_i_power` | D | — |  |
| `feedforward.fftrim.last_update_reason` | D | — |  |
| `feedforward.fftrim.observation_mode` | D | — |  |
| `feedforward.fftrim.periodic.last_reject_reason` | D | — |  |
| `feedforward.fftrim.periodic.state` | D | — |  |
| `feedforward.fftrim.stationary.last_reject_reason` | D | — |  |
| `feedforward.fftrim.stationary.state` | D | — |  |
| `feedforward.fftrim.transfer.reason` | D | — |  |
| `feedforward.fftrim.transfer.state` | D | — |  |
| `feedforward.source` | — | D + R | En v1, indique le modèle appris. Le motif d’activation ou de désactivation vient du bloc `analysis.feedforward`. |
| `feedforward.twin_status` | D | — |  |
| `governance.regime` | D | D + R |  |
| `governance.thermal_update_decision` | D | D |  |
| `governance.thermal_update_reason` | D | D |  |
| `learning.a_drift_state` | D | D |  |
| `learning.accepted_updates_a` | D | D |  |
| `learning.accepted_updates_b` | D | D |  |
| `learning.b_drift_state` | D | D |  |
| `learning.block_reason` | — | D + R | Motif présenté uniquement si SmartPI le publie. |
| `learning.bootstrap_status` | D | D |  |
| `learning.bootstrap_target_a` | D | D |  |
| `learning.bootstrap_target_b` | D | D |  |
| `learning.emea_samples_a` | D | D |  |
| `learning.emea_samples_b` | D | D |  |
| `learning.enabled` | D | D |  |
| `learning.history_target` | D | D |  |
| `learning.last_reason` | D | D + R |  |
| `learning.stage` | D | D + R |  |
| `learning.start.mode` | — | D |  |
| `learning.start.pulse` | — | D |  |
| `learning.start.pulses_done` | — | D |  |
| `model.a` | D + R | D + R |  |
| `model.a_stability_ratio` | D | D |  |
| `model.b` | D + R | D + R |  |
| `model.b_stability_ratio` | D | D |  |
| `model.confidence` | D | D |  |
| `model.dead_time_s` | — | D + R |  |
| `model.deadtime_cool_reliable` | D | D · refroid. |  |
| `model.deadtime_cool_s` | D | D · refroid. |  |
| `model.deadtime_heat_reliable` | D | D · chauffe |  |
| `model.deadtime_heat_s` | D | D · chauffe |  |
| `model.effective_dead_time_s` | — | R | Recorder v1. Le direct utilise `analysis.control.effective_dead_time_s`. |
| `model.response_confidence` | — | D |  |
| `model.response_source` | — | D |  |
| `model.response_time_constant_s` | — | D + R |  |
| `model.tau_min` | D | D | Interprété uniquement avec `model.tau_reliable=true`. |
| `model.tau_reliable` | D | D |  |
| `power.applied_percent` | D + R | D + R |  |
| `power.command_percent` | D + R | D + R |  |
| `power.current_cycle_percent` | D | D |  |
| `power.ff_percent` | D + R | D + R |  |
| `power.hold_percent` | D | D |  |
| `power.i_percent` | — | D + R | Part I publiée. Zéro conservé. |
| `power.limited_percent` | D | D |  |
| `power.linear_current_cycle_percent` | D | D |  |
| `power.linear_next_cycle_percent` | D | D |  |
| `power.next_cycle_percent` | D | D |  |
| `power.p_percent` | — | D + R | Part P publiée. Zéro conservé. |
| `power.pi_percent` | D + R | D + R |  |
| `power.valve_linearization_enabled` | D | D |  |
| `room_model.a` | — | D + R |  |
| `room_model.b_eq` | — | D + R |  |
| `room_model.forecast_error_12h_c` | — | R |  |
| `room_model.forecast_error_1h_c` | — | R |  |
| `room_model.forecast_error_c.12h` | — | D |  |
| `room_model.forecast_error_c.1h` | — | D |  |
| `room_model.status` | — | D |  |
| `room_model.tracking` | — | D |  |
| `setpoint.boost_active` | D | D |  |
| `setpoint.filtered_setpoint` | D + R | — | Consigne filtrée 0.6 utilisée comme référence historique. |
| `setpoint.trajectory_active` | D | — |  |
| `setpoint.trajectory_source` | D | — |  |
| `temperature.anticipated` | — | D + R | Entrée de l’erreur P en v1. |
| `temperature.error` | D | D |  |
| `temperature.indoor` | D + R | D + R |  |
| `temperature.integral_error` | D + R | D + R |  |
| `temperature.integral_guard_source` | — | — | Signal facultatif de certaines publications antérieures. Absent des contrats des deux releases vérifiées. |
| `temperature.integral_hold_mode` | D | D |  |
| `temperature.integral_hold_source` | D | D |  |
| `temperature.integral_mode` | D | D + R |  |
| `temperature.outdoor` | D | D + R |  |
| `temperature.setpoint` | — | D + R | Consigne de la régulation v1. |
| `water.heat_output_factor` | — | D + R |  |
| `water.mode` | — | D | Volet masqué si le mode vaut `off`. |
| `water.water_temperature` | — | D + R |  |
| `water.water_too_cold` | — | D |  |

## Sources

- [Contrat du direct 0.6.7](https://github.com/KipK/vtherm_smartpi/blob/0.6.7/tests/fixtures/published_diagnostics_paths.json) et [projection Recorder 0.6.7](https://github.com/KipK/vtherm_smartpi/blob/0.6.7/custom_components/vtherm_smartpi/smartpi/diagnostic_history.py).
- [Contrat du direct 1.0.0](https://github.com/KipK/vtherm_smartpi/blob/1.0.0/tests/fixtures/published_diagnostics_paths.json) et [projection Recorder 1.0.0](https://github.com/KipK/vtherm_smartpi/blob/1.0.0/custom_components/vtherm_smartpi/smartpi/diagnostic_history.py).
