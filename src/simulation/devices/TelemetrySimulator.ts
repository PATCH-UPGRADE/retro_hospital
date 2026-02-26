import { DeviceType } from './DeviceType';
import type { DeviceState } from './MedicalDevice';
import type {
  DeviceTelemetry,
  InfusionPumpTelemetry,
  MonitorTelemetry,
  VentilatorTelemetry,
  ImagingMachineTelemetry,
  LabAnalyzerTelemetry,
  AlarmCode,
} from './DeviceTelemetry';

// Deterministic seeded random-ish based on deviceId hash
function seedRandom(deviceId: string): () => number {
  let h = 0;
  for (let i = 0; i < deviceId.length; i++) {
    h = (Math.imul(31, h) + deviceId.charCodeAt(i)) | 0;
  }
  return () => {
    h ^= h << 13;
    h ^= h >> 17;
    h ^= h << 5;
    return ((h >>> 0) / 4294967296);
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function drift(current: number, delta: number, min: number, max: number): number {
  return clamp(current + (Math.random() - 0.5) * delta * 2, min, max);
}

const PUMP_DRUGS = ['Dopamine', 'Heparin', 'Normal Saline', 'Norepinephrine', 'Vancomycin'];
const PUMP_CONCS = ['400 mg/250 mL', '25000 units/250 mL', '0.9% 1000 mL', '4 mg/250 mL', '1 g/200 mL'];
const VENT_MODES: VentilatorTelemetry['mode'][] = ['AC', 'SIMV', 'PSV', 'CPAP'];
const XRAY_PROTOCOLS = ['Chest PA', 'Chest Lateral', 'Abdomen AP', 'Pelvis AP'];
const CT_PROTOCOLS = ['Abdomen CT', 'Head CT', 'Chest CT', 'Spine CT'];
const SCAN_STATUSES: ImagingMachineTelemetry['scanStatus'][] = ['idle', 'positioning', 'scanning', 'processing'];

export function createInitialTelemetry(
  deviceType: DeviceType,
  deviceId: string,
  deviceSubType?: string | null,
): DeviceTelemetry {
  const rand = seedRandom(deviceId);

  switch (deviceType) {
    case DeviceType.InfusionPump: {
      const idx = Math.floor(rand() * PUMP_DRUGS.length);
      return {
        deviceType: 'InfusionPump',
        drugName: PUMP_DRUGS[idx],
        concentration: PUMP_CONCS[idx],
        rateMLperHr: 20 + rand() * 80,
        vtbi: 250 + rand() * 500,
        volumeInfused: 0,
        alarms: [],
        alarmsSupressed: false,
        isCompromised: false,
      } satisfies InfusionPumpTelemetry;
    }

    case DeviceType.Monitor:
      return {
        deviceType: 'Monitor',
        heartRate: 65 + rand() * 30,
        spo2: 96 + rand() * 3,
        nibpSystolic: 115 + rand() * 30,
        nibpDiastolic: 70 + rand() * 20,
        respRate: 12 + rand() * 8,
        tempCelsius: 36.5 + rand() * 1.0,
        alarms: [],
        alarmsSupressed: false,
        isCompromised: false,
      } satisfies MonitorTelemetry;

    case DeviceType.Ventilator: {
      const modeIdx = Math.floor(rand() * VENT_MODES.length);
      const tv = 440 + rand() * 160;
      const rr = 12 + rand() * 6;
      return {
        deviceType: 'Ventilator',
        mode: VENT_MODES[modeIdx],
        tidalVolumeMl: tv,
        peepCmH2O: 5 + rand() * 5,
        fiO2Pct: 40 + rand() * 30,
        setRespRate: rr,
        peakPressureCmH2O: 20 + rand() * 15,
        minuteVentilationL: (tv * rr) / 1000,
        alarms: [],
        alarmsSupressed: false,
        isCompromised: false,
      } satisfies VentilatorTelemetry;
    }

    case DeviceType.ImagingMachine: {
      const subType = deviceSubType === 'ct_scan' ? 'ct_scan' : 'xray';
      const protocols = subType === 'ct_scan' ? CT_PROTOCOLS : XRAY_PROTOCOLS;
      const protIdx = Math.floor(rand() * protocols.length);
      const statusIdx = Math.floor(rand() * SCAN_STATUSES.length);
      return {
        deviceType: 'ImagingMachine',
        subType,
        kvp: 80 + rand() * 60,
        protocol: protocols[protIdx],
        scanStatus: SCAN_STATUSES[statusIdx],
        radiationDoseMgy: rand() * 5,
        lastCalibrationMinutes: rand() * 200,
        alarms: [],
        alarmsSupressed: false,
        isCompromised: false,
      } satisfies ImagingMachineTelemetry;
    }

    case DeviceType.LabAnalyzer:
      return {
        deviceType: 'LabAnalyzer',
        reagentLevelPct: 40 + rand() * 60,
        samplesQueued: Math.floor(rand() * 5),
        samplesProcessed: Math.floor(rand() * 50),
        lastCalibrationMinutes: rand() * 300,
        runStatus: 'idle',
        alarms: [],
        alarmsSupressed: false,
        isCompromised: false,
      } satisfies LabAnalyzerTelemetry;
  }
}

/** Update telemetry each simulation tick (dt in game-minutes). */
export function tickTelemetry(
  current: DeviceTelemetry,
  deviceState: DeviceState,
  dt: number,
): DeviceTelemetry {
  const inUse = deviceState === 'InUse';

  switch (current.deviceType) {
    case 'InfusionPump': {
      const t = { ...current } as InfusionPumpTelemetry;
      if (inUse) {
        t.rateMLperHr = drift(t.rateMLperHr, 2, 5, 300);
        t.volumeInfused = Math.min(t.vtbi, t.volumeInfused + (t.rateMLperHr / 60) * dt);
      }
      // Alarms (only if not supressed)
      const alarms: AlarmCode[] = [];
      if (t.vtbi - t.volumeInfused < 20) alarms.push('near-empty');
      t.alarms = alarms;
      return t;
    }

    case 'Monitor': {
      const t = { ...current } as MonitorTelemetry;
      if (inUse) {
        t.heartRate = drift(t.heartRate, 3, 40, 180);
        t.spo2 = drift(t.spo2, 0.5, 85, 100);
        t.nibpSystolic = drift(t.nibpSystolic, 4, 80, 200);
        t.nibpDiastolic = drift(t.nibpDiastolic, 3, 50, 130);
        t.respRate = drift(t.respRate, 1, 8, 30);
        t.tempCelsius = drift(t.tempCelsius, 0.05, 35, 40);
      }
      const alarms: AlarmCode[] = [];
      if (t.heartRate > 130) alarms.push('hr-high');
      if (t.heartRate < 50) alarms.push('hr-low');
      if (t.spo2 < 92) alarms.push('spo2-low');
      if (t.nibpSystolic > 180) alarms.push('bp-high');
      t.alarms = alarms;
      return t;
    }

    case 'Ventilator': {
      const t = { ...current } as VentilatorTelemetry;
      if (inUse) {
        t.tidalVolumeMl = drift(t.tidalVolumeMl, 10, 300, 700);
        t.peepCmH2O = drift(t.peepCmH2O, 0.3, 3, 15);
        t.fiO2Pct = drift(t.fiO2Pct, 1, 21, 100);
        t.peakPressureCmH2O = drift(t.peakPressureCmH2O, 1, 10, 45);
        t.minuteVentilationL = (t.tidalVolumeMl * t.setRespRate) / 1000;
      }
      const alarms: AlarmCode[] = [];
      if (t.peakPressureCmH2O > 40) alarms.push('high-pressure');
      if (t.tidalVolumeMl < 350) alarms.push('low-volume');
      t.alarms = alarms;
      return t;
    }

    case 'ImagingMachine': {
      const t = { ...current } as ImagingMachineTelemetry;
      t.lastCalibrationMinutes += dt;
      if (inUse) {
        t.kvp = drift(t.kvp, 2, 80, 140);
        t.radiationDoseMgy += Math.random() * 0.1 * dt;
        // Cycle through scan statuses slowly
        if (Math.random() < 0.02) {
          const idx = SCAN_STATUSES.indexOf(t.scanStatus);
          t.scanStatus = SCAN_STATUSES[(idx + 1) % SCAN_STATUSES.length];
        }
      } else {
        t.scanStatus = 'idle';
      }
      const alarms: AlarmCode[] = [];
      if (t.lastCalibrationMinutes > 240) alarms.push('calibration-due');
      if (t.radiationDoseMgy > 8) alarms.push('high-dose');
      t.alarms = alarms;
      return t;
    }

    case 'LabAnalyzer': {
      const t = { ...current } as LabAnalyzerTelemetry;
      t.lastCalibrationMinutes += dt;
      if (inUse) {
        t.runStatus = 'running';
        t.reagentLevelPct = Math.max(0, t.reagentLevelPct - 0.02 * dt);
        t.samplesProcessed += Math.random() < 0.1 ? 1 : 0;
        t.samplesQueued = Math.max(0, t.samplesQueued + (Math.random() < 0.05 ? 1 : -0));
      } else {
        t.runStatus = 'idle';
      }
      const alarms: AlarmCode[] = [];
      if (t.reagentLevelPct < 15) alarms.push('reagent-low');
      if (t.lastCalibrationMinutes > 360) alarms.push('calibration-due');
      // runStatus could be set to 'error' externally (e.g. adapter snapshot)
      const runStatus: string = t.runStatus;
      if (runStatus === 'error') alarms.push('error');
      t.alarms = alarms;
      return t;
    }
  }
}
