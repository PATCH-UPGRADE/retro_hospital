import Phaser from 'phaser';
import { TILE_SIZE } from '../../config/GameConfig';
import { ROOM_COLORS, RoomType } from '../../simulation/hospital/RoomType';
import { DEVICE_COLORS, DeviceType } from '../../simulation/devices/DeviceType';

type DrawFn = (gfx: Phaser.GameObjects.Graphics, w: number, h: number) => void;

// Generated via a local Qwen3-Coder + Gemma vision critique loop
// (tools/asset-loop/), spot-checked and hand-corrected where the loop's own
// judgment was wrong. See tools/asset-loop/runs/ for the full iteration
// history behind each sprite/tile/icon below.

const PERSON_DRAWERS: Record<string, DrawFn> = {
  doctor: (gfx) => {
    gfx.fillStyle(0xffffff, 1);
    gfx.fillRect(4, 8, 12, 12);
    gfx.fillStyle(0xffffff, 1);
    gfx.fillRect(8, 6, 4, 2);
    gfx.fillStyle(0x000000, 1);
    gfx.fillRect(9, 9, 1, 3);
    gfx.fillRect(9, 11, 2, 1);
    gfx.fillStyle(0x000000, 1);
    gfx.fillRect(10, 12, 2, 2);
    gfx.fillStyle(0xf9d7b8, 1);
    gfx.fillCircle(10, 4, 3);
    gfx.lineStyle(1, 0x000000, 1);
    gfx.strokeCircle(10, 4, 3);
  },
  nurse: (gfx) => {
    gfx.fillStyle(0xf9d7b8, 1);
    gfx.fillEllipse(10, 5, 6, 4);
    gfx.fillStyle(0x4caf50, 1);
    gfx.fillEllipse(10, 4, 7, 3);
    gfx.fillStyle(0x81c784, 1);
    gfx.fillEllipse(10, 3.5, 5, 2);
    gfx.fillStyle(0x4caf50, 1);
    gfx.fillRoundedRect(4, 8, 12, 10, 2);
    gfx.fillStyle(0x81c784, 1);
    gfx.fillRoundedRect(4, 8, 12, 2, 2);
    gfx.fillStyle(0x388e3c, 1);
    gfx.fillRoundedRect(4, 16, 12, 2, 2);
    gfx.fillStyle(0xffffff, 1);
    gfx.fillRoundedRect(9, 10, 2, 4, 1);
    gfx.fillRoundedRect(8, 11, 4, 2, 1);
    gfx.fillStyle(0xf5f5f5, 1);
    gfx.fillRoundedRect(9, 10, 1, 3, 0);
    gfx.fillRoundedRect(8, 11, 2, 1, 0);
  },
  patient: (gfx) => {
    gfx.fillStyle(0xb0d8ff, 1);
    gfx.fillRect(4, 6, 12, 12);
    gfx.fillStyle(0x4a90e2, 1);
    gfx.fillRect(10, 6, 2, 12);
    gfx.fillStyle(0xd2b48c, 1);
    gfx.fillCircle(10, 4, 3);
    gfx.fillStyle(0x8b4513, 1);
    gfx.fillRect(8, 2, 4, 1);
    gfx.fillStyle(0xffffff, 1);
    gfx.fillRect(4, 12, 1, 2);
  },
  receptionist: (gfx) => {
    gfx.fillStyle(0xf9d7b8, 1);
    gfx.fillCircle(10, 8, 4);
    gfx.fillStyle(0x000000, 1);
    gfx.fillRect(12, 7, 2, 1);
    gfx.lineStyle(1, 0x000000, 1);
    gfx.beginPath();
    gfx.moveTo(13, 8);
    gfx.lineTo(13, 9);
    gfx.strokePath();
    gfx.fillStyle(0xf48fb1, 1);
    gfx.fillRect(7, 12, 6, 8);
    gfx.fillStyle(0xf9d7b8, 1);
    gfx.fillTriangle(8, 12, 12, 12, 10, 14);
    gfx.fillStyle(0xf9d7b8, 1);
    gfx.fillRect(5, 13, 2, 4);
    gfx.fillRect(13, 13, 2, 4);
    gfx.fillStyle(0xf9d7b8, 1);
    gfx.fillRect(8, 20, 2, 4);
    gfx.fillRect(10, 20, 2, 4);
    gfx.fillStyle(0x333333, 1);
    gfx.fillRect(8, 24, 2, 1);
    gfx.fillRect(10, 24, 2, 1);
  },
  technician: (gfx) => {
    gfx.fillStyle(0xff8c00, 1);
    gfx.fillRect(4, 8, 12, 12);
    gfx.fillStyle(0xffd7b5, 1);
    gfx.fillRect(7, 4, 6, 6);
    gfx.fillStyle(0xffd7b5, 1);
    gfx.fillRect(3, 9, 2, 2);
    gfx.fillRect(15, 9, 2, 2);
    gfx.fillStyle(0xda6d00, 1);
    gfx.fillRect(4, 8, 12, 1);
    gfx.fillStyle(0xffa500, 1);
    gfx.fillRect(4, 8, 12, 1);
    gfx.fillStyle(0xda6d00, 1);
    gfx.fillRect(4, 19, 12, 1);
    gfx.fillStyle(0xc0c0c0, 1);
    gfx.fillRect(16, 10, 2, 3);
    gfx.fillRect(14, 11, 2, 2);
  },
};

