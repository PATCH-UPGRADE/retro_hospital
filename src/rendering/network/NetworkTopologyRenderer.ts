import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { ROOM_TO_SEGMENT, SEGMENT_COLORS, VLANSegmentId } from '../../simulation/network/NetworkTypes';
import { TILE_SIZE } from '../../config/GameConfig';
import { ROOM_DEFINITIONS, MAP_WIDTH } from '../../config/HospitalLayout';

const STATUS_COLORS: Record<string, number> = {
  online:   0x22cc55,
  degraded: 0xffaa00,
  offline:  0xff2222,
};

const ICON_SIZE = 10;
const FLAT_LINE_COLOR = 0x8899ff;

/**
 * Renders per-room network status icons and topology lines connecting each
 * room to a central IT hub node.
 *
 * - Icons: small square in top-left corner of each room; border = segment
 *   color, fill = status color (green/amber/red).
 * - Lines: from room center to hub, colored by segment (flat = single color).
 * - Hub: small labeled rectangle in the y=6 hallway, right side of map.
 */
export class NetworkTopologyRenderer {
  private linesGraphics: Phaser.GameObjects.Graphics;
  private iconGraphics: Phaser.GameObjects.Graphics;
  private hubGraphic: Phaser.GameObjects.Graphics;
  private hubLabel: Phaser.GameObjects.Text;
  private legendObjects: Phaser.GameObjects.GameObject[] = [];

  /** Hub pixel center */
  private readonly hubPx: number;
  private readonly hubPy: number;

  constructor(scene: Phaser.Scene) {
    // IT hub: right-side hallway at y=6, x=26 tile → pixel center
    this.hubPx = 26 * TILE_SIZE + TILE_SIZE / 2;  // 848
    this.hubPy = 6  * TILE_SIZE + TILE_SIZE / 2;  // 208

    // Lines drawn behind icons
    this.linesGraphics = scene.add.graphics().setDepth(6);

    // Icons drawn on top of lines
    this.iconGraphics = scene.add.graphics().setDepth(8);

    // Hub node + label
    this.hubGraphic = scene.add.graphics().setDepth(8);

    this.hubLabel = scene.add.text(this.hubPx, this.hubPy, 'IT', {
      fontSize: '8px',
      fontFamily: 'monospace',
      color: '#aaaacc',
      fontStyle: 'bold',
    }).setOrigin(0.5, 0.5).setDepth(50);

    this.buildLegend(scene);
  }

  private buildLegend(scene: Phaser.Scene): void {
    const x = MAP_WIDTH * TILE_SIZE + 16;  // 16px right of map edge
    let y = 20;
    const swatch = 8;
    const rowH = 14;
    const g = scene.add.graphics().setDepth(49);
    this.legendObjects.push(g);

    const addText = (tx: number, ty: number, str: string, color = '#aaaacc'): void => {
      const t = scene.add.text(tx, ty, str, {
        fontSize: '10px', fontFamily: 'monospace', color,
      }).setDepth(50);
      this.legendObjects.push(t);
    };

    // ── Header ──────────────────────────────────────────────────────────
    addText(x, y, 'NETWORK', '#8888bb');
    y += 13;
    g.lineStyle(1, 0x444466, 1);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 90, y); g.strokePath();
    y += 6;

    // ── Segments ────────────────────────────────────────────────────────
    addText(x, y, 'Segments', '#666688');
    y += rowH;

    const segments: [string, number][] = [
      ['Admin',    SEGMENT_COLORS.admin],
      ['Clinical', SEGMENT_COLORS.clinical],
      ['ICU / OR', SEGMENT_COLORS['icu-or']],
      ['Imaging',  SEGMENT_COLORS.imaging],
      ['Lab',      SEGMENT_COLORS.lab],
    ];

    for (const [label, color] of segments) {
      g.fillStyle(color, 0.85);
      g.fillRect(x, y, swatch, swatch);
      addText(x + swatch + 5, y - 1, label, '#aaaacc');
      y += rowH;
    }

