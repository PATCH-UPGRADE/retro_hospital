/**
 * Example device client — Infusion Pump simulator
 *
 * This demonstrates the pattern for writing a real device translator.
 * A real HL7 translator would:
 *   1. Connect to a HL7 MLLP socket or FHIR endpoint
 *   2. Parse incoming HL7 ORU/MDM messages or FHIR Observation resources
 *   3. Map them to DeviceSnapshot format
 *   4. Push to the broker using this same WebSocket protocol
 *
 * Run: cd backend && yarn client:pump
 */

import { WebSocket } from 'ws';

const BROKER_URL = process.env.BROKER_URL ?? 'ws://localhost:3001';
const DEVICE_ID  = process.env.DEVICE_ID  ?? 'pump-sim-1';
const LABEL      = process.env.LABEL      ?? 'Pump A (simulated)';
const ROOM_ID    = process.env.ROOM_ID    ?? 'icu-1';

// ── State ─────────────────────────────────────────────────────────────────────

let rateMLperHr   = 50;
let volumeInfused = 0;
let vtbi          = 250;
let ws: WebSocket;

// ── Connect and register ──────────────────────────────────────────────────────

function connect(): void {
  ws = new WebSocket(BROKER_URL);

  ws.on('open', () => {
    console.log(`[pump-client] connected to broker at ${BROKER_URL}`);

    // Step 1: announce ourselves
    ws.send(JSON.stringify({
      type:       'hello',
      deviceId:   DEVICE_ID,
      deviceType: 'InfusionPump',
      label:      LABEL,
      roomId:     ROOM_ID,
    }));

    // Step 2: start sending telemetry every second
    startTelemetryLoop();
  });

  ws.on('close', () => {
    console.log('[pump-client] disconnected — reconnecting in 3s');
    setTimeout(connect, 3000);
  });

  ws.on('error', (err) => {
    console.error('[pump-client] error:', err.message);
  });
}

// ── Telemetry loop ────────────────────────────────────────────────────────────

function startTelemetryLoop(): void {
  setInterval(() => {
    if (ws.readyState !== WebSocket.OPEN) return;

    // Simulate realistic drift
    rateMLperHr    = clamp(rateMLperHr + (Math.random() - 0.5) * 2, 5, 300);
    volumeInfused += (rateMLperHr / 3600); // per second
    volumeInfused  = Math.min(volumeInfused, vtbi);

    const alarms: string[] = [];
    if (vtbi - volumeInfused < 20) alarms.push('near-empty');

    // This is the DeviceSnapshot shape the broker and browser expect
    const snapshot = {
      type:      'snapshot',
      deviceId:  DEVICE_ID,
      timestamp: Date.now(),
      isOnline:  true,
      alarms,
      telemetry: {
        deviceType:    'InfusionPump',
        drugName:      'Dopamine',
        concentration: '400 mg/250 mL',
        rateMLperHr:   +rateMLperHr.toFixed(2),
        vtbi,
        volumeInfused: +volumeInfused.toFixed(2),
        alarmsSupressed: false,
        isCompromised:   false,
      },
    };

    ws.send(JSON.stringify(snapshot));
    process.stdout.write(`\r[pump-client] rate=${rateMLperHr.toFixed(1)} mL/hr  infused=${volumeInfused.toFixed(1)}/${vtbi} mL  alarms=[${alarms.join(',')}]  `);
  }, 1000);
}

// ── Graceful shutdown ─────────────────────────────────────────────────────────

process.on('SIGINT', () => {
  console.log('\n[pump-client] shutting down');
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'bye', deviceId: DEVICE_ID }));
    ws.close();
  }
  process.exit(0);
});

// ── Utils ─────────────────────────────────────────────────────────────────────

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// ── Go ────────────────────────────────────────────────────────────────────────

connect();
