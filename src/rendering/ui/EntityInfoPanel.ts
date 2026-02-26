import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { GAME_WIDTH, PANEL_WIDTH } from '../../config/GameConfig';

export class EntityInfoPanel {
  private scene: Phaser.Scene;
  private infoText: Phaser.GameObjects.Text;
  private maxWidth: number;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.maxWidth = GAME_WIDTH - PANEL_WIDTH - 290;

    this.infoText = scene.add.text(280, 58, '', {
      fontSize: '12px',
      fontFamily: 'monospace',
      color: '#ffff88',
    }).setScrollFactor(0).setDepth(101);
  }

  update(sim: SimulationEngine, selectedId: string | null): void {
    if (!selectedId) {
      this.infoText.setText('');
      return;
    }

    // Check people first
    const people = sim.getAllPeople();
    const person = people.find((p) => p.id === selectedId);
    if (person) {
      let line = `${person.name} — ${person.type} ${person.state}`;

      if (person.type === 'patient') {
        const patient = sim.patients.get(person.id);
        if (patient) {
          if (patient.complaint) line += ` | Complaint: ${patient.complaint}`;
          if (patient.diagnosis) line += ` | Dx: ${patient.diagnosis}`;
          line += ` | Wait: ${Math.round(patient.waitTime)}m`;
        }
      }

      const maxChars = Math.floor(this.maxWidth / 7.2);
      if (line.length > maxChars) line = line.substring(0, maxChars - 1) + '…';
      this.infoText.setText(line);
      return;
    }

    // Check devices — show rich telemetry inline
    const device = sim.getDevice(selectedId);
    if (device) {
      const t = device.telemetry;
      let line = `${device.label} — ${device.state}`;

      if (device.isCompromised) line += ' [COMPROMISED]';

      switch (t.deviceType) {
        case 'InfusionPump':
          line += ` | Rate: ${t.rateMLperHr.toFixed(1)} mL/hr | Infused: ${t.volumeInfused.toFixed(0)} mL`;
          break;
        case 'Monitor':
          line += ` | HR: ${Math.round(t.heartRate)} | SpO2: ${t.spo2.toFixed(0)}%`;
          break;
        case 'Ventilator':
          line += ` | TV: ${Math.round(t.tidalVolumeMl)} mL | PEEP: ${t.peepCmH2O.toFixed(1)} | FiO2: ${Math.round(t.fiO2Pct)}%`;
          break;
        case 'ImagingMachine':
          line += ` | Scan: ${t.scanStatus} | kVp: ${Math.round(t.kvp)}`;
          break;
        case 'LabAnalyzer':
          line += ` | Reagent: ${Math.round(t.reagentLevelPct)}% | Queue: ${t.samplesQueued}`;
          break;
      }

      const maxChars = Math.floor(this.maxWidth / 7.2);
      if (line.length > maxChars) line = line.substring(0, maxChars - 1) + '…';
      this.infoText.setColor(device.isCompromised ? '#ff4444' : '#ffff88').setText(line);
      return;
    }

    this.infoText.setText('');
  }
}