const TILE_DRAWERS: Record<RoomType, DrawFn> = {
  [RoomType.ER]: (gfx) => {
    gfx.fillStyle(0xff5533, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0xff9977, 1);
    for (let i = 0; i < 32; i += 4) {
      gfx.lineBetween(i, 0, 0, i);
      gfx.lineBetween(32, i, i, 32);
    }
    gfx.fillStyle(0xffffff, 1);
    gfx.fillRect(2, 2, 2, 6);
    gfx.fillRect(4, 4, 6, 2);
  },
  [RoomType.OR]: (gfx) => {
    gfx.fillStyle(0x4caf50, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0x81c784, 1);
    gfx.fillRect(1, 0, 30, 1);
    gfx.fillStyle(0x388e3c, 1);
    gfx.fillRect(1, 31, 30, 1);
    gfx.fillStyle(0x388e3c, 1);
    for (let x = 8; x < 32; x += 8) gfx.fillRect(x, 1, 1, 30);
    for (let y = 8; y < 32; y += 8) gfx.fillRect(1, y, 30, 1);
  },
  [RoomType.ICU]: (gfx) => {
    gfx.fillStyle(0xff7733, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0xe66622, 1);
    for (let i = 0; i < 32; i += 4) {
      gfx.fillRect(i, 0, 1, 32);
      gfx.fillRect(0, i, 32, 1);
    }
    gfx.fillStyle(0x4285f4, 1);
    gfx.fillRect(3, 15, 26, 1);
    gfx.fillStyle(0xff9955, 1);
    gfx.fillRect(3, 2, 26, 1);
    gfx.fillStyle(0xcc5511, 1);
    gfx.fillRect(3, 30, 26, 1);
    gfx.fillStyle(0xe66622, 1);
    for (let i = 4; i < 32; i += 8) {
      for (let j = 4; j < 32; j += 8) {
        gfx.fillRect(i - 1, j, 3, 1);
        gfx.fillRect(i, j - 1, 1, 3);
      }
    }
  },
  [RoomType.ExamRoom]: (gfx) => {
    gfx.fillStyle(0x4a90e2, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0x6ab1ff, 1);
    for (let y = 8; y < 32; y += 8) gfx.fillRect(1, y, 30, 1);
    for (let x = 8; x < 32; x += 8) gfx.fillRect(x, 1, 1, 30);
    gfx.fillStyle(0x3a7bc8, 1);
    for (let y = 4; y < 32; y += 8) gfx.fillRect(2, y, 28, 1);
    for (let x = 4; x < 32; x += 8) gfx.fillRect(x, 2, 1, 28);
  },
  [RoomType.WaitingRoom]: (gfx) => {
    gfx.fillStyle(0xc0c0c0, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0xd0d0d0, 1);
    for (let y = 4; y < 30; y += 5) gfx.fillRect(2, y, 28, 1);
    for (let x = 4; x < 30; x += 5) gfx.fillRect(x, 2, 1, 28);
    gfx.fillStyle(0xb8b8b8, 1);
    for (let i = 0; i < 30; i++) {
      const x = Math.floor(Math.random() * 28) + 2;
      const y = Math.floor(Math.random() * 28) + 2;
      gfx.fillRect(x, y, 1, 1);
    }
    gfx.fillStyle(0xb0b0b0, 1);
    for (let i = 0; i < 10; i++) {
      const x = Math.floor(Math.random() * 32);
      const y = Math.floor(Math.random() * 32);
      gfx.fillRect(x, y, 1, 1);
    }
  },
  [RoomType.Pharmacy]: (gfx) => {
    gfx.fillStyle(0x8a2be2, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0x9b4dff, 1);
    gfx.fillRect(1, 1, 30, 2);
    gfx.fillStyle(0x6a1b9a, 1);
    gfx.fillRect(1, 29, 30, 2);
    gfx.fillStyle(0x7a1bc2, 1);
    for (let x = 4; x < 32; x += 8) gfx.fillRect(x, 1, 1, 30);
    for (let y = 4; y < 32; y += 8) gfx.fillRect(1, y, 30, 1);
    gfx.fillStyle(0xffffff, 1);
    gfx.fillEllipse(28, 28, 3, 2);
    gfx.fillStyle(0x6a1b9a, 1);
    gfx.fillEllipse(28, 28, 2, 1);
  },
  [RoomType.Lab]: (gfx) => {
    gfx.fillStyle(0x00aacc, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0x0088aa, 1);
    for (let x = 0; x < 32; x += 4) gfx.fillRect(x, 0, 1, 32);
    for (let y = 0; y < 32; y += 4) gfx.fillRect(0, y, 32, 1);
    gfx.fillStyle(0x33ccff, 1);
    gfx.fillRect(1, 1, 30, 2);
    gfx.fillStyle(0x0088aa, 1);
    gfx.fillTriangle(30, 31, 31, 30, 31, 31);
  },
  [RoomType.Office]: (gfx) => {
    gfx.fillStyle(0xf4d03f, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0xd4af37, 1);
    for (let y = 0; y < 32; y += 8) {
      for (let x = 0; x < 32; x += 8) {
        gfx.fillRect(x + 1, y + 1, 6, 6);
      }
    }
    gfx.fillStyle(0xb8860b, 1);
    for (let x = 0; x < 32; x += 8) gfx.fillRect(x + 1, 30, 6, 1);
    for (let y = 0; y < 32; y += 8) gfx.fillRect(30, y + 1, 1, 6);
  },
  [RoomType.Hallway]: (gfx) => {
    gfx.fillStyle(0x808080, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0x606060, 1);
    for (let y = 0; y < 32; y += 4) gfx.fillRect(0, y, 32, 2);
    gfx.fillStyle(0x909090, 1);
    for (let y = 1; y < 32; y += 4) gfx.fillRect(0, y, 32, 1);
  },
  [RoomType.Reception]: (gfx) => {
    gfx.fillStyle(0xf8c8d8, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0xf4d0e0, 1);
    for (let x = 2; x < 30; x += 4) {
      for (let y = 2; y < 30; y += 4) {
        gfx.fillRect(x, y, 1, 1);
      }
    }
    gfx.fillStyle(0xf0b8d0, 1);
    for (let x = 3; x < 32; x += 4) gfx.fillRect(x, 2, 1, 28);
    for (let y = 3; y < 32; y += 4) gfx.fillRect(2, y, 28, 1);
  },
  [RoomType.StaffRoom]: (gfx) => {
    gfx.fillStyle(0x7a9bbd, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0x6b89a7, 1);
    for (let i = 0; i < 20; i++) {
      const x = Math.floor(Math.random() * 28) + 2;
      const y = Math.floor(Math.random() * 28) + 2;
      const size = Math.random() * 2 + 1;
      gfx.fillRect(x, y, size, size);
    }
    gfx.fillStyle(0x8aa9d0, 0.3);
    for (let i = 0; i < 15; i++) {
      const x = Math.floor(Math.random() * 32);
      const y = Math.floor(Math.random() * 32);
      gfx.fillRect(x, y, 1, 1);
    }
  },
  [RoomType.Imaging]: (gfx) => {
    gfx.fillStyle(0xff8c00, 1);
    gfx.fillRect(0, 0, 32, 32);
    gfx.fillStyle(0xffa500, 1);
    gfx.fillRect(1, 0, 30, 1);
    gfx.fillRect(0, 1, 1, 30);
    gfx.fillStyle(0xcc7000, 1);
    gfx.fillRect(1, 31, 30, 1);
    gfx.fillRect(31, 1, 1, 30);
    gfx.fillStyle(0x000000, 1);
    gfx.beginPath();
    gfx.arc(30, 30, 2, 0, Math.PI / 2);
    gfx.fillPath();
  },
};

