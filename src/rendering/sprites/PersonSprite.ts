import Phaser from 'phaser';
import { TILE_SIZE } from '../../config/GameConfig';

export class PersonSprite {
  readonly sprite: Phaser.GameObjects.Image;
  readonly id: string;
  private nameText: Phaser.GameObjects.Text;
  private stateText: Phaser.GameObjects.Text;
  private showInfo = false;

  constructor(scene: Phaser.Scene, id: string, type: string, x: number, y: number) {
    this.id = id;
    this.sprite = scene.add.image(
      x * TILE_SIZE + TILE_SIZE / 2,
      y * TILE_SIZE + TILE_SIZE / 2,
      `person_${type}`,
    ).setDepth(10).setInteractive();

    this.nameText = scene.add.text(0, 0, '', {
      fontSize: '11px',
      fontFamily: 'monospace',
      color: '#ffffff',
      stroke: '#000000',
      strokeThickness: 2,
    }).setOrigin(0.5, 1).setDepth(50).setVisible(false);

    this.stateText = scene.add.text(0, 0, '', {
      fontSize: '10px',
      fontFamily: 'monospace',
      color: '#ffff88',
      stroke: '#000000',
      strokeThickness: 2,
    }).setOrigin(0.5, 0).setDepth(50).setVisible(false);
  }

  update(x: number, y: number, state: string, name: string, offsetPx: number = 0, offsetPy: number = 0, isBlocked: boolean = false): void {
    const px = x * TILE_SIZE + TILE_SIZE / 2 + offsetPx;
    const py = y * TILE_SIZE + TILE_SIZE / 2 + offsetPy;
    this.sprite.setPosition(px, py);
    this.nameText.setPosition(px, py - 16);
    this.stateText.setPosition(px, py + 14);

    // Bright red tint when blocked (broken device, imaging offline, overloaded room)
    if (isBlocked) {
      this.sprite.setTint(0xff2222);
    } else {
      this.sprite.clearTint();
    }

    if (this.showInfo) {
      this.nameText.setText(name).setVisible(true);
      this.stateText.setText(state).setVisible(true);
    }
  }

  setShowInfo(show: boolean): void {
    this.showInfo = show;
    this.nameText.setVisible(show);
    this.stateText.setVisible(show);
  }

  destroy(): void {
    this.sprite.destroy();
    this.nameText.destroy();
    this.stateText.destroy();
  }
}
