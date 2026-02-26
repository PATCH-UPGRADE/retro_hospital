import { DeviceType } from '../devices/DeviceType';
import { NetworkTarget } from '../network/NetworkTypes';

export interface CyberTarget {
  mode: 'deviceType' | 'room' | 'deviceId';
  deviceType?: DeviceType;
  deviceSubType?: string;
  roomId?: string;
  deviceId?: string;
}

export interface CyberThreatScenario {
  id: string;
  name: string;
  description: string;
  icon: string;
  targets: CyberTarget[];
  /** Game-minutes until auto-recovery (0 = manual only) */
  durationMinutes: number;
  /**
   * When true, hospital immediately goes on ambulance diversion regardless of occupancy.
   * Applies to threats that take down the EHR/CPOE (ransomware), mirroring
   * real-world Scripps (2021), Ascension (2024), CommonSpirit (2022) precedents.
   */
  forcesDiversion: boolean;
  /**
   * Multiplier applied to pharmacy dispensing duration when this threat is active.
   * 1.0 = no effect. 3.0 = 3x slower (paper-based downtime procedures).
   * Based on: PMC10322225 (EHR downtime), Dameff/Tully 2024 simulation study.
   */
  pharmacyMultiplier: number;
  /**
   * Multiplier applied to lab processing duration when this threat is active.
   * 1.0 = no effect.
   */
  labMultiplier: number;
  /**
   * When false, imaging orders are blocked (patients wait indefinitely for CT/X-ray).
   */
  imagingEnabled: boolean;
  /** Network/EHR targets affected by this scenario */
  networkTargets?: NetworkTarget[];
}

/**
 * Duration constants in game-minutes.
 * 1 game-day = 1440 game-minutes. At 60x speed, 1 game-day = 24 real seconds.
 *
 * Based on real-world data (Sophos 2024 / HIPAA Journal):
 *   - Average hospital ransomware recovery: 17–19 days
 *   - 37% of orgs take >1 month to recover (2024 trend)
 *   - Device/network compromises: 3–10 days depending on scope
 */
const DAYS = (d: number): number => d * 1440;

