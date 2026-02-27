import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { exportExerciseJSON } from '../../simulation/exercise/ExerciseSchema';
import type { TabletopExercise } from '../../simulation/exercise/ExerciseTypes';
import { GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH } from '../../config/GameConfig';

const OVERLAY_W = GAME_WIDTH - PANEL_WIDTH;
const CARD_W = 400;
const CARD_X = (OVERLAY_W - CARD_W) / 2;
const CARD_Y = 80;
const CARD_PAD = 20;
const ROW_GAP = 40;

export class ExerciseStartPanel {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;
  private _visible = false;

  /** Objects created per-rebuild (destroyed on next rebuild) */
  private dynamicObjects: Phaser.GameObjects.GameObject[] = [];
  private backdrop!: Phaser.GameObjects.Rectangle;
  private fileInput: HTMLInputElement | null = null;
  private errorText: Phaser.GameObjects.Text | null = null;
  private errorTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.container = scene.add.container(0, 0).setDepth(510).setScrollFactor(0).setVisible(false);

    // Backdrop (permanent)
    this.backdrop = scene.add.rectangle(OVERLAY_W / 2, GAME_HEIGHT / 2, OVERLAY_W, GAME_HEIGHT, 0x000000, 0.7);
    this.backdrop.setInteractive();
    this.container.add(this.backdrop);
  }

  show(): void {
    this.rebuildList();
    this.container.setVisible(true);
    this._visible = true;
  }

  hide(): void {
    this.container.setVisible(false);
    this._visible = false;
    this.clearError();
  }

  isVisible(): boolean {
    return this._visible;
  }

  private getSim(): SimulationEngine | undefined {
    return this.scene.registry.get('sim') as SimulationEngine | undefined;
  }

  private rebuildList(): void {
    // Destroy previous dynamic objects
    for (const obj of this.dynamicObjects) {
      obj.destroy();
    }
    this.dynamicObjects = [];
    this.errorText = null;

    const sim = this.getSim();
    const exercises = sim?.getAvailableExercises() ?? [];
    const builtInIds = sim?.getBuiltInExerciseIds() ?? new Set<string>();

    let y = CARD_Y + 50;

    // Title
    const title = this.scene.add.text(CARD_X + CARD_PAD, CARD_Y + 12, 'TABLETOP EXERCISES', {
      fontSize: '16px', fontFamily: 'monospace', color: '#ffaa44', fontStyle: 'bold',
    });
    this.dynamicObjects.push(title);
    this.container.add(title);

    // Exercise rows
    for (const ex of exercises) {
      const isBuiltIn = builtInIds.has(ex.id);

      // Name
      const nameText = this.scene.add.text(CARD_X + CARD_PAD, y, ex.name, {
        fontSize: '14px', fontFamily: 'monospace', color: '#ffffff',
      });
      this.dynamicObjects.push(nameText);
      this.container.add(nameText);

      // [imported] tag for non-built-in
      if (!isBuiltIn) {
        const tag = this.scene.add.text(CARD_X + CARD_PAD + nameText.width + 8, y + 1, '[imported]', {
          fontSize: '11px', fontFamily: 'monospace', color: '#44bbff',
        });
        this.dynamicObjects.push(tag);
        this.container.add(tag);
      }

      // Description
      const descText = this.scene.add.text(CARD_X + CARD_PAD, y + 20, ex.description, {
        fontSize: '11px', fontFamily: 'monospace', color: '#888899',
        wordWrap: { width: CARD_W - 120 },
      });
      this.dynamicObjects.push(descText);
      this.container.add(descText);

      // Buttons row (right-aligned)
      let btnX = CARD_X + CARD_W - CARD_PAD;

      // [ Start ] button
      const startBtn = this.scene.add.text(btnX, y + 10, '[ Start ]', {
        fontSize: '12px', fontFamily: 'monospace', color: '#88ff88',
      }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
      this.addHover(startBtn, '#88ff88', '#bbffbb');
      const exId = ex.id;
      startBtn.on('pointerdown', () => {
        const s = this.getSim();
        if (s) s.startExercise(exId);
        this.hide();
      });
      this.dynamicObjects.push(startBtn);
      this.container.add(startBtn);
      btnX -= startBtn.width + 10;

      // [ Export ] button
      const exportBtn = this.scene.add.text(btnX, y + 10, '[ Export ]', {
        fontSize: '12px', fontFamily: 'monospace', color: '#aaaadd',
      }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
      this.addHover(exportBtn, '#aaaadd', '#ccccff');
      exportBtn.on('pointerdown', () => this.exportExercise(ex));
      this.dynamicObjects.push(exportBtn);
      this.container.add(exportBtn);
      btnX -= exportBtn.width + 10;

      // [ Delete ] button (only for imported exercises)
      if (!isBuiltIn) {
        const deleteBtn = this.scene.add.text(btnX, y + 10, '[ Delete ]', {
          fontSize: '12px', fontFamily: 'monospace', color: '#ff6666',
        }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
        this.addHover(deleteBtn, '#ff6666', '#ff9999');
        deleteBtn.on('pointerdown', () => {
          const s = this.getSim();
          if (s) {
            s.removeExercise(exId);
            this.rebuildList();
          }
        });
        this.dynamicObjects.push(deleteBtn);
        this.container.add(deleteBtn);
      }

      y += descText.height + ROW_GAP;
    }

    // Import button
    const importBtn = this.scene.add.text(CARD_X + CARD_W / 2, y + 10, '[ Import Exercise ]', {
      fontSize: '13px', fontFamily: 'monospace', color: '#44bbff',
    }).setOrigin(0.5, 0).setInteractive({ useHandCursor: true });
    this.addHover(importBtn, '#44bbff', '#88ddff');
    importBtn.on('pointerdown', () => this.openFileDialog());
    this.dynamicObjects.push(importBtn);
    this.container.add(importBtn);

    // Error text placeholder (below import button)
    const errText = this.scene.add.text(CARD_X + CARD_W / 2, y + 35, '', {
      fontSize: '11px', fontFamily: 'monospace', color: '#ff4444',
      wordWrap: { width: CARD_W - 40 },
    }).setOrigin(0.5, 0);
    this.errorText = errText;
    this.dynamicObjects.push(errText);
    this.container.add(errText);

    y += 60;

    // Close button
    const closeBtn = this.scene.add.text(CARD_X + CARD_W / 2, y + 10, '[ Close ]', {
      fontSize: '14px', fontFamily: 'monospace', color: '#888899',
    }).setOrigin(0.5, 0).setInteractive({ useHandCursor: true });
    this.addHover(closeBtn, '#888899', '#bbbbdd');
    closeBtn.on('pointerdown', () => this.hide());
    this.dynamicObjects.push(closeBtn);
    this.container.add(closeBtn);

    y += 40;

    // Card background (sized dynamically)
    const cardH = y - CARD_Y + CARD_PAD;
    const cardBg = this.scene.add.rectangle(
      CARD_X + CARD_W / 2, CARD_Y + cardH / 2,
      CARD_W, cardH, 0x0d0d2b, 0.95,
    );
    cardBg.setStrokeStyle(2, 0x6644aa);
    this.dynamicObjects.push(cardBg);
    this.container.add(cardBg);

    // Send card bg to back (behind text), but after backdrop
    this.container.sendToBack(cardBg);
    this.container.sendToBack(this.backdrop);
  }

  private addHover(text: Phaser.GameObjects.Text, normalColor: string, hoverColor: string): void {
    text.on('pointerover', () => text.setColor(hoverColor));
    text.on('pointerout', () => text.setColor(normalColor));
  }

  private exportExercise(exercise: TabletopExercise): void {
    const json = exportExerciseJSON(exercise);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exercise.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private openFileDialog(): void {
    // Reuse or create hidden file input
    if (!this.fileInput) {
      this.fileInput = document.createElement('input');
      this.fileInput.type = 'file';
      this.fileInput.accept = '.json';
      this.fileInput.style.display = 'none';
      document.body.appendChild(this.fileInput);

      this.fileInput.addEventListener('change', () => {
        const file = this.fileInput?.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const text = reader.result as string;
          const sim = this.getSim();
          if (!sim) return;

          const result = sim.importExercise(text);
          if (result.success) {
            this.clearError();
            this.rebuildList();
          } else {
            this.showError(result.error);
          }
        };
        reader.readAsText(file);
        // Reset so the same file can be re-imported
        if (this.fileInput) this.fileInput.value = '';
      });
    }

    this.fileInput.click();
  }

  private showError(msg: string): void {
    this.clearError();
    if (this.errorText) {
      this.errorText.setText(msg);
    }
    this.errorTimer = setTimeout(() => {
      if (this.errorText) this.errorText.setText('');
      this.errorTimer = null;
    }, 3000);
  }

  private clearError(): void {
    if (this.errorTimer) {
      clearTimeout(this.errorTimer);
      this.errorTimer = null;
    }
    if (this.errorText) this.errorText.setText('');
  }
}
