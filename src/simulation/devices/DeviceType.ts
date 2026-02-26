export enum DeviceType {
  Monitor = 'Monitor',
  Ventilator = 'Ventilator',
  ImagingMachine = 'ImagingMachine',
  InfusionPump = 'InfusionPump',
  LabAnalyzer = 'LabAnalyzer',
}

export const DEVICE_COLORS: Record<DeviceType, number> = {
  [DeviceType.Monitor]: 0x00ff88,
  [DeviceType.Ventilator]: 0x0088ff,
  [DeviceType.ImagingMachine]: 0xff8800,
  [DeviceType.InfusionPump]: 0xff00ff,
  [DeviceType.LabAnalyzer]: 0x44ffff,
};
