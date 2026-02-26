import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH } from '../../config/GameConfig';

const OVERLAY_W = GAME_WIDTH - PANEL_WIDTH;
const CARD_W = 400;
const CARD_X = (OVERLAY_W - CARD_W) / 2;
const CARD_Y = 80;

export class ExerciseStartPanel {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;
  private _visible = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.container = scene.add.container(0, 0).setDepth(510).setScrollFactor(0).setVisible(false);

    // Backdrop
    const backdrop = scene.add.rectangle(OVERLAY_W / 2, GAME_HEIGHT / 2, OVERLAY_W, GAME_HEIGHT, 0x000000, 0.7);
    backdrop.setInteractive();
    this.container.add(backdrop);

    // Card
    const cardBg = scene.add.rectangle(CARD_X + CARD_W / 2, CARD_Y + 180, CARD_W, 360, 0x0d0d2b, 0.95);
    cardBg.setStrokeStyle(2, 0x6644aa);
    this.container.add(cardBg);

    // Title
    const title = scene.add.text(CARD_X + 20, CARD_Y + 12, 'TABLETOP EXERCISES', {
      fontSize: '16px', fontFamily: 'monospace', color: '#ffaa44', fontStyle: 'bold',
    });
    this.container.add(title);

    // Build exercise list
    const sim = scene.registry.get('sim') as SimulationEngine | undefined;
    const exercises = sim?.getAvailableExercises() ?? [];

    let y = CARD_Y + 50;
    for (const ex of exercises) {
      const nameText = scene.add.text(CARD_X + 20, y, ex.name, {
        fontSize: '14px', fontFamily: 'monospace', color: '#ffffff',
      });
      this.container.add(nameText);

      const descText = scene.add.text(CARD_X + 20, y + 20, ex.description, {
        fontSize: '11px', fontFamily: 'monospace', color: '#888899',
        wordWrap: { width: CARD_W - 100 },
      });
      this.container.add(descText);

      const startBtn = scene.add.text(CARD_X + CARD_W - 30, y + 10, '[ Start ]', {
        fontSize: '12px', fontFamily: 'monospace', color: '#88ff88',
      }).setOrigin(1, 0).setInteractive({ useHandCursor: true });

      startBtn.on('pointerover', () => startBtn.setColor('#bbffbb'));
      startBtn.on('pointerout', () => startBtn.setColor('#88ff88'));
      startBtn.on('pointerdown', () => {
        const s = scene.registry.get('sim') as SimulationEngine | undefined;
        if (s) s.startExercise(ex.id);
        this.hide();
      });
      this.container.add(startBtn);

      y += descText.height + 40;
    }

    // Close button
    const closeBtn = scene.add.text(CARD_X + CARD_W / 2, CARD_Y + 340, '[ Close ]', {
      fontSize: '14px', fontFamily: 'monospace', color: '#888899',
    }).setOrigin(0.5, 0.5).setInteractive({ useHandCursor: true });

    closeBtn.on('pointerover', () => closeBtn.setColor('#bbbbdd'));
    closeBtn.on('pointerout', () => closeBtn.setColor('#888899'));
    closeBtn.on('pointerdown', () => this.hide());
    this.container.add(closeBtn);
  }

  show(): void {
    this.container.setVisible(true);
    this._visible = true;
  }

  hide(): void {
    this.container.setVisible(false);
    this._visible = false;
  }

  isVisible(): boolean {
    return this._visible;
  }
}
