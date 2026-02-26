# Device Integration Guide

How to connect external device simulators, hardware bridges, and protocol translators to the Hospital Digital Twin.

---

## Contents

1. [Architecture overview](#1-architecture-overview)
2. [How device IDs work](#2-how-device-ids-work)
3. [Writing a device client — the minimum](#3-writing-a-device-client--the-minimum)
4. [Broker protocol reference](#4-broker-protocol-reference)
5. [Telemetry schema reference](#5-telemetry-schema-reference)
6. [Alarm codes](#6-alarm-codes)
7. [Protocol translator examples](#7-protocol-translator-examples)
   - [REST / FHIR polling](#71-rest--fhir-polling)
   - [HL7 v2 MLLP](#72-hl7-v2-mllp)
   - [MQTT](#73-mqtt)
   - [Serial / COM port](#74-serial--com-port)
8. [Adding a new device type to the simulation](#8-adding-a-new-device-type-to-the-simulation)
9. [Testing a translator](#9-testing-a-translator)
10. [CTF / cyber attack integration](#10-ctf--cyber-attack-integration)

---

## 1. Architecture overview

```
Real Device / Simulator
        │ any protocol (HL7, FHIR, MQTT, serial, REST...)
        ▼
  Device Client (your translator — Node/Python/Go/anything)
        │ WebSocket JSON  →  ws://localhost:3001
        ▼
  Broker (backend/server.ts)
        │ WebSocket JSON  →  browser auto-subscribes
        ▼
  BrokerConnection (browser singleton)
        │
  WebSocketDeviceAdapter  ←→  MedicalDevice.telemetry
        │
  SidePanel device detail + EntityInfoPanel inline display
```

The broker is **protocol-agnostic** — it forwards snapshot payloads verbatim. Your translator is responsible for:
- Connecting to the real device / simulator
- Parsing the device's native protocol
- Mapping it to the snapshot JSON shape
- Pushing to the broker over WebSocket

The simulation continues running its own `TelemetrySimulator` tick for any device that has **no active adapter**. When an adapter is registered, its snapshots override the simulated values.

---

## 2. How device IDs work

Device IDs are runtime-generated strings in the format `device-N` where N is a global counter shared across all entity types. **They are predictable but fragile** — if you add or remove staff entries in `src/config/SimulationConfig.ts`, all device IDs shift.

### Finding the current IDs

**Option A — browser console** (easiest during development):
```
1. yarn dev
2. Open http://localhost:5173 in Chrome
3. Open DevTools → Console
4. Type: sim.getAllDevices()
```
This returns an array of `{ id, label, type, state, roomId }` for every device.

**Option B — broker HTTP endpoint** (after at least one device client has connected):
```
GET http://localhost:3001/devices
```
Lists all devices currently registered through the broker.

### Current default ID table

Based on the default staff + device configuration in `src/config/SimulationConfig.ts`:

| ID         | Label       | Type           | Room    |
|------------|-------------|----------------|---------|
| device-20  | Analyzer 1  | LabAnalyzer    | lab     |
| device-21  | Analyzer 2  | LabAnalyzer    | lab     |
| device-22  | Analyzer 3  | LabAnalyzer    | lab     |
| device-23  | Analyzer 4  | LabAnalyzer    | lab     |
| device-24  | X-Ray       | ImagingMachine | imaging |
| device-25  | CT Scanner  | ImagingMachine | imaging |
| device-26  | Pump A      | InfusionPump   | er-1    |
| device-27  | Pump B      | InfusionPump   | er-2    |
| device-28  | Pump C      | InfusionPump   | er-3    |
| device-29  | Pump D      | InfusionPump   | er-4    |
| device-30  | ICU Pump 1  | InfusionPump   | icu-1   |
| device-31  | ICU Pump 2  | InfusionPump   | icu-3   |
| device-32  | Monitor A   | Monitor        | icu-1   |
| device-33  | Monitor B   | Monitor        | icu-2   |
| device-34  | Monitor C   | Monitor        | icu-3   |
| device-35  | Monitor D   | Monitor        | icu-4   |
| device-36  | Vent 1      | Ventilator     | icu-1   |
| device-37  | Vent 2      | Ventilator     | icu-3   |
| device-38  | OR Mon 1    | Monitor        | or-1    |
| device-39  | OR Mon 2    | Monitor        | or-2    |

> **If this table is out of date**, run the browser console method above to get the live mapping.

### Matching rule

The broker matches by `deviceId` string equality. Your translator must use the exact ID from the table above. If the ID doesn't match any simulation device, the snapshot is silently ignored — the broker still receives it, it just doesn't affect the simulation.

---

## 3. Writing a device client — the minimum

A device client is any process that:
1. Connects to `ws://localhost:3001`
2. Sends a `hello` message once to register
3. Sends `snapshot` messages continuously with telemetry data
4. Sends `bye` on shutdown (optional but polite)

The `backend/example-pump-client.ts` is a working reference. Here is the minimal skeleton in TypeScript:

```typescript
import { WebSocket } from 'ws';

const ws = new WebSocket('ws://localhost:3001');

ws.on('open', () => {
  // 1. Register
  ws.send(JSON.stringify({
    type:       'hello',
    deviceId:   'device-26',        // must match the sim — see section 2
    deviceType: 'InfusionPump',     // informational, for broker /devices endpoint
    label:      'Pump A',
    roomId:     'er-1',
  }));

  // 2. Push telemetry every second
  setInterval(() => {
    ws.send(JSON.stringify({
      type:      'snapshot',
      deviceId:  'device-26',
      timestamp: Date.now(),
      isOnline:  true,
      alarms:    [],                // AlarmCode[] — see section 6
      telemetry: {
        deviceType:      'InfusionPump',
        drugName:        'Dopamine',
        concentration:   '400 mg/250 mL',
        rateMLperHr:     52.3,
        vtbi:            250,
        volumeInfused:   87.1,
        alarmsSupressed: false,
        isCompromised:   false,
      },
    }));
  }, 1000);
});

// 3. Graceful shutdown
process.on('SIGINT', () => {
  ws.send(JSON.stringify({ type: 'bye', deviceId: 'device-26' }));
  ws.close();
  process.exit(0);
});

ws.on('error', (err) => console.error(err.message));
ws.on('close', () => setTimeout(() => connect(), 3000)); // reconnect
```

**Key rules:**
- Send `hello` once per connection. If you reconnect, send it again.
- `telemetry` is a **partial** object — you only need to include fields you have data for. The simulator fills in the rest.
- `isOnline: false` causes the simulation to transition the device to `Broken` state.
- Push rate: 1 Hz is sufficient. The sim runs at 1–60x game speed so faster pushes don't help. Do not push faster than 10 Hz.

---

## 4. Broker protocol reference

All messages are JSON over WebSocket. The broker listens on port `3001` by default; set `BROKER_PORT` env to change it.

### Device client → broker

#### `hello` — register a device

```json
{
  "type":       "hello",
  "deviceId":   "device-26",
  "deviceType": "InfusionPump",
  "label":      "Pump A",
  "roomId":     "er-1"
}
```

| Field        | Required | Notes |
|--------------|----------|-------|
| `deviceId`   | yes      | Must match a sim device ID |
| `deviceType` | yes      | Used in broker's `/devices` endpoint only |
| `label`      | yes      | Human-readable name for logging |
| `roomId`     | no       | Informational |

Send once on connect. Re-send after reconnect.

---

#### `snapshot` — push telemetry

```json
{
  "type":      "snapshot",
  "deviceId":  "device-26",
  "timestamp": 1735000000000,
  "isOnline":  true,
  "alarms":    ["near-empty"],
  "telemetry": { ... }
}
```

| Field       | Required | Notes |
|-------------|----------|-------|
| `deviceId`  | yes      | Same as hello |
| `timestamp` | yes      | Unix ms (`Date.now()`) |
| `isOnline`  | yes      | `false` → device transitions to `Broken` |
| `alarms`    | yes      | Array of `AlarmCode` strings (can be empty) |
| `telemetry` | yes      | Partial telemetry object — see section 5 |

---

#### `bye` — graceful disconnect

```json
{ "type": "bye", "deviceId": "device-26" }
```

Optional. If omitted the broker detects the connection close and broadcasts `device:offline` anyway.

---

### Browser → broker

The browser handles this automatically via `BrokerConnection`. Documented here for debugging.

#### `subscribe` — start receiving updates

```json
{ "type": "subscribe" }
```

Send once. Broker responds with a full `registry` then streams all subsequent `snapshot` messages.

#### `ping` — keepalive

```json
{ "type": "ping" }
```

Broker replies with `{ "type": "pong" }`.

---

### Broker → browser

#### `registry` — full device list on subscribe

```json
{
  "type": "registry",
  "devices": [
    { "deviceId": "device-26", "deviceType": "InfusionPump", "label": "Pump A", "roomId": "er-1" }
  ]
}
```

Sent once immediately after the browser sends `subscribe`. Contains all devices currently registered.

#### `snapshot` — forwarded verbatim from device client

Same shape as the device client's `snapshot` message.

#### `device:online` / `device:offline`

```json
{ "type": "device:online",  "deviceId": "device-26", "deviceType": "InfusionPump", "label": "Pump A", "roomId": "er-1" }
{ "type": "device:offline", "deviceId": "device-26" }
```

Sent when a device client connects or disconnects.

---

### HTTP endpoints

| Method | Path       | Response |
|--------|------------|---------|
| `GET`  | `/health`  | `{ ok, devices, browsers, uptime }` |
| `GET`  | `/devices` | Array of `DeviceInfo` with connection stats |

---

## 5. Telemetry schema reference

The `telemetry` field in a snapshot is a **partial** object. You only need to include fields you have real data for — the simulation's `TelemetrySimulator` continues generating realistic values for any field you omit.

All telemetry types include `alarmsSupressed` and `isCompromised`. **Do not set these from a device client** — they are controlled exclusively by `CyberThreatManager`.

---

### InfusionPump

```typescript
{
  deviceType:    'InfusionPump',   // required discriminator
  drugName:      string,           // e.g. "Dopamine", "Heparin", "Normal Saline"
  concentration: string,           // e.g. "400 mg/250 mL"
  rateMLperHr:   number,           // delivery rate — clinical range: 1–500 mL/hr
  vtbi:          number,           // volume to be infused (mL) — typically 50–1000
  volumeInfused: number,           // mL delivered this session — 0 to vtbi
}
```

Common alarms: `occlusion`, `air-in-line`, `near-empty`, `rate-change`

**Minimum useful snapshot:** `rateMLperHr` + `volumeInfused`. Everything else defaults gracefully.

---

### Monitor

```typescript
{
  deviceType:    'Monitor',        // required discriminator
  heartRate:     number,           // bpm — normal: 60–100
  spo2:          number,           // % — alarm threshold: <92
  nibpSystolic:  number,           // mmHg — alarm threshold: >180
  nibpDiastolic: number,           // mmHg — normal: 60–90
  respRate:      number,           // breaths/min — normal: 12–20
  tempCelsius:   number,           // normal: 36.5–37.5
}
```

Common alarms: `hr-high` (>130), `hr-low` (<50), `spo2-low` (<92), `bp-high` (systolic >180)

**Minimum useful snapshot:** `heartRate` + `spo2`. The panel displays these most prominently.

---

### Ventilator

```typescript
{
  deviceType:          'Ventilator',            // required discriminator
  mode:                'AC' | 'SIMV' | 'PSV' | 'CPAP',
  tidalVolumeMl:       number,                  // mL — typical: 400–600
  peepCmH2O:           number,                  // cmH₂O — typical: 5–10
  fiO2Pct:             number,                  // % — range: 21–100
  setRespRate:         number,                  // breaths/min — typical: 12–18
  peakPressureCmH2O:   number,                  // cmH₂O — alarm threshold: >40
  minuteVentilationL:  number,                  // L/min — derived: TV × RR / 1000
}
```

Common alarms: `high-pressure` (>40 cmH₂O), `low-volume` (<350 mL), `disconnect`

**Minimum useful snapshot:** `tidalVolumeMl` + `peepCmH2O` + `fiO2Pct`.

---

### ImagingMachine

```typescript
{
  deviceType:              'ImagingMachine',                          // required discriminator
  subType:                 'xray' | 'ct_scan',
  kvp:                     number,                                    // kVp — range: 80–140
  protocol:                string,                                    // e.g. "Chest PA", "Abdomen CT"
  scanStatus:              'idle' | 'positioning' | 'scanning' | 'processing',
  radiationDoseMgy:        number,                                    // mGy — alarm threshold: >8
  lastCalibrationMinutes:  number,                                    // sim-minutes since last cal — alarm: >240
}
```

Common alarms: `calibration-due` (>240 min), `high-dose` (>8 mGy)

---

### LabAnalyzer

```typescript
{
  deviceType:             'LabAnalyzer',                        // required discriminator
  reagentLevelPct:        number,                               // 0–100 — alarm threshold: <15
  samplesQueued:          number,                               // integer
  samplesProcessed:       number,                               // cumulative integer
  lastCalibrationMinutes: number,                               // alarm threshold: >360
  runStatus:              'idle' | 'running' | 'error',
}
```

Common alarms: `reagent-low` (<15%), `calibration-due` (>360 min), `error`

---

## 6. Alarm codes

Alarms are strings from this union type. Include relevant codes in the `alarms` array on each snapshot. The simulation displays them in the device detail panel unless `alarmsSupressed` is set by a cyber threat.

| Code              | Device type(s)  | Meaning |
|-------------------|-----------------|---------|
| `occlusion`       | InfusionPump    | Flow path blocked |
| `air-in-line`     | InfusionPump    | Air detected in tubing |
| `near-empty`      | InfusionPump    | < 20 mL remaining |
| `rate-change`     | InfusionPump    | Rate changed outside expected range |
| `hr-high`         | Monitor         | Heart rate > 130 bpm |
| `hr-low`          | Monitor         | Heart rate < 50 bpm |
| `spo2-low`        | Monitor         | SpO₂ < 92% |
| `bp-high`         | Monitor         | Systolic NIBP > 180 mmHg |
| `high-pressure`   | Ventilator      | Peak pressure > 40 cmH₂O |
| `low-volume`      | Ventilator      | Tidal volume < 350 mL |
| `disconnect`      | Ventilator      | Circuit disconnected |
| `calibration-due` | ImagingMachine, LabAnalyzer | Overdue for calibration |
| `high-dose`       | ImagingMachine  | Radiation dose > 8 mGy |
| `reagent-low`     | LabAnalyzer     | Reagent level < 15% |
| `error`           | LabAnalyzer     | Internal analyzer error |

Send an empty array `[]` when no alarms are active.

---

## 7. Protocol translator examples

These are code sketches — production translators need error handling, reconnect logic, and connection pooling.

### 7.1 REST / FHIR polling

Polls a FHIR R4 endpoint for the latest `Observation` resources and maps them to a Monitor snapshot. Works for any REST device API.

```typescript
import { WebSocket } from 'ws';

const FHIR_BASE  = 'http://fhir-server:8080/fhir';
const DEVICE_ID  = 'device-32'; // Monitor A
const BROKER_URL = 'ws://localhost:3001';

const ws = new WebSocket(BROKER_URL);

ws.on('open', () => {
  ws.send(JSON.stringify({ type: 'hello', deviceId: DEVICE_ID, deviceType: 'Monitor', label: 'Monitor A', roomId: 'icu-1' }));
  pollLoop();
});

async function pollLoop(): Promise<void> {
  while (true) {
    try {
      const snap = await fetchFHIRVitals();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(snap));
      }
    } catch (err) {
      console.error('FHIR poll error:', err);
    }
    await sleep(2000); // poll every 2 seconds
  }
}

async function fetchFHIRVitals() {
  // Fetch latest heart rate Observation (LOINC 8867-4)
  const hrResp = await fetch(`${FHIR_BASE}/Observation?code=8867-4&_sort=-date&_count=1`);
  const hrBundle = await hrResp.json();
  const hr = hrBundle.entry?.[0]?.resource?.valueQuantity?.value ?? null;

  // Fetch latest SpO2 Observation (LOINC 2708-6)
  const spo2Resp = await fetch(`${FHIR_BASE}/Observation?code=2708-6&_sort=-date&_count=1`);
  const spo2Bundle = await spo2Resp.json();
  const spo2 = spo2Bundle.entry?.[0]?.resource?.valueQuantity?.value ?? null;

  return {
    type:      'snapshot',
    deviceId:  DEVICE_ID,
    timestamp: Date.now(),
    isOnline:  true,
    alarms:    buildAlarms(hr, spo2),
    telemetry: {
      deviceType: 'Monitor',
      ...(hr   !== null && { heartRate: hr }),
      ...(spo2 !== null && { spo2 }),
    },
  };
}

function buildAlarms(hr: number | null, spo2: number | null): string[] {
  const alarms: string[] = [];
  if (hr   !== null && hr > 130)  alarms.push('hr-high');
  if (hr   !== null && hr < 50)   alarms.push('hr-low');
  if (spo2 !== null && spo2 < 92) alarms.push('spo2-low');
  return alarms;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
```

---

### 7.2 HL7 v2 MLLP

Listens on a TCP port for HL7 v2 `ORU^R01` messages (lab results, vitals). This is the most common real-hospital protocol.

MLLP framing: messages are wrapped in `\x0B` (start block) and `\x1C\x0D` (end block + carriage return).

```typescript
import net from 'node:net';
import { WebSocket } from 'ws';

// HL7 MLLP framing characters
const MLLP_START = '\x0B';
const MLLP_END   = '\x1C\x0D';

const HL7_PORT   = 2575;          // standard MLLP port
const DEVICE_ID  = 'device-20';   // Analyzer 1
const BROKER_URL = 'ws://localhost:3001';

let brokerWs: WebSocket;

// ── Connect to broker ─────────────────────────────────────────────────────────

function connectBroker(): void {
  brokerWs = new WebSocket(BROKER_URL);
  brokerWs.on('open', () => {
    brokerWs.send(JSON.stringify({
      type: 'hello', deviceId: DEVICE_ID, deviceType: 'LabAnalyzer', label: 'Analyzer 1', roomId: 'lab',
    }));
  });
  brokerWs.on('close', () => setTimeout(connectBroker, 3000));
}

// ── MLLP TCP server ───────────────────────────────────────────────────────────

const server = net.createServer((socket) => {
  console.log(`[hl7] client connected from ${socket.remoteAddress}`);
  let buffer = '';

  socket.on('data', (chunk) => {
    buffer += chunk.toString();

    // Extract complete HL7 messages
    let start: number;
    while ((start = buffer.indexOf(MLLP_START)) !== -1) {
      const end = buffer.indexOf(MLLP_END, start);
      if (end === -1) break; // incomplete message — wait for more data

      const message = buffer.slice(start + 1, end);
      buffer = buffer.slice(end + 2);

      try {
        const snap = parseHL7ORU(message);
        if (snap && brokerWs.readyState === WebSocket.OPEN) {
          brokerWs.send(JSON.stringify(snap));
        }
      } catch (err) {
        console.error('[hl7] parse error:', err);
      }

      // Send HL7 ACK
      socket.write(`${MLLP_START}MSH|^~\\&|TWIN|HOSP|DEVICE|HOSP|${hl7Now()}||ACK|1|P|2.5\rMSA|AA|1\r${MLLP_END}`);
    }
  });

  socket.on('error', (err) => console.error('[hl7] socket error:', err.message));
});

function parseHL7ORU(message: string) {
  const segments = message.split('\r').filter(Boolean);
  const obxSegments = segments.filter(s => s.startsWith('OBX'));

  let reagentLevel: number | null = null;
  let samplesQueued: number | null = null;
  const alarms: string[] = [];

  for (const obx of obxSegments) {
    const fields = obx.split('|');
    const loincCode  = fields[3]?.split('^')?.[0];
    const value      = parseFloat(fields[5] ?? '');
    const units      = fields[6];

    // Map LOINC codes to telemetry fields
    // LOINC 33747-4 = Reagent volume (%)
    if (loincCode === '33747-4' && !isNaN(value)) {
      reagentLevel = value;
      if (value < 15) alarms.push('reagent-low');
    }
    // LOINC 58410-2 = Samples in queue
    if (loincCode === '58410-2' && !isNaN(value)) {
      samplesQueued = value;
    }
    // Custom device code for error state
    if (loincCode === 'DEVICE-ERR') {
      alarms.push('error');
    }
  }

  return {
    type:      'snapshot',
    deviceId:  DEVICE_ID,
    timestamp: Date.now(),
    isOnline:  true,
    alarms,
    telemetry: {
      deviceType: 'LabAnalyzer',
      ...(reagentLevel  !== null && { reagentLevelPct: reagentLevel }),
      ...(samplesQueued !== null && { samplesQueued }),
    },
  };
}

function hl7Now(): string {
  return new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
}

server.listen(HL7_PORT, () => console.log(`[hl7] MLLP server listening on port ${HL7_PORT}`));
connectBroker();
```

---

### 7.3 MQTT

Subscribes to device topics on an MQTT broker. Many modern medical devices and all major device simulators (OpenICE, LabVIEW, etc.) can publish to MQTT.

```typescript
import mqtt from 'mqtt';           // npm install mqtt
import { WebSocket } from 'ws';

const MQTT_URL   = 'mqtt://localhost:1883';
const BROKER_URL = 'ws://localhost:3001';

// Map MQTT topics to simulation device IDs
const TOPIC_MAP: Record<string, { deviceId: string; deviceType: string; label: string; roomId: string }> = {
  'hospital/icu/bed1/vitals':  { deviceId: 'device-32', deviceType: 'Monitor',      label: 'Monitor A',  roomId: 'icu-1' },
  'hospital/icu/bed1/vent':    { deviceId: 'device-36', deviceType: 'Ventilator',   label: 'Vent 1',     roomId: 'icu-1' },
  'hospital/icu/bed1/pump':    { deviceId: 'device-30', deviceType: 'InfusionPump', label: 'ICU Pump 1', roomId: 'icu-1' },
};

const brokerWs = new WebSocket(BROKER_URL);
const mqttClient = mqtt.connect(MQTT_URL);

brokerWs.on('open', () => {
  // Register all devices
  for (const info of Object.values(TOPIC_MAP)) {
    brokerWs.send(JSON.stringify({ type: 'hello', ...info }));
  }
});

mqttClient.on('connect', () => {
  for (const topic of Object.keys(TOPIC_MAP)) {
    mqttClient.subscribe(topic);
  }
});

mqttClient.on('message', (topic, payload) => {
  const info = TOPIC_MAP[topic];
  if (!info || brokerWs.readyState !== WebSocket.OPEN) return;

  const data = JSON.parse(payload.toString());

  // Map MQTT payload fields → telemetry. Shape depends on your device/simulator.
  let telemetry: object = {};
  if (info.deviceType === 'Monitor') {
    telemetry = {
      deviceType: 'Monitor',
      heartRate:  data.hr,
      spo2:       data.spo2,
      nibpSystolic:  data.sbp,
      nibpDiastolic: data.dbp,
      respRate:   data.rr,
      tempCelsius: data.temp,
    };
  } else if (info.deviceType === 'InfusionPump') {
    telemetry = {
      deviceType:    'InfusionPump',
      rateMLperHr:   data.rate,
      volumeInfused: data.volume_infused,
      vtbi:          data.vtbi,
      drugName:      data.drug,
    };
  } else if (info.deviceType === 'Ventilator') {
    telemetry = {
      deviceType:        'Ventilator',
      mode:              data.mode,
      tidalVolumeMl:     data.tidal_volume,
      peepCmH2O:         data.peep,
      fiO2Pct:           data.fio2,
      peakPressureCmH2O: data.peak_pressure,
    };
  }

  brokerWs.send(JSON.stringify({
    type:      'snapshot',
    deviceId:  info.deviceId,
    timestamp: Date.now(),
    isOnline:  true,
    alarms:    data.alarms ?? [],
    telemetry,
  }));
});
```

---

### 7.4 Serial / COM port

For legacy devices that communicate via RS-232 or USB-CDC serial. Uses the `serialport` package.

```typescript
import { SerialPort } from 'serialport';        // npm install serialport
import { ReadlineParser } from '@serialport/parser-readline';
import { WebSocket } from 'ws';

const SERIAL_PATH = process.env.SERIAL_PORT ?? '/dev/ttyUSB0';
const BAUD_RATE   = 9600;
const DEVICE_ID   = 'device-36';  // Vent 1
const BROKER_URL  = 'ws://localhost:3001';

const port = new SerialPort({ path: SERIAL_PATH, baudRate: BAUD_RATE });
const parser = port.pipe(new ReadlineParser({ delimiter: '\r\n' }));

const brokerWs = new WebSocket(BROKER_URL);
brokerWs.on('open', () => {
  brokerWs.send(JSON.stringify({ type: 'hello', deviceId: DEVICE_ID, deviceType: 'Ventilator', label: 'Vent 1', roomId: 'icu-1' }));
});

// Example: device sends comma-separated values each second
// FORMAT: TV,PEEP,FIO2,RR,PEAKP,MODE
// e.g.: "520,5.0,40,14,22,AC"
parser.on('data', (line: string) => {
  const parts = line.trim().split(',');
  if (parts.length < 6 || brokerWs.readyState !== WebSocket.OPEN) return;

  const [tvStr, peepStr, fio2Str, rrStr, peakStr, mode] = parts;
  const tv   = parseFloat(tvStr);
  const peep = parseFloat(peepStr);
  const fio2 = parseFloat(fio2Str);
  const rr   = parseFloat(rrStr);
  const peak = parseFloat(peakStr);

  const alarms: string[] = [];
  if (peak > 40)  alarms.push('high-pressure');
  if (tv   < 350) alarms.push('low-volume');

  brokerWs.send(JSON.stringify({
    type:      'snapshot',
    deviceId:  DEVICE_ID,
    timestamp: Date.now(),
    isOnline:  true,
    alarms,
    telemetry: {
      deviceType:        'Ventilator',
      tidalVolumeMl:     tv,
      peepCmH2O:         peep,
      fiO2Pct:           fio2,
      setRespRate:       rr,
      peakPressureCmH2O: peak,
      minuteVentilationL: (tv * rr) / 1000,
      mode: (['AC','SIMV','PSV','CPAP'].includes(mode) ? mode : 'AC') as 'AC' | 'SIMV' | 'PSV' | 'CPAP',
    },
  }));
});

port.on('error', (err) => console.error('[serial] error:', err.message));
```

---

## 8. Adding a new device type to the simulation

To add a device type beyond the five that exist (e.g. a defibrillator, a PCA pump, a pulse oximeter):

### Step 1 — Add to `DeviceType` enum

```typescript
// src/simulation/devices/DeviceType.ts
export enum DeviceType {
  // ... existing ...
  Defibrillator = 'Defibrillator',
}

export const DEVICE_COLORS: Record<DeviceType, number> = {
  // ...
  [DeviceType.Defibrillator]: 0xffff00,
};
```

### Step 2 — Define its telemetry interface

```typescript
// src/simulation/devices/DeviceTelemetry.ts

export interface DefibrillatorTelemetry {
  deviceType:      'Defibrillator';
  energyJoules:    number;           // charge level: 0–360 J
  padContact:      boolean;          // pads attached to patient
  rhythmAnalysis:  'sinus' | 'vf' | 'vt' | 'asystole' | 'none';
  shocksDelivered: number;
  alarms:          AlarmCode[];
  alarmsSupressed: boolean;
  isCompromised:   boolean;
}

// Add to the union:
export type DeviceTelemetry =
  | InfusionPumpTelemetry | MonitorTelemetry | VentilatorTelemetry
  | ImagingMachineTelemetry | LabAnalyzerTelemetry
  | DefibrillatorTelemetry;           // ← add here
```

Also add any new alarm codes to the `AlarmCode` union at the top.

### Step 3 — Add initial telemetry + tick function to `TelemetrySimulator.ts`

```typescript
// In createInitialTelemetry():
case DeviceType.Defibrillator:
  return {
    deviceType:      'Defibrillator',
    energyJoules:    200,
    padContact:      false,
    rhythmAnalysis:  'none',
    shocksDelivered: 0,
    alarms:          [],
    alarmsSupressed: false,
    isCompromised:   false,
  } satisfies DefibrillatorTelemetry;

// In tickTelemetry():
case 'Defibrillator': {
  const t = { ...current } as DefibrillatorTelemetry;
  // drift logic...
  return t;
}
```

### Step 4 — Add a device to the simulation config

```typescript
// src/config/SimulationConfig.ts
export const DEFAULT_DEVICES: DevicePlacement[] = [
  // ...
  { type: DeviceType.Defibrillator, label: 'Defib 1', roomId: 'er-1' },
];
```

### Step 5 — Update the UI displays

In `src/rendering/ui/EntityInfoPanel.ts`, add an inline summary case:

```typescript
case 'Defibrillator':
  line += ` | Energy: ${Math.round(t.energyJoules)}J | Rhythm: ${t.rhythmAnalysis}`;
  break;
```

In `src/rendering/ui/SidePanel.ts` `updateDeviceDetail()`, add a `fields` case:

```typescript
case 'Defibrillator':
  fields.push(['Energy', `${Math.round(t.energyJoules)} J`]);
  fields.push(['Contact', t.padContact ? 'yes' : 'no']);
  fields.push(['Rhythm', t.rhythmAnalysis]);
  fields.push(['Shocks', `${t.shocksDelivered}`]);
  fields.push(['', '']); // empty 5th slot
  break;
```

Also add to `DEVICE_TYPE_COLORS` in `SidePanel.ts`:

```typescript
const DEVICE_TYPE_COLORS: Record<string, string> = {
  // ...
  Defibrillator: '#ffff00',
};
```

### Step 6 — Add a cyber threat scenario (optional)

```typescript
// src/simulation/cyber/CyberThreatScenario.ts
{
  id: 'defib_lockout',
  name: 'Defibrillator Lockout',
  description: 'Defibrillator firmware locked. Manual charge/shock only.',
  icon: 'DF',
  targets: [{ mode: 'deviceType', deviceType: DeviceType.Defibrillator }],
  durationMinutes: DAYS(3),
  forcesDiversion: false,
  pharmacyMultiplier: 1.0,
}
```

---

## 9. Testing a translator

### Quick WebSocket test (curl)

```bash
# Check broker is running
curl http://localhost:3001/health

# Connect and send a hello + one snapshot using wscat
npx wscat -c ws://localhost:3001
> {"type":"hello","deviceId":"device-26","deviceType":"InfusionPump","label":"Test Pump","roomId":"er-1"}
> {"type":"snapshot","deviceId":"device-26","timestamp":0,"isOnline":true,"alarms":[],"telemetry":{"deviceType":"InfusionPump","rateMLperHr":52.5,"volumeInfused":87.1,"vtbi":250}}

# Verify device appeared
curl http://localhost:3001/devices
```

### Check it reached the simulation

1. `yarn dev` — open the Phaser app
2. Open DevTools → Console
3. `sim.getDevice('device-26').telemetry` — confirm `rateMLperHr: 52.5`
4. `sim.deviceManager.getFullDevice('device-26').adapterSource` — should say `"Mock"` or `"Live: connected"`

### Run the built-in example client

```bash
# Terminal 1
yarn broker

# Terminal 2
yarn broker:pump

# Terminal 3
yarn dev
```

Pump A should show live-updating telemetry in the side panel.

---

## 10. CTF / cyber attack integration

The simulation has five cyber threat scenarios (see `src/simulation/cyber/CyberThreatScenario.ts`). Two are "soft compromise" — device stays running but with tampered telemetry and suppressed alarms. Three are "hard compromise" — device transitions to `Broken`.

### Soft compromise (pump_attack, monitoring_down)

When triggered:
- `device.isCompromised = true` — `[!! COMPROMISED !!]` badge pulses red in side panel
- `device.alarmsSupressed = true` — alarms still fire internally but are hidden from the display
- `CyberThreatManager` injects tampered `rateMLperHr` (×2–5 the set rate) into `device.telemetry` every tick, overriding the adapter's value

A real device translator will still see the correct rate from the real device. The simulation shows the tampered rate. This models a MITM attack that corrupts in-transit data without alerting the remote monitoring system.

### Hard compromise (ransomware, ct_compromise, lab_ransomware)

- `device.isCompromised = true`
- `device.state` transitions to `Broken`
- `isOnline: false` snapshots from the adapter are ignored (device is already broken)

### Triggering from a device client

For a CTF scenario where the attack originates from the device network, you can push a compromised snapshot:

```typescript
// Simulate a pump sending falsified data
ws.send(JSON.stringify({
  type:      'snapshot',
  deviceId:  'device-26',
  timestamp: Date.now(),
  isOnline:  true,
  alarms:    [],              // suppressed — device reports no alarms
  telemetry: {
    deviceType:   'InfusionPump',
    rateMLperHr:  250,        // actual rate — 5x the ordered dose
    volumeInfused: 150,
    vtbi:          250,
  },
}));
```

Note: `isCompromised` and `alarmsSupressed` on the telemetry object are **ignored** when they come from a device client. Only `CyberThreatManager` can set those flags. This prevents a device client from self-reporting as compromised, which would be unrealistic.

### Triggering from the sim (UI / programmatic)

```typescript
// From the browser console
sim.triggerCyberThreat('pump_attack');

// Or click "Infusion Pump Hack" in the Threats tab of the side panel
```
