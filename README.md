# Hospital Digital Twin

A real-time hospital operations simulator built with TypeScript and Phaser 3. Models patients, staff, rooms, medical devices, and clinical workflows in a medium-sized hospital — then lets you throw cyber threats at it and watch what happens.

![TypeScript](https://img.shields.io/badge/TypeScript-5.4-blue)
![Phaser](https://img.shields.io/badge/Phaser-3.80-purple)
![Tests](https://img.shields.io/badge/tests-336%20passing-green)

## What It Does

Patients arrive following realistic daily patterns, get triaged, examined, tested, treated, and discharged through a 14-step clinical workflow. Staff work shifts. Devices generate telemetry. Rooms fill up and free up. Everything runs on a game clock you can pause or fast-forward to 60x speed.

Then you activate a cyber threat — ransomware encrypts the lab, someone hacks the infusion pumps, a CT scanner goes dark — and the simulation shows the cascading impact: patients waiting longer, ambulances diverted, staff switching to manual fallback procedures, after-action reports scoring your response.

### Key Features

- **14-step patient workflow** — check-in, triage, exam, lab orders, imaging, pharmacy, treatment, discharge, and more
- **19 named staff** on rotating shifts — 8 doctors, 6 nurses, 2 receptionists, 3 technicians
- **20 medical devices** with live telemetry — CT scanner, X-ray, infusion pumps, patient monitors, ventilators, lab analyzers
- **8 cyber threat scenarios** — ransomware, device compromise, lateral movement, network segmentation failure, and more
- **Hospital network model** — VLAN segments, flat vs segmented modes, EHR system with module-level degradation
- **Downtime fallback procedures** — bedside ultrasound, point-of-care testing, manual pharmacy when systems go down
- **Tabletop exercises** — scripted incident response scenarios with decision points and branching outcomes
- **After-action reports** — automated impact scoring (LWBS, medivac, diversions, device downtime)
- **External device broker** — connect real or simulated medical devices via WebSocket

## Quick Start

```bash
yarn install
yarn dev        # Opens browser at localhost:5173
```

Click rooms and people to inspect them. Use the speed controls to fast-forward. Open the Threats tab in the side panel to trigger cyber scenarios or start a tabletop exercise.

## Commands

| Command | Purpose |
|---------|---------|
| `yarn dev` | Start dev server (auto-opens browser) |
| `yarn build` | TypeScript check + production build |
| `yarn test` | Run all 336 tests |
| `yarn test:watch` | Tests in watch mode |
| `yarn broker` | Start WebSocket device broker (port 3001) |
| `yarn broker:pump` | Start example pump device client |

## Architecture

Simulation and rendering are fully decoupled. Everything in `src/simulation/` runs without Phaser. Everything in `src/rendering/` is pure visualization.

```
src/
├── config/              # Hospital layout, game settings, simulation tuning
├── simulation/
│   ├── SimulationEngine.ts    # Main orchestrator
│   ├── GameClock.ts           # Real-to-game time at configurable speed
│   ├── EventBus.ts            # Pub/sub for loose coupling
│   ├── Scheduler.ts           # 14-step patient workflow pipeline
│   ├── Pathfinder.ts          # A* grid pathfinding (EasyStar.js)
│   ├── entities/              # Patient, Doctor, Nurse, Receptionist, Technician
│   ├── devices/               # MedicalDevice, telemetry, device broker
│   ├── medical/               # Complaints, diagnoses, test definitions, orders
│   ├── network/               # VLAN segments, EHR system
│   ├── cyber/                 # Threat scenarios, after-action reports
│   ├── downtime/              # Fallback procedure management
│   ├── exercise/              # Tabletop exercise runner
│   └── state/                 # Generic state machine
├── rendering/
│   ├── scenes/                # Boot, Hospital, UI scenes
│   ├── sprites/               # Entity sprites, network overlays
│   ├── effects/               # Cyber wipe effects
│   └── ui/                    # Clock, panels, overlays, graphs
backend/
├── server.ts                  # WebSocket device broker
└── example-pump-client.ts     # Template for device translators
tools/
└── device-panel.html          # Multi-device simulator (6 device types)
tests/
└── simulation/                # 336 tests covering simulation logic
```

## Device Broker

Connect external device simulators (or real device translators) via WebSocket:

```bash
yarn broker                      # Start broker on port 3001
open tools/device-panel.html     # Multi-device simulator panel
```

The device panel provides independent tabs for CT, X-Ray, Pump, Monitor, Ventilator, and Lab devices — each with device-specific controls, alarms, and live telemetry streaming.

### Writing a Device Translator

1. Connect via WebSocket to `ws://localhost:3001`
2. Send `{ type: "hello", deviceId: "pump-1", deviceType: "infusion_pump", label: "ICU Pump", roomId: "icu-1" }`
3. Send periodic `{ type: "snapshot", deviceId, timestamp, telemetry, alarms, isOnline }` messages
4. The simulation auto-matches devices by ID or by `deviceType` + `roomId`

See `backend/example-pump-client.ts` for a complete example.

## Cyber Scenarios

| Scenario | Duration | Impact |
|----------|----------|--------|
| Ransomware Attack | 17 days | Lab/imaging/ICU/pharmacy encrypted, ambulance diversion |
| CT Scanner Offline | 5 days | Imaging firmware compromised |
| Infusion Pump Hack | 10 days | All pumps compromised, manual medication |
| Monitor Network Down | 3 days | Patient monitoring severed in OR/ICU |
| Lab Systems Encrypted | 12 days | Lab 4x slower, pharmacy 2x slower |
| VPN Gateway Compromised | 12 hours | Admin networks degraded, CPOE slowdown |
| Lateral Movement | 2 days | Silent compromise spreading through clinical networks |
| Segmentation Failure | 24 hours | VLAN boundaries collapsed, lab/imaging offline |

## Tech Stack

- **TypeScript** — strict mode, path aliases (`@simulation/*`, `@rendering/*`, `@config/*`)
- **Phaser 3** — rendering only, procedurally generated textures (no external assets)
- **EasyStar.js** — A* pathfinding on the hospital tile grid
- **Vite** — dev server and production builds
- **Vitest** — test runner with 336 simulation-only tests
