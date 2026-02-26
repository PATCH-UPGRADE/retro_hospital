import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH, GRAPH_HEIGHT } from '../../config/GameConfig';

const BUFFER_SIZE = 200;
const SAMPLE_INTERVAL = 5; // game-minutes between samples

const SERIES: { key: string; color: number; hex: string; label?: string }[] = [
  { key: 'CheckIn', color: 0xff88cc, hex: '#ff88cc' },
  { key: 'Triage', color: 0xffaa44, hex: '#ffaa44' },
  { key: 'Waiting', color: 0xcccccc, hex: '#cccccc' },
  { key: 'Exam', color: 0x4488ff, hex: '#4488ff' },
  { key: 'Lab', color: 0x44ffff, hex: '#44ffff' },
  { key: 'ER', color: 0xff4444, hex: '#ff4444' },
  { key: 'Surgery', color: 0x44ff44, hex: '#44ff44' },
  { key: 'ICU', color: 0xff8844, hex: '#ff8844' },
  { key: 'Pharmacy', color: 0xaa44ff, hex: '#aa44ff' },
  // Device & pharmacy metrics — track operational health
  { key: 'MedsRate', color: 0xee88ff, hex: '#ee88ff', label: 'Meds/5m' },
  { key: 'DevBroken', color: 0xff2222, hex: '#ff2222', label: 'DevDown' },
];

interface DataPoint {
  time: number; // game elapsed minutes
  counts: Record<string, number>;
}

export class StatsLineGraph {
  private scene: Phaser.Scene;
  private graphics: Phaser.GameObjects.Graphics;
  private bg: Phaser.GameObjects.Rectangle;
  private legendTexts: Phaser.GameObjects.Text[] = [];

  private buffer: DataPoint[] = [];
  private lastSampleTime: number = -1;
  private dirty: boolean = true;

  // Layout
  private readonly gx: number;
  private readonly gy: number;
  private readonly gw: number;
  private readonly gh: number;
  private readonly plotLeft: number;
  private readonly plotTop: number;
  private readonly plotW: number;
  private readonly plotH: number;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.gx = 0;
    this.gy = GAME_HEIGHT - GRAPH_HEIGHT;
    this.gw = GAME_WIDTH - PANEL_WIDTH;
    this.gh = GRAPH_HEIGHT;

    // Plot area with margins for axis labels
    const marginLeft = 32;
    const marginRight = 8;
    const marginTop = 18; // space for legend
    const marginBottom = 16; // space for time labels

    this.plotLeft = this.gx + marginLeft;
    this.plotTop = this.gy + marginTop;
    this.plotW = this.gw - marginLeft - marginRight;
    this.plotH = this.gh - marginTop - marginBottom;

    // Background
    this.bg = scene.add.rectangle(
      this.gx + this.gw / 2, this.gy + this.gh / 2,
      this.gw, this.gh, 0x0a0a1e, 0.95,
    ).setScrollFactor(0).setDepth(150);

    this.graphics = scene.add.graphics()
      .setScrollFactor(0).setDepth(151);

    // Legend strip
    this.createLegend();
  }

  private createLegend(): void {
    let lx = this.plotLeft;
    for (const s of SERIES) {
      const displayLabel = s.label ?? s.key;
      const txt = this.scene.add.text(lx, this.gy + 3, `■${displayLabel}`, {
        fontSize: '9px',
        fontFamily: 'monospace',
        color: s.hex,
      }).setScrollFactor(0).setDepth(152);
      this.legendTexts.push(txt);
      lx += txt.width + 8;
    }
  }

  update(sim: SimulationEngine): void {
    const elapsed = sim.clock.elapsed;

    // Sample at interval — only redraw when new data arrives
    if (this.lastSampleTime < 0 || elapsed - this.lastSampleTime >= SAMPLE_INTERVAL) {
      this.lastSampleTime = elapsed;
      const counts = sim.getPatientStateCounts();
      this.buffer.push({ time: elapsed, counts });
      if (this.buffer.length > BUFFER_SIZE) {
        this.buffer.shift();
      }
      this.dirty = true;
    }

    if (this.dirty) {
      this.dirty = false;
      this.draw();
    }
  }

  private draw(): void {
    this.graphics.clear();

    if (this.buffer.length < 2) return;

    // Determine Y max
    let yMax = 1;
    for (const point of this.buffer) {
      for (const s of SERIES) {
        const v = point.counts[s.key] ?? 0;
        if (v > yMax) yMax = v;
      }
    }
    // Round up to nice number
    yMax = Math.ceil(yMax / 5) * 5;
    if (yMax < 5) yMax = 5;

    // Grid lines
    const gridLines = 4;
    for (let i = 0; i <= gridLines; i++) {
      const y = this.plotTop + this.plotH - (i / gridLines) * this.plotH;
      this.graphics.lineStyle(1, 0x222244, 0.5);
      this.graphics.lineBetween(this.plotLeft, y, this.plotLeft + this.plotW, y);

      // Y-axis label
      const label = Math.round((i / gridLines) * yMax).toString();
      // Use graphics for simple labels — draw small text via Phaser's bitmaptext workaround
      // Actually we'll just reuse the graphics approach and accept no y-labels or add them differently
    }

    // Y-axis labels (recreated each frame via graphics text — simpler to use existing text objects)
    // We'll draw them using the scene's text objects managed carefully
    // For simplicity, draw y-axis values as part of legend area or skip for performance
    // Let's add simple y-axis text
    this.drawYAxisLabels(yMax, gridLines);

    // Draw each series
    const n = this.buffer.length;
    const dx = this.plotW / (BUFFER_SIZE - 1);

    for (const s of SERIES) {
      this.graphics.lineStyle(1.5, s.color, 0.85);

      let started = false;
      const startIdx = BUFFER_SIZE - n;

      for (let i = 0; i < n; i++) {
        const x = this.plotLeft + (startIdx + i) * dx;
        const v = this.buffer[i].counts[s.key] ?? 0;
        const y = this.plotTop + this.plotH - (v / yMax) * this.plotH;

        if (!started) {
          this.graphics.beginPath();
          this.graphics.moveTo(x, y);
          started = true;
        } else {
          this.graphics.lineTo(x, y);
        }
      }
      if (started) {
        this.graphics.strokePath();
      }
    }

    // Border around plot area
    this.graphics.lineStyle(1, 0x333366, 0.8);
    this.graphics.strokeRect(this.plotLeft, this.plotTop, this.plotW, this.plotH);
  }

  // Persistent y-axis label texts — created once, updated each frame
  private yLabels: Phaser.GameObjects.Text[] = [];

  private drawYAxisLabels(yMax: number, gridLines: number): void {
    // Create labels on first call
    if (this.yLabels.length === 0) {
      for (let i = 0; i <= gridLines; i++) {
        const txt = this.scene.add.text(0, 0, '', {
          fontSize: '9px',
          fontFamily: 'monospace',
          color: '#666688',
        }).setScrollFactor(0).setDepth(152).setOrigin(1, 0.5);
        this.yLabels.push(txt);
      }
    }

    for (let i = 0; i <= gridLines; i++) {
      const y = this.plotTop + this.plotH - (i / gridLines) * this.plotH;
      const val = Math.round((i / gridLines) * yMax);
      if (i < this.yLabels.length) {
        this.yLabels[i].setPosition(this.plotLeft - 4, y);
        this.yLabels[i].setText(val.toString());
      }
    }
  }
}
