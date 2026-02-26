import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH } from '../../config/GameConfig';

const CHAR_COUNT = 200;
const DURATION = 2000;
const FONT_SIZES = [13, 16, 19, 21, 24];

const RED_COLORS = ['#ff2222', '#ff4444', '#ff6644'];
const BLUE_COLORS = ['#2288ff', '#44aaff', '#66ccff'];

interface FallingChar {
  text: Phaser.GameObjects.Text;
  speed: number;
}

export class CyberWipeEffect {
  private scene: Phaser.Scene;
  private color: 'red' | 'blue';

  constructor(scene: Phaser.Scene, color: 'red' | 'blue') {
    this.scene = scene;
    this.color = color;
  }

  play(): void {
    const scene = this.scene;
    const viewWidth = GAME_WIDTH - PANEL_WIDTH;

    const container = scene.add.container(0, 0).setDepth(600).setScrollFactor(0);

    // Semi-transparent backdrop
    const backdropColor = this.color === 'red' ? 0xff0000 : 0x2288ff;
    const backdrop = scene.add.rectangle(viewWidth / 2, GAME_HEIGHT / 2, viewWidth, GAME_HEIGHT, backdropColor, 0)
      .setScrollFactor(0);
    container.add(backdrop);

    // Fade in backdrop
    scene.tweens.add({
      targets: backdrop,
      alpha: { from: 0, to: 0.12 },
      duration: 300,
      yoyo: true,
      hold: DURATION - 600,
    });

    const palette = this.color === 'red' ? RED_COLORS : BLUE_COLORS;
    const chars: FallingChar[] = [];

    // Red rains upward, green rains downward
    const goingUp = this.color === 'red';

    // Spawn binary characters
    for (let i = 0; i < CHAR_COUNT; i++) {
      const char = Math.random() > 0.5 ? '1' : '0';
      const fontSize = FONT_SIZES[Math.floor(Math.random() * FONT_SIZES.length)];
      const color = palette[Math.floor(Math.random() * palette.length)];
      const x = Math.random() * viewWidth;
      const startY = goingUp
        ? GAME_HEIGHT + Math.random() * GAME_HEIGHT * 0.8  // stagger below screen
        : -(Math.random() * GAME_HEIGHT * 0.8);            // stagger above screen
      const alpha = 0.3 + Math.random() * 0.7;
      const speed = 150 + Math.random() * 350; // pixels per second

      const text = scene.add.text(x, startY, char, {
        fontSize: `${fontSize}px`,
        fontFamily: 'monospace',
        color,
      }).setAlpha(alpha).setScrollFactor(0);

      container.add(text);
      chars.push({ text, speed });
    }

    // Animate characters moving
    const direction = goingUp ? -1 : 1;
    const updateEvent = scene.time.addEvent({
      delay: 16,
      loop: true,
      callback: () => {
        const dt = 16 / 1000;
        for (const c of chars) {
          c.text.y += c.speed * dt * direction;
        }
      },
    });

    // Clean up after duration
    scene.time.delayedCall(DURATION, () => {
      updateEvent.destroy();
      scene.tweens.add({
        targets: container,
        alpha: 0,
        duration: 300,
        onComplete: () => {
          container.destroy(true);
        },
      });
    });
  }
}
