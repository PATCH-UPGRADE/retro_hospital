export type AlarmCode =
  // InfusionPump
  | 'occlusion'
  | 'air-in-line'
  | 'near-empty'
  | 'rate-change'
  // Monitor
  | 'hr-high'
  | 'hr-low'
  | 'spo2-low'
  | 'bp-high'
  // Ventilator
  | 'high-pressure'
  | 'low-volume'
  | 'disconnect'
  // ImagingMachine
  | 'calibration-due'
  | 'high-dose'
  // LabAnalyzer
  | 'reagent-low'
  | 'error';

export interface InfusionPumpTelemetry {
  deviceType: 'InfusionPump';
  drugName: string;
  concentration: string;
  rateMLperHr: number;
  vtbi: number;
  volumeInfused: number;
  alarms: AlarmCode[];
  alarmsSupressed: boolean;
  isCompromised: boolean;
}

export interface MonitorTelemetry {
  deviceType: 'Monitor';
  heartRate: number;
  spo2: number;
  nibpSystolic: number;
  nibpDiastolic: number;
  respRate: number;
  tempCelsius: number;
  alarms: AlarmCode[];
  alarmsSupressed: boolean;
  isCompromised: boolean;
}

export interface VentilatorTelemetry {
  deviceType: 'Ventilator';
  mode: 'AC' | 'SIMV' | 'PSV' | 'CPAP';
  tidalVolumeMl: number;
  peepCmH2O: number;
  fiO2Pct: number;
  setRespRate: number;
  peakPressureCmH2O: number;
  minuteVentilationL: number;
  alarms: AlarmCode[];
  alarmsSupressed: boolean;
  isCompromised: boolean;
}

export interface ImagingMachineTelemetry {
  deviceType: 'ImagingMachine';
  subType: 'xray' | 'ct_scan';
  kvp: number;
  protocol: string;
  scanStatus: 'idle' | 'positioning' | 'scanning' | 'processing';
  radiationDoseMgy: number;
  lastCalibrationMinutes: number;
  alarms: AlarmCode[];
  alarmsSupressed: boolean;
  isCompromised: boolean;
}

export interface LabAnalyzerTelemetry {
  deviceType: 'LabAnalyzer';
  reagentLevelPct: number;
  samplesQueued: number;
  samplesProcessed: number;
  lastCalibrationMinutes: number;
  runStatus: 'idle' | 'running' | 'error';
  alarms: AlarmCode[];
  alarmsSupressed: boolean;
  isCompromised: boolean;
}

export type DeviceTelemetry =
  | InfusionPumpTelemetry
  | MonitorTelemetry
  | VentilatorTelemetry
  | ImagingMachineTelemetry
  | LabAnalyzerTelemetry;
