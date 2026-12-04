# SmartPI Dashboard

[Documentation française](README.md) · [Changelog (French)](CHANGELOG.md) · [Marketplace preparation (French)](docs/MARKETPLACE.md)

A native Home Assistant sidebar panel for SmartPI diagnostics, learning progress,
Recorder charts and explicit temperature/preset selection.

## Compatibility and language

The panel supports SmartPI 1.0 and earlier releases that publish diagnostics
with `schema_version: 2` and both `live` and `history` blocks. The interface follows
your Home Assistant profile language. French and English are available. Other
languages use the English interface with their own regional formats.

With SmartPI 1.0, the panel shows the published setpoint, anticipated temperature,
P/I terms, response model and the states of the new calibration and learning
pulses. Hydronic heating and room model diagnostics appear when SmartPI publishes
them. The Thermal Twin, ETA and FF2/FF3 details remain available for publications
from earlier versions that include them.

## Preview

All screenshots use synthetic demonstration data. The following overview shows version 0.4.0.
Named presets, raw and filtered targets, and a proportional applied-command fill
remain distinct. The fill represents a control percentage, not measured watts.

![Thermostat presets, targets and applied commands](docs/images/thermostats.png)

[Dark mobile overview](docs/images/thermostats-mobile.png) · [Supervision and dated chart values](docs/images/supervision.png)

The published monitoring stage uses a compact summary with expandable details.
Active collection and degraded states keep their progress bars visible.

![Compact model monitoring](docs/images/surveillance-modele.png)

Timestamped historical replay and session room comparison remain available. [Methods and limits (French)](docs/MEASUREMENT_METHODS.md).

## Requirements

- Home Assistant **2026.11.0 or newer** and an administrator account.
- SmartPI already installed, with Diagnostics sensors exposing schema version 2,
  `live` and `history`. This dashboard does not replace your thermostat integration.
- Recorder is optional. Session observations remain separate from Recorder data.

## Installation

[![Open the repository in Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=gael1980&repository=smartpi-dashboard&category=integration)

Add `gael1980/smartpi-dashboard` as a custom **Integration** repository under
**Settings → Marketplace**, then download it. After installation, add
**SmartPI Dashboard** in **Settings → Devices & services → Add integration**.
Open the sidebar panel as an administrator. Updates to a loaded custom integration
require a Home Assistant restart.

Version 0.5.0 is distributed as a [GitHub release](https://github.com/gael1980/smartpi-dashboard/releases).
Marketplace can discover published updates for users who have installed this custom
repository. Discovery is periodic, not immediate. The repository is not included
in the default catalog. Home Assistant 2026.11.0 or newer is required.

For manual installation, build with `npm ci && npm run build` in `frontend/`
(Node.js 22+), copy the complete `custom_components/smartpi_dashboard/` folder into
Home Assistant's `config/custom_components/`, then restart. Keep the backend and
compiled frontend from the same version. Back up Home Assistant before updating.

## Behavior and local data

Selections are previews until **Apply**. Only the linked thermostat's temperature
or preset can be changed. Schedules remain managed by your existing scheduler;
there are no automatic PI adjustments or calibration actions.

With SmartPI 0.6, the thermal journey explains FF-led maintenance heating when supported by the
published signals. Recent, reliable Twin step outputs appear beside the command
with a dotted marker; unavailable ETA values have a brief explanation.

The Twin ETA is shown only when available, reliable and recent. It is a published
best-case estimate, not a guarantee of arrival time.

Comfort bookmarks, trials, receipts and Twin notebooks, including their background collection and storage API, have been removed. The explicit temperature/preset controls remain. Any existing Home Assistant notebook file is untouched and is no longer read or written.

Licensed under [MIT](LICENSE); bundled library notices are included in the component.