    y += 4;
    g.lineStyle(1, 0x444466, 1);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 90, y); g.strokePath();
    y += 6;

    // ── Status ──────────────────────────────────────────────────────────
    addText(x, y, 'Status', '#666688');
    y += rowH;

    const statuses: [string, number][] = [
      ['Online',   STATUS_COLORS.online],
      ['Degraded', STATUS_COLORS.degraded],
      ['Offline',  STATUS_COLORS.offline],
    ];

    for (const [label, color] of statuses) {
      g.fillStyle(color, 0.9);
      g.fillRect(x, y, swatch, swatch);
      addText(x + swatch + 5, y - 1, label, '#aaaacc');
      y += rowH;
    }
  }

  /**
   * Redraw all lines and icons to reflect current network state.
   * Call every ~30 frames from HospitalScene.
   */
  update(sim: SimulationEngine, time: number): void {
    this.linesGraphics.clear();
    this.iconGraphics.clear();
    this.hubGraphic.clear();

    for (const roomDef of ROOM_DEFINITIONS) {
      const segmentId = ROOM_TO_SEGMENT[roomDef.id] as VLANSegmentId | undefined;
      if (!segmentId) continue;

      // Segment state (use 'all' key in flat mode)
      const mode = sim.getNetworkMode();
      const stateKey = mode === 'flat' ? 'all' : segmentId;
      const segState = sim.getNetworkSegmentState(stateKey);

      const segColor = mode === 'flat' ? FLAT_LINE_COLOR : SEGMENT_COLORS[segmentId];
      const statusColor = STATUS_COLORS[segState] ?? STATUS_COLORS.online;

      // ── Topology line ──────────────────────────────────────────────────
      const rx = (roomDef.x + roomDef.width  / 2) * TILE_SIZE;
      const ry = (roomDef.y + roomDef.height / 2) * TILE_SIZE;

      const lineAlpha = segState === 'offline' ? 0.85
        : segState === 'degraded' ? 0.65
        : 0.35;

      // L-shaped route: horizontal to hub column, then vertical to hub row
      this.linesGraphics.lineStyle(2.5, segColor, lineAlpha);
      this.linesGraphics.beginPath();
      this.linesGraphics.moveTo(rx, ry);
      this.linesGraphics.lineTo(this.hubPx, ry);         // horizontal leg
      this.linesGraphics.lineTo(this.hubPx, this.hubPy); // vertical leg
      this.linesGraphics.strokePath();

      // ── Room status icon ───────────────────────────────────────────────
      const ix = roomDef.x * TILE_SIZE + 2;
      const iy = roomDef.y * TILE_SIZE + 2;

      // Fill: status color
      this.iconGraphics.fillStyle(statusColor, 0.92);
      this.iconGraphics.fillRect(ix, iy, ICON_SIZE, ICON_SIZE);

      // Border: segment color
      this.iconGraphics.lineStyle(1.5, segColor, 1);
      this.iconGraphics.strokeRect(ix, iy, ICON_SIZE, ICON_SIZE);

      // Pulse the icon when degraded or offline
      if (segState !== 'online') {
        const pulse = 0.7 + 0.3 * Math.abs(Math.sin(
          time / (segState === 'offline' ? 300 : 600),
        ));
        this.iconGraphics.fillStyle(statusColor, pulse);
        this.iconGraphics.fillRect(ix + 2, iy + 2, ICON_SIZE - 4, ICON_SIZE - 4);
      }
    }

    // ── IT hub node ──────────────────────────────────────────────────────
    const hw = 18; const hh = 14;
    this.hubGraphic.fillStyle(0x1a1a3a, 1);
    this.hubGraphic.fillRect(this.hubPx - hw / 2, this.hubPy - hh / 2, hw, hh);
    this.hubGraphic.lineStyle(2, 0x6666bb, 1);
    this.hubGraphic.strokeRect(this.hubPx - hw / 2, this.hubPy - hh / 2, hw, hh);
  }

  destroy(): void {
    this.linesGraphics.destroy();
    this.iconGraphics.destroy();
    this.hubGraphic.destroy();
    this.hubLabel.destroy();
    for (const obj of this.legendObjects) obj.destroy();
  }
}
