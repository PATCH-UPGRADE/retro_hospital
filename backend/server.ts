/**
 * Hospital Digital Twin — Device Broker
 *
 * A lightweight WebSocket message broker that sits between:
 *   - Device clients (HL7 translators, device simulators, real hardware bridges)
 *   - Browser clients (the Phaser simulator, subscribes to live telemetry)
 *
 * Protocol overview:
 *
 *   Device client → broker:
 *     { type: "hello",    deviceId, deviceType, label, roomId? }   // register
 *     { type: "snapshot", deviceId, timestamp, telemetry, alarms, isOnline }  // push
 *     { type: "bye",      deviceId }                               // graceful disconnect
 *
 *   Browser client → broker:
 *     { type: "subscribe" }   // start receiving snapshots + registry events
 *     { type: "ping" }        // keepalive
 *
 *   Broker → browser client:
 *     { type: "registry",      devices: DeviceInfo[] }             // full list on subscribe
 *     { type: "snapshot",      ...DeviceSnapshot }                 // forwarded from device
 *     { type: "device:online", deviceId, deviceType, label, roomId? }
 *     { type: "device:offline",deviceId }
 *     { type: "pong" }
 *
 * The broker is protocol-agnostic: it forwards snapshot payloads verbatim.
 * Device clients are responsible for translating HL7/FHIR/proprietary → snapshot JSON.
 *
 * HTTP endpoints (same port):
 *   GET /health    → { ok: true, devices: number, browsers: number }
 *   GET /devices   → DeviceInfo[]
 */

import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

// ── Config ──────────────────────────────────────────────────────────────────

const PORT = Number(process.env.BROKER_PORT ?? 3001);

// ── Types ────────────────────────────────────────────────────────────────────

interface DeviceInfo {
  deviceId: string;
  deviceType: string;
  label: string;
  roomId?: string;
}

interface DeviceClient {
  info: DeviceInfo;
  ws: WebSocket;
  connectedAt: number;
  snapshotCount: number;
  lastSnapshotAt: number;
}

// Incoming message shapes (loosely typed — broker doesn't interpret telemetry)
interface HelloMsg    { type: 'hello';    deviceId: string; deviceType: string; label: string; roomId?: string }
interface SnapshotMsg { type: 'snapshot'; deviceId: string; timestamp: number; telemetry: unknown; alarms: string[]; isOnline: boolean }
interface ByeMsg      { type: 'bye';      deviceId: string }
interface SubscribeMsg{ type: 'subscribe' }
interface PingMsg     { type: 'ping' }

type DeviceMsg  = HelloMsg | SnapshotMsg | ByeMsg;
type BrowserMsg = SubscribeMsg | PingMsg;
type AnyMsg     = DeviceMsg | BrowserMsg | { type: string };

// ── State ────────────────────────────────────────────────────────────────────

const deviceClients = new Map<string, DeviceClient>();
const browserClients = new Set<WebSocket>();

// ── HTTP server (health + REST) ───────────────────────────────────────────────

const httpServer = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'GET' && req.url === '/health') {
    res.end(JSON.stringify({
      ok: true,
      devices: deviceClients.size,
      browsers: browserClients.size,
      uptime: process.uptime(),
    }));
    return;
  }

  if (req.method === 'GET' && req.url === '/devices') {
    const list = Array.from(deviceClients.values()).map(c => ({
      ...c.info,
      connectedAt: c.connectedAt,
      snapshotCount: c.snapshotCount,
      lastSnapshotAt: c.lastSnapshotAt,
    }));
    res.end(JSON.stringify(list, null, 2));
    return;
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'not found' }));
});

// ── WebSocket server ──────────────────────────────────────────────────────────

