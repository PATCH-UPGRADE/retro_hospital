import Phaser from 'phaser';
import { RoomConfig } from '../../simulation/hospital/Room';
import { TILE_SIZE } from '../../config/GameConfig';

/**
 * Renders animated fire/warning overlays over a room when it is affected by a cyber threat.
 */
export class CyberThreatOverlay {
  private scene: Phaser.Scene;
  private sprites: Phaser.GameObjects.Image[] = [];
  private room: RoomConfig;

  constructor(scene: Phaser.Scene, room: RoomConfig) {
    this.scene = scene;
    this.room = room;
  }

  show(): void {
    if (this.sprites.length > 0) return; // already shown

    const { x, y, width, height } = this.room;
    const px = x * TILE_SIZE;
    const py = y * TILE_SIZE;
    const pw = width * TILE_SIZE;
    const ph = height * TILE_SIZE;

    // Place fire sprites at corners and center of the room
    const positions = [
      { fx: px + 8, fy: py + 8 },
      { fx: px + pw - 8, fy: py + 8 },
      { fx: px + 8, fy: py + ph - 8 },
      { fx: px + pw - 8, fy: py + ph - 8 },
    ];

    // Add a center sprite for larger rooms
    if (width >= 4 || height >= 3) {
      positions.push({ fx: px + pw / 2, fy: py + ph / 2 });
    }

    for (const { fx, fy } of positions) {
      const sprite = this.scene.add.image(fx, fy, 'cyber_fire')
        .setDepth(10)
        .setScale(0.7)
        .setAlpha(0.85);
      this.sprites.push(sprite);
    }
  }

  hide(): void {
    for (const sprite of this.sprites) {
      sprite.destroy();
    }
    this.sprites = [];
  }

  update(time: number): void {
    for (let i = 0; i < this.sprites.length; i++) {
      const sprite = this.sprites[i];
      // Flicker alpha: each sprite offset slightly in phase
      const phase = (time / 400 + i * 0.7);
      sprite.setAlpha(0.6 + 0.4 * Math.abs(Math.sin(phase)));
      // Slight Y wobble
      const baseY = this.getBaseY(i);
      sprite.setY(baseY + Math.sin(time / 300 + i) * 2);
    }
  }

  private getBaseY(index: number): number {
    const { x, y, width, height } = this.room;
    const px = x * TILE_SIZE;
    const py = y * TILE_SIZE;
    const pw = width * TILE_SIZE;
    const ph = height * TILE_SIZE;

    const positions = [
      py + 8,
      py + 8,
      py + ph - 8,
      py + ph - 8,
      py + ph / 2,
    ];
    return positions[index] ?? py + ph / 2;
  }

  get isVisible(): boolean {
    return this.sprites.length > 0;
  }
}