const DEVICE_DRAWERS: Record<DeviceType, DrawFn> = {
  [DeviceType.Monitor]: (gfx) => {
    gfx.fillStyle(0x00cc66);
    gfx.fillRect(4, 4, 16, 16);
    gfx.fillStyle(0x00ff99);
    gfx.fillRect(4, 4, 16, 2);
    gfx.fillStyle(0x009955);
    gfx.fillRect(4, 18, 16, 2);
    gfx.fillStyle(0x003322);
    gfx.fillRect(8, 8, 8, 8);
    gfx.fillStyle(0x006644);
    gfx.fillRect(8, 8, 8, 1);
    gfx.lineStyle(1, 0xffffff);
    gfx.beginPath();
    gfx.moveTo(9, 13);
    gfx.lineTo(11, 11);
    gfx.lineTo(13, 13);
    gfx.lineTo(15, 11);
    gfx.strokePath();
    gfx.fillStyle(0x002211);
    gfx.fillCircle(7, 19, 2);
    gfx.fillCircle(17, 19, 2);
  },
  [DeviceType.Ventilator]: (gfx) => {
    gfx.fillStyle(0x0088ff);
    gfx.fillRect(4, 2, 16, 20);
    gfx.lineStyle(1, 0x004488);
    gfx.strokeRect(4, 2, 16, 20);
    gfx.fillStyle(0x33aaff);
    gfx.fillRect(4, 2, 16, 1);
    gfx.fillRect(4, 2, 1, 20);
    gfx.fillStyle(0x0066cc);
    gfx.fillRect(4, 21, 16, 1);
    gfx.fillRect(19, 2, 1, 20);
    gfx.fillStyle(0xffffff);
    gfx.fillRect(8, 6, 8, 4);
    gfx.lineStyle(1, 0x004488);
    gfx.strokeRect(8, 6, 8, 4);
    gfx.fillStyle(0x66ccff);
    gfx.fillCircle(10, 14, 2);
    gfx.lineStyle(1, 0x004488);
    gfx.strokeCircle(10, 14, 2);
    gfx.fillStyle(0x66ccff);
    gfx.fillCircle(14, 14, 2);
    gfx.lineStyle(1, 0x004488);
    gfx.strokeCircle(14, 14, 2);
  },
  [DeviceType.ImagingMachine]: (gfx) => {
    gfx.fillStyle(0xff8800);
    gfx.fillRect(4, 4, 16, 16);
    gfx.fillStyle(0xcc6600);
    gfx.fillRect(4, 4, 16, 2);
    gfx.fillRect(4, 4, 2, 16);
    gfx.fillStyle(0xffaa33);
    gfx.fillRect(18, 4, 2, 16);
    gfx.fillRect(4, 18, 16, 2);
    gfx.fillStyle(0x994400);
    gfx.fillRect(6, 16, 12, 2);
    gfx.fillStyle(0x333333);
    gfx.beginPath();
    gfx.arc(12, 12, 8, 0, Math.PI * 2);
    gfx.fillPath();
    gfx.fillStyle(0x666666);
    gfx.beginPath();
    gfx.arc(12, 12, 6, 0, Math.PI * 2);
    gfx.fillPath();
    gfx.fillStyle(0x444444);
    gfx.beginPath();
    gfx.arc(13, 11, 3, 0, Math.PI * 2);
    gfx.fillPath();
    gfx.fillStyle(0x999999);
    gfx.fillRect(8, 8, 8, 8);
    gfx.fillStyle(0xffaa33);
    gfx.fillRect(9, 9, 6, 6);
  },
  [DeviceType.InfusionPump]: (gfx) => {
    gfx.fillStyle(0xff00ff, 1);
    gfx.fillRect(4, 4, 16, 16);
    gfx.fillStyle(0xff66ff, 1);
    gfx.fillRect(4, 4, 16, 2);
    gfx.fillStyle(0xcc00cc, 1);
    gfx.fillRect(4, 18, 16, 2);
    gfx.fillStyle(0xcc00cc, 1);
    gfx.fillRect(4, 4, 2, 16);
    gfx.fillStyle(0xff66ff, 1);
    gfx.fillRect(18, 4, 2, 16);
    gfx.lineStyle(1, 0x00ffff, 1);
    gfx.lineBetween(10, 6, 10, 16);
    gfx.lineBetween(14, 6, 14, 16);
    gfx.lineStyle(1, 0x66ffff, 1);
    gfx.lineBetween(11, 6, 11, 16);
    gfx.lineBetween(15, 6, 15, 16);
    gfx.fillStyle(0x0088ff, 1);
    gfx.fillRect(6, 6, 12, 4);
    gfx.fillStyle(0x66ccff, 1);
    gfx.fillRect(6, 6, 12, 1);
    gfx.fillStyle(0x0044aa, 1);
    gfx.fillRect(8, 12, 8, 2);
  },
  [DeviceType.LabAnalyzer]: (gfx) => {
    gfx.fillStyle(0x44ffff).fillRect(3, 7, 18, 10);
    gfx.fillStyle(0x88ffff).fillRect(3, 7, 18, 2);
    gfx.fillStyle(0x009999).fillRect(3, 15, 18, 2);
    gfx.lineStyle(1, 0x006666);
    gfx.strokeRect(3, 7, 18, 10);
    gfx.fillStyle(0x006666).fillRect(6, 9, 3, 3);
    gfx.fillStyle(0x006666).fillRect(11, 9, 3, 3);
    gfx.fillStyle(0x006666).fillRect(16, 9, 3, 3);
    gfx.fillStyle(0x009999).fillRect(6, 9, 3, 1);
    gfx.fillStyle(0x009999).fillRect(11, 9, 3, 1);
    gfx.fillStyle(0x009999).fillRect(16, 9, 3, 1);
    gfx.fillStyle(0x009999).fillRect(3, 7, 2, 10);
    gfx.fillStyle(0x88ffff).fillRect(19, 7, 2, 10);
  },
};