const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws, req) => {
  const remote = req.socket.remoteAddress ?? 'unknown';
  let role: 'device' | 'browser' | 'pending' = 'pending';
  let ownDeviceId: string | null = null;

  log(`connect  ${remote}`);

  ws.on('message', (raw) => {
    let msg: AnyMsg;
    try {
      msg = JSON.parse(raw.toString()) as AnyMsg;
    } catch {
      warn(`bad JSON from ${remote}`);
      return;
    }

    switch (msg.type) {
      // ── Device registration ─────────────────────────────────────────────
      case 'hello': {
        const m = msg as HelloMsg;
        if (!m.deviceId || !m.deviceType || !m.label) {
          warn(`hello missing fields from ${remote}`);
          return;
        }

        role = 'device';
        ownDeviceId = m.deviceId;

        const client: DeviceClient = {
          info: { deviceId: m.deviceId, deviceType: m.deviceType, label: m.label, roomId: m.roomId },
          ws,
          connectedAt: Date.now(),
          snapshotCount: 0,
          lastSnapshotAt: 0,
        };
        deviceClients.set(m.deviceId, client);

        log(`device:online  ${m.deviceId} (${m.label}, ${m.deviceType})${m.roomId ? ` room=${m.roomId}` : ''}`);

        broadcastToBrowsers({
          type: 'device:online',
          deviceId: m.deviceId,
          deviceType: m.deviceType,
          label: m.label,
          roomId: m.roomId,
        });
        break;
      }

      // ── Telemetry snapshot ──────────────────────────────────────────────
      case 'snapshot': {
        if (role !== 'device') {
          warn(`snapshot from non-device client ${remote}`);
          return;
        }
        const m = msg as SnapshotMsg;
        const client = deviceClients.get(m.deviceId);
        if (client) {
          client.snapshotCount++;
          client.lastSnapshotAt = Date.now();
        }

        // Forward verbatim to all browser subscribers
        broadcastToBrowsers(m);
        break;
      }

      // ── Graceful device disconnect ──────────────────────────────────────
      case 'bye': {
        const m = msg as ByeMsg;
        if (deviceClients.has(m.deviceId)) {
          deviceClients.delete(m.deviceId);
          log(`device:offline ${m.deviceId} (graceful bye)`);
          broadcastToBrowsers({ type: 'device:offline', deviceId: m.deviceId });
        }
        break;
      }

      // ── Browser subscribe ───────────────────────────────────────────────
      case 'subscribe': {
        role = 'browser';
        browserClients.add(ws);
        log(`browser:subscribe  ${remote} (${browserClients.size} total)`);

        // Send current device registry
        const registry = Array.from(deviceClients.values()).map(c => c.info);
        send(ws, { type: 'registry', devices: registry });
        break;
      }

      // ── Keepalive ───────────────────────────────────────────────────────
      case 'ping':
        send(ws, { type: 'pong' });
        break;

      default:
        warn(`unknown message type "${msg.type}" from ${remote}`);
    }
  });

  ws.on('close', () => {
    if (role === 'device' && ownDeviceId) {
      if (deviceClients.has(ownDeviceId)) {
        deviceClients.delete(ownDeviceId);
        log(`device:offline ${ownDeviceId} (connection dropped)`);
        broadcastToBrowsers({ type: 'device:offline', deviceId: ownDeviceId });
      }
    } else if (role === 'browser') {
      browserClients.delete(ws);
      log(`browser:disconnect ${remote} (${browserClients.size} remaining)`);
    } else {
      log(`disconnect ${remote} (never identified)`);
    }
  });

  ws.on('error', (err) => {
    warn(`ws error ${remote}: ${err.message}`);
  });
});

// ── Helpers ──────────────────────────────────────────────────────────────────

function send(ws: WebSocket, msg: object): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastToBrowsers(msg: object): void {
  const json = JSON.stringify(msg);
  let sent = 0;
  for (const ws of browserClients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(json);
      sent++;
    }
  }
  // Prune closed sockets lazily
  for (const ws of browserClients) {
    if (ws.readyState === WebSocket.CLOSED) browserClients.delete(ws);
  }
  return void sent;
}

function log(msg: string):  void { console.log(`[broker] ${ts()} ${msg}`); }
function warn(msg: string): void { console.warn(`[broker] ${ts()} WARN ${msg}`); }
function ts(): string { return new Date().toISOString().slice(11, 23); }

// ── Start ─────────────────────────────────────────────────────────────────────

httpServer.listen(PORT, () => {
  log(`listening on ws://localhost:${PORT}  (HTTP health: http://localhost:${PORT}/health)`);
  log(`device clients connect and send { type: "hello", deviceId, deviceType, label }`);
  log(`browser clients connect and send { type: "subscribe" }`);
});
