import Phaser from 'phaser';
import type { ExerciseInject } from '../../simulation/exercise/ExerciseTypes';
import { GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH } from '../../config/GameConfig';

const OVERLAY_W = GAME_WIDTH - PANEL_WIDTH;
const CARD_W = 480;
const CARD_X = (OVERLAY_W - CARD_W) / 2;
const CARD_Y = 60;

export class ExerciseOverlay {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;
  private backdrop: Phaser.GameObjects.Rectangle;
  private titleText: Phaser.GameObjects.Text;
  private narrativeText: Phaser.GameObjects.Text;
  private choiceButtons: Phaser.GameObjects.Text[] = [];
  private continueBtn: Phaser.GameObjects.Text;
  private _visible = false;
  private onChoice: ((choiceId: string | null) => void) | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.container = scene.add.container(0, 0).setDepth(510).setScrollFactor(0).setVisible(false);

    // Backdrop
    this.backdrop = scene.add.rectangle(OVERLAY_W / 2, GAME_HEIGHT / 2, OVERLAY_W, GAME_HEIGHT, 0x000000, 0.7);
    this.backdrop.setInteractive();
    this.container.add(this.backdrop);

    // Card background
    const cardBg = scene.add.rectangle(CARD_X + CARD_W / 2, CARD_Y + 220, CARD_W, 440, 0x0d0d2b, 0.95);
    cardBg.setStrokeStyle(2, 0x6644aa);
    this.container.add(cardBg);

    // Title
    this.titleText = scene.add.text(CARD_X + 20, CARD_Y + 16, '', {
      fontSize: '18px', fontFamily: 'monospace', color: '#ffaa44', fontStyle: 'bold',
      wordWrap: { width: CARD_W - 40 },
    });
    this.container.add(this.titleText);

    // Narrative
    this.narrativeText = scene.add.text(CARD_X + 20, CARD_Y + 50, '', {
      fontSize: '12px', fontFamily: 'monospace', color: '#ccccdd',
      lineSpacing: 4,
      wordWrap: { width: CARD_W - 40 },
    });
    this.container.add(this.narrativeText);

    // Continue button (for info-only injects)
    this.continueBtn = scene.add.text(CARD_X + CARD_W / 2, CARD_Y + 400, '[ Continue ]', {
      fontSize: '14px', fontFamily: 'monospace', color: '#88aaff',
    }).setOrigin(0.5, 0.5).setInteractive({ useHandCursor: true }).setVisible(false);

    this.continueBtn.on('pointerover', () => this.continueBtn.setColor('#bbddff'));
    this.continueBtn.on('pointerout', () => this.continueBtn.setColor('#88aaff'));
    this.continueBtn.on('pointerdown', () => {
      if (this.onChoice) this.onChoice(null);
      this.hide();
    });
    this.container.add(this.continueBtn);
  }

  show(inject: ExerciseInject, onChoice: (choiceId: string | null) => void): void {
    this.onChoice = onChoice;
    this.titleText.setText(inject.title);
    this.narrativeText.setText(inject.narrative);

    // Clear old choice buttons
    for (const btn of this.choiceButtons) {
      btn.destroy();
    }
    this.choiceButtons = [];

    if (inject.choices.length === 0) {
      // Info-only inject — show Continue button
      this.continueBtn.setVisible(true);
    } else {
      this.continueBtn.setVisible(false);

      let btnY = CARD_Y + 180;
      for (const choice of inject.choices) {
        const btn = this.scene.add.text(CARD_X + 20, btnY, '', {
          fontSize: '13px', fontFamily: 'monospace', color: '#88ff88',
          backgroundColor: '#1a1a3a',
          padding: { x: 10, y: 8 },
          wordWrap: { width: CARD_W - 60 },
        }).setInteractive({ useHandCursor: true });

        btn.setText(`> ${choice.label}\n  ${choice.description}`);

        btn.on('pointerover', () => btn.setStyle({ backgroundColor: '#2a2a5a' }));
        btn.on('pointerout', () => btn.setStyle({ backgroundColor: '#1a1a3a' }));
        btn.on('pointerdown', () => {
          if (this.onChoice) this.onChoice(choice.id);
          this.hide();
        });

        this.container.add(btn);
        this.choiceButtons.push(btn);
        btnY += btn.height + 10;
      }
    }

    this.container.setVisible(true);
    this._visible = true;
  }

  /** Show a simple message (from show_message command). Auto-hides on Continue. */
  showMessage(text: string): void {
    this.onChoice = null;
    this.titleText.setText('Message');
    this.narrativeText.setText(text);

    for (const btn of this.choiceButtons) {
      btn.destroy();
    }
    this.choiceButtons = [];

    this.continueBtn.setVisible(true);
    this.container.setVisible(true);
    this._visible = true;
  }

  hide(): void {
    this.container.setVisible(false);
    this._visible = false;
    this.onChoice = null;
  }

  isVisible(): boolean {
    return this._visible;
  }
}
