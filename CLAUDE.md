# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Hospital Digital Twin Simulator — a TypeScript/Phaser 3 web-based simulation that models a medium-sized hospital's operations in real-time: patients, staff, rooms, medical devices, and clinical workflows.

## Commands

| Command | Purpose |
|---------|---------|
| `yarn dev` | Start Vite dev server (auto-opens browser) |
| `yarn build` | TypeScript check + Vite production build |
| `yarn test` | Run all tests once (Vitest) |
| `yarn test:watch` | Run tests in watch mode |
| `yarn preview` | Preview production build |

Run a single test file:
```
npx vitest run tests/simulation/Patient.test.ts
```

## Path Aliases

Configured in both tsconfig.json and vite/vitest configs:
- `@simulation/*` → `src/simulation/*`
- `@rendering/*` → `src/rendering/*`
- `@config/*` → `src/config/*`

## Architecture

**Simulation and rendering are fully decoupled.** The `src/simulation/` directory contains all game logic with no Phaser dependencies. The `src/rendering/` directory handles all Phaser-specific visualization.

### Simulation Engine (`src/simulation/`)

- **SimulationEngine** — main orchestrator, owns the update loop
- **GameClock** — converts real time to game time at configurable speeds (pause/1x/10x/60x)
- **EventBus** — pub/sub system for loose coupling between components
- **Scheduler** — 14-step patient workflow pipeline (check-in → triage → exam → orders → lab → results → pharmacy → treatment → discharge → cleanup)
- **Pathfinder** — async promise-based wrapper around EasyStar.js for grid pathfinding

### Entity Model

```
Entity (base: id, position)
  └── Person<S extends string> (generic over state enum, has StateMachine + pathfinding)
        ├── Patient (20 state transitions: Arriving → ... → Discharged)
        ├── Doctor (7 states: Idle, Examining, etc.)
        ├── Nurse / Receptionist / Technician
  └── MedicalDevice
```

All entities use a generic **StateMachine** (`src/simulation/state/StateMachine.ts`) with onEnter/onUpdate/onExit hooks.

### Hospital Structure

- **HospitalMap** — 30×20 tile grid with walkability data
- **RoomManager** — tracks room availability and assignments
- 18 rooms defined in `src/config/HospitalLayout.ts` with exact tile coordinates and capacities

### Rendering (`src/rendering/`)

- **BootScene** — procedurally generates all textures (no external asset files)
- **HospitalScene** — main game scene, renders map and entities
- **UIScene** — overlay UI (clock, info panels, people list)
- Sprites are interactive (click to select) with camera pan/zoom controls

### Configuration (`src/config/`)

- **GameConfig.ts** — Phaser settings (1280×800, 32px tiles, pixel art mode)
- **HospitalLayout.ts** — room definitions, map dimensions, hallway rows, entrance
- **SimulationConfig.ts** — staff counts, device inventory, patient arrival rates, shift schedules

### Medical Domain (`src/simulation/medical/`)

- **MedicalData.ts** — 10 complaint types, diagnoses, and 5 test types (blood_work, xray, ct_scan, urinalysis, ecg)
- **Order.ts** — medical test orders with status lifecycle

## Device Broker & External Tools

| Command | Purpose |
|---------|---------|
| `yarn broker` | Start WebSocket broker on port 3001 |
| `yarn broker:pump` | Start example pump device client |
| `open tools/device-panel.html` | Multi-device simulator panel (connects to broker) |

Broker clients send `hello`/`snapshot`/`bye` messages. The simulation auto-registers adapters by matching `deviceType` + `roomId` to simulation devices.

## Testing

Tests live in `tests/simulation/` and cover simulation logic only (no rendering tests). Uses Vitest with Chai-style assertions. Key test files: Scheduler, Workflow, WorkflowTiming, Patient state transitions, StateMachine, RoomManager.

## Architecture Decisions

### Design Philosophy: Real-World Modeling via OOP

This simulation models a physical hospital. Design choices favor **real-world correspondence** — if something is a distinct thing in a hospital, it should be a distinct object (or at minimum carry its own identity) in the simulation.

### Entity IDs Are Type-Prefixed

Device IDs use a **has-a prefix** passed via `SimulationConfig.DevicePlacement.idPrefix` into `MedicalDevice`:

| Prefix | Devices | Example IDs |
|--------|---------|-------------|
| `ct` | CT Scanner | `ct-1` |
| `xray` | X-Ray | `xray-1` |
| `pump` | Infusion Pumps | `pump-1` through `pump-6` |
| `monitor` | Patient Monitors | `monitor-1` through `monitor-6` |
| `vent` | Ventilators | `vent-1`, `vent-2` |
| `lab` | Lab Analyzers | `lab-1` through `lab-4` |

People use auto-incrementing global IDs: `patient-1`, `doctor-1`, `nurse-1`, etc.

**Rationale**: Deterministic, human-readable IDs make debugging easier and allow external device clients (broker adapters) to use predictable IDs. The prefix lives in the config (not a lookup table) so adding a new device type only requires a new config entry.

### What's OOP, What's Data-Driven, and Why

| Layer | Pattern | Rationale |
|-------|---------|-----------|
| **Entity hierarchy** | OOP inheritance (`Person<S>` → Patient/Doctor/Nurse) | People have distinct behaviors, state machines, and interactions — inheritance captures the is-a relationship cleanly |
| **State machines** | Generic `StateMachine<S, C>` with callback configs | Reusable across all entity types; `Person.MOVE`, `Person.TIMED`, `Person.IDLE` are shared configs |
| **Medical domain** | Data-driven (`COMPLAINTS`, `DIAGNOSES`, `TEST_DEFS`) | Medical knowledge is declarative reference data, not behavior — tables are the right model |
| **Device telemetry** | Discriminated union types + procedural tick functions | Telemetry schemas are data; simulation logic uses switch on `deviceType`. Future: Strategy pattern per device type |
| **Device identity** | Has-a `idPrefix` on `MedicalDevice` | Devices don't have subclasses (behavior is uniform), but each carries its own type slug for deterministic IDs |
| **Network/EHR** | Object instances (`HospitalNetwork`, `EHRSystem`) | State machines with clear ownership; `CyberThreatManager` writes, `Scheduler` reads multipliers |
| **Configuration** | Exported constants and interfaces | Declarative hospital layout — room definitions, staff counts, device placements, arrival rates |

### Known Evolution Points

These are areas where stronger OOP would help as complexity grows:

1. **Telemetry Strategy Pattern** — `TelemetrySimulator.ts` has 5-case switches in `createInitialTelemetry()` and `tickTelemetry()`. If device-specific behavior diverges further, extract into per-type strategy classes.

2. **Scheduler Decomposition** — The 14-step `update()` pipeline is a sequential orchestrator. If new workflow stages are needed, consider extracting each step into a `WorkflowStage` interface.

3. **Order Lifecycle** — Order state transitions (Ordered → InProgress → Completed → Reviewed) are managed by Scheduler. Could be extracted into an `OrderService` if order logic grows.

These are acceptable as-is for current complexity but flagged for when they become pain points.