/** Generates all placeholder sprite assets programmatically */
export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    // Nothing to load from disk - we generate everything
  }

  create(): void {
    this.generateTileTextures();
    this.generatePersonTextures();
    this.generateDeviceTextures();
    this.generateCyberThreatTextures();
    this.scene.start('HospitalScene');
  }

  private generateTileTextures(): void {
    // Room tiles
    for (const type of Object.keys(ROOM_COLORS) as RoomType[]) {
      const gfx = this.add.graphics();
      TILE_DRAWERS[type](gfx, TILE_SIZE, TILE_SIZE);
      gfx.generateTexture(`tile_${type}`, TILE_SIZE, TILE_SIZE);
      gfx.destroy();
    }

    // Wall tile
    const wallGfx = this.add.graphics();
    wallGfx.fillStyle(0x222244, 1);
    wallGfx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
    wallGfx.generateTexture('tile_wall', TILE_SIZE, TILE_SIZE);
    wallGfx.destroy();

    // Hallway tile
    const hallGfx = this.add.graphics();
    hallGfx.fillStyle(0x555577, 0.8);
    hallGfx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
    hallGfx.lineStyle(1, 0x333355, 0.3);
    hallGfx.strokeRect(0, 0, TILE_SIZE, TILE_SIZE);
    hallGfx.generateTexture('tile_hallway', TILE_SIZE, TILE_SIZE);
    hallGfx.destroy();
  }

  private generatePersonTextures(): void {
    const size = 20;
    for (const [type, draw] of Object.entries(PERSON_DRAWERS)) {
      const gfx = this.add.graphics();
      draw(gfx, size, size + 4);
      gfx.generateTexture(`person_${type}`, size, size + 4);
      gfx.destroy();
    }
  }

  private generateCyberThreatTextures(): void {
    const size = 32;
    const gfx = this.add.graphics();

    // Organic multi-tongue flame shape using overlapping ellipses
    const cx = size / 2;

    // Base glow — wide ellipse at bottom, dark orange
    gfx.fillStyle(0xcc4400, 0.7);
    gfx.fillEllipse(cx, size - 8, 22, 14);

    // Left flame tongue — tall narrow, offset left, orange-red
    gfx.fillStyle(0xff3300, 0.9);
    gfx.fillEllipse(cx - 5, size - 16, 8, 20);

    // Right flame tongue — medium height, offset right, red-orange
    gfx.fillStyle(0xff4400, 0.85);
    gfx.fillEllipse(cx + 4, size - 14, 7, 16);

    // Center flame tongue — tallest, bright orange-yellow
    gfx.fillStyle(0xff8800, 1);
    gfx.fillEllipse(cx, size - 18, 10, 24);

    // Inner core — bright white-hot at base center
    gfx.fillStyle(0xffdd44, 0.9);
    gfx.fillEllipse(cx, size - 8, 8, 8);
    gfx.fillStyle(0xffffff, 0.6);
    gfx.fillEllipse(cx, size - 7, 4, 5);

    // Tip accents — small yellow circles at top of each tongue
    gfx.fillStyle(0xffee00, 0.8);
    gfx.fillCircle(cx - 4, 5, 2);
    gfx.fillCircle(cx + 1, 3, 2);
    gfx.fillCircle(cx + 5, 7, 1.5);

    gfx.generateTexture('cyber_fire', size, size);
    gfx.destroy();

    // Warning exclamation badge (used in panel)
    const badgeGfx = this.add.graphics();
    badgeGfx.fillStyle(0xff2222, 1);
    badgeGfx.fillRect(0, 0, 16, 16);
    badgeGfx.fillStyle(0xffffff, 1);
    badgeGfx.fillRect(6, 2, 4, 8);
    badgeGfx.fillRect(6, 12, 4, 3);
    badgeGfx.generateTexture('cyber_badge', 16, 16);
    badgeGfx.destroy();
  }

  private generateDeviceTextures(): void {
    const size = 24;
    for (const type of Object.keys(DEVICE_COLORS) as DeviceType[]) {
      const gfx = this.add.graphics();
      DEVICE_DRAWERS[type](gfx, size, size);
      gfx.generateTexture(`device_${type}`, size, size);
      gfx.destroy();
    }
  }
}
