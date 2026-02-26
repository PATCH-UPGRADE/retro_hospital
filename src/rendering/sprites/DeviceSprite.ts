import Phaser from 'phaser';
import { TILE_SIZE } from '../../config/GameConfig';

const LIVE_BORDER_COLOR = 0x44ff88;

export class DeviceSprite {
  readonly sprite: Phaser.GameObjects.Image;
  readonly id: string;
  private liveBorder: Phaser.GameObjects.Rectangle;
  private wasLive = false;

  constructor(scene: Phaser.Scene, id: string, deviceType: string, x: number, y: number) {
    this.id = id;
    const px = x * TILE_SIZE + TILE_SIZE / 2;
    const py = y * TILE_SIZE + TILE_SIZE / 2 - TILE_SIZE;

    // Glowing border (hidden by default, shown when adapter is connected)
    this.liveBorder = scene.add.rectangle(px, py, TILE_SIZE + 4, TILE_SIZE + 4)
      .setStrokeStyle(2, LIVE_BORDER_COLOR, 1)
      .setFillStyle(LIVE_BORDER_COLOR, 0.08)
      .setDepth(4)
      .setVisible(false);

    this.sprite = scene.add.image(px, py, `device_${deviceType}`)
      .setDepth(5)
      .setInteractive();
  }

  update(x: number, y: number, state: string, hasAdapter: boolean = false): void {
    const px = x * TILE_SIZE + TILE_SIZE / 2;
    const py = y * TILE_SIZE + TILE_SIZE / 2 - TILE_SIZE;
    this.sprite.setPosition(px, py);
    this.liveBorder.setPosition(px, py);

    // Visual feedback for device state
    switch (state) {
      case 'InUse':
        this.sprite.setAlpha(1);
        this.sprite.clearTint();
        break;
      case 'Maintenance':
        this.sprite.setAlpha(0.5);
        this.sprite.clearTint();
        break;
      case 'Broken':
        this.sprite.setAlpha(0.3);
        this.sprite.setTint(0xff0000);
        break;
      default:
        this.sprite.setAlpha(0.8);
        this.sprite.clearTint();
    }

    // Live adapter border — subtle green glow with slow pulse
    this.liveBorder.setVisible(hasAdapter);
    if (hasAdapter) {
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 800);
      this.liveBorder.setAlpha(0.3 + 0.4 * pulse);
    }
  }

  destroy(): void {
    this.liveBorder.destroy();
    this.sprite.destroy();
  }
}
