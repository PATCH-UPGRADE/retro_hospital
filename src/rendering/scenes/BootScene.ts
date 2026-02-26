import Phaser from 'phaser';
import { TILE_SIZE } from '../../config/GameConfig';
import { ROOM_COLORS, RoomType } from '../../simulation/hospital/RoomType';
import { DEVICE_COLORS, DeviceType } from '../../simulation/devices/DeviceType';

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
    // Room tiles - colored squares
    for (const [type, color] of Object.entries(ROOM_COLORS)) {
      const gfx = this.add.graphics();
      gfx.fillStyle(color, 0.6);
      gfx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
      gfx.lineStyle(1, 0x333333, 0.3);
      gfx.strokeRect(0, 0, TILE_SIZE, TILE_SIZE);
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
    const personTypes: Record<string, number> = {
      patient: 0x44aaff,
      doctor: 0xffffff,
      nurse: 0x44ff88,
      receptionist: 0xff88cc,
      technician: 0xffaa44,
    };

    const size = 20;
    for (const [type, color] of Object.entries(personTypes)) {
      const gfx = this.add.graphics();
      // Body (circle)
      gfx.fillStyle(color, 1);
      gfx.fillCircle(size / 2, size / 2 + 4, size / 2 - 2);
      // Head (smaller circle)
      gfx.fillStyle(0xffddaa, 1);
      gfx.fillCircle(size / 2, 4, 4);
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
    for (const [type, color] of Object.entries(DEVICE_COLORS)) {
      const gfx = this.add.graphics();
      gfx.fillStyle(color, 0.9);
      gfx.fillRect(2, 2, size - 4, size - 4);
      gfx.lineStyle(2, 0xffffff, 0.5);
      gfx.strokeRect(2, 2, size - 4, size - 4);
      // Cross icon
      gfx.lineStyle(2, 0xffffff, 0.8);
      gfx.lineBetween(size / 2, 6, size / 2, size - 6);
      gfx.lineBetween(6, size / 2, size - 6, size / 2);
      gfx.generateTexture(`device_${type}`, size, size);
      gfx.destroy();
    }
  }
}