export const CYBER_SCENARIOS: CyberThreatScenario[] = [
  {
    id: 'ransomware',
    name: 'Ransomware Attack',
    description: 'Lab, Imaging, ICU, and Pharmacy devices encrypted. Full EHR/CPOE shutdown — paper downtime procedures. Avg real-world recovery: 17-19 days.',
    icon: 'RW',
    targets: [
      { mode: 'room', roomId: 'lab' },
      { mode: 'room', roomId: 'imaging' },
      { mode: 'room', roomId: 'icu-1' },
      { mode: 'room', roomId: 'icu-2' },
      { mode: 'room', roomId: 'icu-3' },
      { mode: 'room', roomId: 'icu-4' },
      { mode: 'room', roomId: 'pharmacy' },
    ],
    durationMinutes: DAYS(17), // 24,480 game-min — ~7 real-min at 60x
    forcesDiversion: true, // EHR down = immediate diversion (Scripps/Ascension/CommonSpirit precedent)
    pharmacyMultiplier: 3.0,
    labMultiplier: 4.0,
    imagingEnabled: false,
    networkTargets: [
      { segmentId: 'admin', targetState: 'offline' },
      { segmentId: 'clinical', targetState: 'degraded' },
      { segmentId: 'icu-or', targetState: 'degraded' },
      { segmentId: 'imaging', targetState: 'offline' },
      { segmentId: 'lab', targetState: 'offline' },
      { segmentId: 'management', targetState: 'offline' },
      { ehrModule: 'cpoe', targetState: 'offline' },
      { ehrModule: 'lis', targetState: 'offline' },
      { ehrModule: 'pacs', targetState: 'offline' },
      { ehrModule: 'pharmacy', targetState: 'offline' },
      { ehrModule: 'adt', targetState: 'offline' },
    ],
  },
  {
    id: 'ct_compromise',
    name: 'CT Scanner Offline',
    description: 'CT scanner firmware compromised. Stroke/trauma patients diverted. Avg recovery: 5 days.',
    icon: 'CT',
    targets: [
      { mode: 'deviceType', deviceType: DeviceType.ImagingMachine, deviceSubType: 'ct_scan' },
    ],
    durationMinutes: DAYS(5), // 7,200 game-min
    forcesDiversion: false,
    pharmacyMultiplier: 1.0,
    labMultiplier: 1.0,
    imagingEnabled: false,
    networkTargets: [
      { segmentId: 'imaging', targetState: 'degraded' },
      { ehrModule: 'pacs', targetState: 'degraded' },
    ],
  },
  {
    id: 'pump_attack',
    name: 'Infusion Pump Hack',
    description: 'All infusion pumps compromised via MDDS network. ICU manual medication only. Avg recovery: 10 days.',
    icon: 'IP',
    targets: [
      { mode: 'deviceType', deviceType: DeviceType.InfusionPump },
    ],
    durationMinutes: DAYS(10), // 14,400 game-min
    forcesDiversion: false,
    pharmacyMultiplier: 1.0,
    labMultiplier: 1.0,
    imagingEnabled: true,
    networkTargets: [
      { segmentId: 'clinical', targetState: 'degraded' },
    ],
  },
  {
    id: 'monitoring_down',
    name: 'Monitor Network Down',
    description: 'Patient monitoring network severed. OR and ICU staff monitoring manually. Avg recovery: 3 days.',
    icon: 'MN',
    targets: [
      { mode: 'deviceType', deviceType: DeviceType.Monitor },
    ],
    durationMinutes: DAYS(3), // 4,320 game-min
    forcesDiversion: false,
    pharmacyMultiplier: 1.0,
    labMultiplier: 1.0,
    imagingEnabled: true,
    networkTargets: [
      { segmentId: 'clinical', targetState: 'degraded' },
    ],
  },
  {
    id: 'lab_ransomware',
    name: 'Lab Systems Encrypted',
    description: 'All analyzers encrypted. Blood work, urinalysis, ECG results unavailable. Lab results 62% slower degrades dosing decisions. Avg recovery: 12 days.',
    icon: 'LB',
    targets: [
      { mode: 'deviceType', deviceType: DeviceType.LabAnalyzer },
    ],
    durationMinutes: DAYS(12), // 17,280 game-min
    forcesDiversion: false,
    pharmacyMultiplier: 2.0,
    labMultiplier: 4.0,
    imagingEnabled: true,
    networkTargets: [
      { segmentId: 'lab', targetState: 'offline' },
      { ehrModule: 'lis', targetState: 'offline' },
    ],
  },
  // ── New network-specific scenarios ─────────────────────────────────────────
  {
    id: 'vpn_breach',
    name: 'VPN Gateway Compromised',
    description: 'External VPN gateway breached. Admin and management networks degraded. CPOE and ADT experiencing slowdowns. Avg recovery: 12 hours.',
    icon: 'VB',
    targets: [],
    durationMinutes: 720, // 12 game-hours
    forcesDiversion: false,
    pharmacyMultiplier: 1.0,
    labMultiplier: 1.0,
    imagingEnabled: true,
    networkTargets: [
      { segmentId: 'admin', targetState: 'degraded' },
      { segmentId: 'management', targetState: 'degraded' },
      { ehrModule: 'cpoe', targetState: 'degraded' },
      { ehrModule: 'adt', targetState: 'degraded' },
    ],
  },
  {
    id: 'lateral_movement',
    name: 'Lateral Movement Detected',
    description: 'Attacker moving laterally through clinical networks. Clinical and ICU/OR segments degraded. Monitors and pumps silently compromised.',
    icon: 'LM',
    targets: [
      { mode: 'deviceType', deviceType: DeviceType.Monitor },
      { mode: 'deviceType', deviceType: DeviceType.InfusionPump },
    ],
    durationMinutes: DAYS(2), // 48 game-hours
    forcesDiversion: false,
    pharmacyMultiplier: 1.0,
    labMultiplier: 1.0,
    imagingEnabled: true,
    networkTargets: [
      { segmentId: 'clinical', targetState: 'degraded' },
      { segmentId: 'icu-or', targetState: 'degraded' },
      { ehrModule: 'cpoe', targetState: 'degraded' },
    ],
  },
  {
    id: 'segmentation_failure',
    name: 'Network Segmentation Failure',
    description: 'Firewall misconfiguration collapses VLAN boundaries. Lab and imaging segments go offline. LIS and PACS unavailable. Avg recovery: 24 hours.',
    icon: 'SF',
    targets: [],
    durationMinutes: DAYS(1), // 24 game-hours
    forcesDiversion: false,
    pharmacyMultiplier: 1.0,
    labMultiplier: 1.0,
    imagingEnabled: false,
    networkTargets: [
      { segmentId: 'lab', targetState: 'offline' },
      { segmentId: 'imaging', targetState: 'offline' },
      { segmentId: 'clinical', targetState: 'degraded' },
      { ehrModule: 'lis', targetState: 'offline' },
      { ehrModule: 'pacs', targetState: 'offline' },
    ],
  },
];
