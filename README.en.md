# SmartPI Dashboard

A native Home Assistant sidebar panel for monitoring each SmartPI thermostat, inspecting published diagnostics and following model learning.

[Guide français](README.md) · [Latest release and installation ZIP](https://github.com/gael1980/smartpi-dashboard/releases/latest) · [Changelog](CHANGELOG.md)

## Compatibility

- **Home Assistant 2026.11.0 or later** and an administrator account to open the panel.
- SmartPI **1.1 and 1.0.x**, plus older releases that publish Diagnostics schema 2 with `live` and `history` blocks.
- French and English follow the Home Assistant profile language. Other languages use the English interface with the profile’s regional formats.
- Recorder is optional. If history is unavailable, the panel offers observations from the current session.

With SmartPI 1.0, the panel displays the published setpoint, anticipated temperature, P/I terms, outdoor feedforward, emitter response and pulse calibration when available. Filtered setpoint, FF2/FF3 and Thermal Twin details remain available for older publications that contain them.

With SmartPI 1.1, the overview displays the published learning step, progress, current activity and what learning is waiting for. The learning details show the retained A/B measurements.

## Views

| View | What it shows |
| --- | --- |
| **All rooms** | Temperature, SmartPI setpoint, signed deviation, applied command, phase or reason, and report age. Charts of the last hour share a scale for rooms with the same unit. |
| **Supervision** | Temperature, setpoint, deviation and command. The state timeline opens individual reports. The **Deadband** section shows the published state and heating near-band thresholds when available in the same observation. |
| **Live regulation** | Control diagram, command chain, PI and feedforward contributions. The requested and applied outputs can be compared over the selected history window. Command output is a percentage. |
| **Model health** | A/B coefficients, response delays and published confidence. The experimental room model is compared with an unchanged-temperature baseline at 1 h, 2 h, 6 h and 12 h, with the published number of checks. |
| **Learning** | Retained A and B measurements and their published capacity, usually 31 per coefficient. Dates under the bars refer to counter changes observed during the current session. The quiet-period count and latest period appear when SmartPI publishes them. |

The header lets you switch rooms without scrolling to the top. On wide screens the summary uses a single SmartPI report. The active thermostat target remains visible in the thermal journey.

In **Supervision**, choose one of eight intervals to filter the deviation distribution. Availability compares valid pairs with received reports. The outdoor temperature and applied command scatterplot opens each displayed report for inspection. Both values come from the same report. A history window spanning a migration distinguishes the two setpoint references.

## Data sources

The panel uses SmartPI diagnostics published in Home Assistant. `attributes.live` contains the current report, and `attributes.history` provides the fields read through the official Recorder command. Session observations and Recorder history stay separate. Dotted links mark Recorder publications more than 10 and up to 30 minutes apart. **Data quality** counts missing values per series and lets you zoom to the longest interval.

**The dashboard does not read or modify internal `.storage` files.** Showing the exact date range of retained B measurements and the full quiet-period history requires SmartPI to publish those values.

Temperature and preset changes require an explicit click on **Apply** and target only the thermostat linked to the diagnostics. SmartPI manages regulation and calibration. Home Assistant or your existing scheduler manages schedules.

[Chart sources and limitations](VISUAL_DIAGNOSTICS.md) · [Measurement methods](docs/MEASUREMENT_METHODS.md)

## Preview

These screenshots show earlier versions with synthetic data.

![Thermostat tiles and applied commands](docs/images/thermostats.png)

[Mobile preview](docs/images/thermostats-mobile.png) · [Supervision](docs/images/supervision.png) · [Control diagram](docs/images/regulation-boucle.png)

## Installation

[![Open the repository in Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=gael1980&repository=smartpi-dashboard&category=integration)

Add `gael1980/smartpi-dashboard` as a custom **Integration** repository under **Settings → Marketplace**, then download it. Marketplace checks periodically for published updates.

For a **manual installation**, download `smartpi_dashboard.zip` from the [latest release](https://github.com/gael1980/smartpi-dashboard/releases/latest) and extract the `smartpi_dashboard` folder into `config/custom_components/`.

Restart Home Assistant after installing or updating. On first installation, add **SmartPI Dashboard** under **Settings → Devices & services → Add integration**, then open the sidebar panel. Back up Home Assistant before updating.

[Build and validation instructions](README.md#développement) · [MIT license](LICENSE) · [Bundled library notices](custom_components/smartpi_dashboard/frontend/THIRD_PARTY_NOTICES.md)
