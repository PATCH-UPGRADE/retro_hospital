/**
 * Modal overlay for save/load game.
 * Modes: 'save' — pick a slot to save to, or export file.
 *        'load' — pick a slot to load from, or import file.
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH } from '../../config/GameConfig';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { serialize } from '../../simulation/persistence/SaveManager';
import {
  getSaveSlots,
  saveToSlot,
  loadFromSlot,
  deleteSlot,
  exportToFile,
  importFromFile,
  type SaveSlotMeta,
} from '../../simulation/persistence/SaveSlots';
import type { SaveFile } from '../../simulation/persistence/SaveTypes';

const OVERLAY_W = GAME_WIDTH - PANEL_WIDTH;
const CARD_W = 420;
const CARD_H = 380;
const CARD_X = (OVERLAY_W - CARD_W) / 2;
const CARD_Y = (GAME_HEIGHT - CARD_H) / 2;

export class SaveLoadOverlay {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;
  private _visible = false;
  private mode: 'save' | 'load' = 'save';
  private titleText: Phaser.GameObjects.Text;
  private slotTexts: Phaser.GameObjects.Text[] = [];
  private slotDeleteBtns: Phaser.GameObjects.Text[] = [];
  private exportBtn: Phaser.GameObjects.Text;
  private importBtn: Phaser.GameObjects.Text;
  private backBtn: Phaser.GameObjects.Text;
  private statusText: Phaser.GameObjects.Text;
  private onLoad: ((data: SaveFile) => void) | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.container = scene.add.container(0, 0).setDepth(520).setScrollFactor(0).setVisible(false);

    // Backdrop
    const backdrop = scene.add.rectangle(OVERLAY_W / 2, GAME_HEIGHT / 2, OVERLAY_W, GAME_HEIGHT, 0x000000, 0.7);
    backdrop.setInteractive(); // block clicks through
    this.container.add(backdrop);

    // Card bg
    const cardBg = scene.add.rectangle(CARD_X + CARD_W / 2, CARD_Y + CARD_H / 2, CARD_W, CARD_H, 0x0d0d2b, 0.95);
    cardBg.setStrokeStyle(2, 0x4466aa);
    this.container.add(cardBg);

    // Title
    this.titleText = scene.add.text(CARD_X + CARD_W / 2, CARD_Y + 20, 'SAVE GAME', {
      fontSize: '18px', fontFamily: 'monospace', color: '#88aaff', fontStyle: 'bold',
    }).setOrigin(0.5, 0);
    this.container.add(this.titleText);

    // 3 slot rows
    for (let i = 0; i < 3; i++) {
      const y = CARD_Y + 70 + i * 60;

      const slotText = scene.add.text(CARD_X + 30, y, '', {
        fontSize: '14px', fontFamily: 'monospace', color: '#ccccdd',
        wordWrap: { width: CARD_W - 100 },
      }).setInteractive({ useHandCursor: true });

      slotText.on('pointerover', () => slotText.setColor('#ffffff'));
      slotText.on('pointerout', () => slotText.setColor('#ccccdd'));
      slotText.on('pointerdown', () => this.handleSlotClick(i + 1));
      this.container.add(slotText);
      this.slotTexts.push(slotText);

      // Delete button (only visible in load mode for non-empty slots)
      const delBtn = scene.add.text(CARD_X + CARD_W - 40, y, '[X]', {
        fontSize: '12px', fontFamily: 'monospace', color: '#ff4444',
      }).setInteractive({ useHandCursor: true }).setVisible(false);
      delBtn.on('pointerover', () => delBtn.setColor('#ff8888'));
      delBtn.on('pointerout', () => delBtn.setColor('#ff4444'));
      delBtn.on('pointerdown', () => this.handleDelete(i + 1));
      this.container.add(delBtn);
      this.slotDeleteBtns.push(delBtn);
    }

    // Export button
    this.exportBtn = scene.add.text(CARD_X + CARD_W / 2, CARD_Y + 260, '[ EXPORT TO FILE ]', {
      fontSize: '13px', fontFamily: 'monospace', color: '#88aaff',
    }).setOrigin(0.5, 0.5).setInteractive({ useHandCursor: true });
    this.exportBtn.on('pointerover', () => this.exportBtn.setColor('#bbddff'));
    this.exportBtn.on('pointerout', () => this.exportBtn.setColor('#88aaff'));
    this.exportBtn.on('pointerdown', () => this.handleExport());
    this.container.add(this.exportBtn);

    // Import button
    this.importBtn = scene.add.text(CARD_X + CARD_W / 2, CARD_Y + 260, '[ IMPORT FROM FILE ]', {
      fontSize: '13px', fontFamily: 'monospace', color: '#88aaff',
    }).setOrigin(0.5, 0.5).setInteractive({ useHandCursor: true });
    this.importBtn.on('pointerover', () => this.importBtn.setColor('#bbddff'));
    this.importBtn.on('pointerout', () => this.importBtn.setColor('#88aaff'));
    this.importBtn.on('pointerdown', () => this.handleImport());
    this.container.add(this.importBtn);

    // Status text
    this.statusText = scene.add.text(CARD_X + CARD_W / 2, CARD_Y + 295, '', {
      fontSize: '11px', fontFamily: 'monospace', color: '#44ff88',
    }).setOrigin(0.5, 0.5);
    this.container.add(this.statusText);

    // Back button
    this.backBtn = scene.add.text(CARD_X + CARD_W / 2, CARD_Y + CARD_H - 30, '[ BACK ]', {
      fontSize: '14px', fontFamily: 'monospace', color: '#aaaacc',
    }).setOrigin(0.5, 0.5).setInteractive({ useHandCursor: true });
    this.backBtn.on('pointerover', () => this.backBtn.setColor('#ffffff'));
    this.backBtn.on('pointerout', () => this.backBtn.setColor('#aaaacc'));
    this.backBtn.on('pointerdown', () => this.hide());
    this.container.add(this.backBtn);
  }

  show(mode: 'save' | 'load', onLoad?: (data: SaveFile) => void): void {
    this.mode = mode;
    this.onLoad = onLoad ?? null;
    this._visible = true;
    this.statusText.setText('');
    this.titleText.setText(mode === 'save' ? 'SAVE GAME' : 'LOAD GAME');
    this.exportBtn.setVisible(mode === 'save');
    this.importBtn.setVisible(mode === 'load');
    this.refreshSlots();
    this.container.setVisible(true);
  }

  hide(): void {
    this._visible = false;
    this.container.setVisible(false);
  }

  isVisible(): boolean {
    return this._visible;
  }

  private refreshSlots(): void {
    const slots = getSaveSlots();
    for (let i = 0; i < 3; i++) {
      const meta = slots[i];
      if (meta.isEmpty) {
        this.slotTexts[i].setText(`Slot ${i + 1}: -- Empty --`);
        this.slotDeleteBtns[i].setVisible(false);
      } else {
        const date = new Date(meta.savedAt);
        const dateStr = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        this.slotTexts[i].setText(`Slot ${i + 1}: ${meta.label}  (${dateStr})`);
        this.slotDeleteBtns[i].setVisible(true);
      }
    }
  }

  private handleSlotClick(slot: number): void {
    if (this.mode === 'save') {
      this.saveToSlot(slot);
    } else {
      this.loadFromSlot(slot);
    }
  }

  private saveToSlot(slot: number): void {
    const sim = this.scene.registry.get('sim') as SimulationEngine | undefined;
    if (!sim) return;

    const data = serialize(sim);
    saveToSlot(slot, data);
    this.statusText.setText(`Saved to Slot ${slot}`).setColor('#44ff88');
    this.refreshSlots();

    // Auto-hide after brief delay
    this.scene.time.delayedCall(1000, () => {
      if (this._visible) this.hide();
    });
  }

  private loadFromSlot(slot: number): void {
    const data = loadFromSlot(slot);
    if (!data) {
      this.statusText.setText('Slot is empty or corrupted').setColor('#ff4444');
      return;
    }
    this.hide();
    if (this.onLoad) this.onLoad(data);
  }

  private handleExport(): void {
    const sim = this.scene.registry.get('sim') as SimulationEngine | undefined;
    if (!sim) return;

    const data = serialize(sim);
    exportToFile(data);
    this.statusText.setText('Exported!').setColor('#44ff88');
  }

  private handleImport(): void {
    importFromFile()
      .then((data) => {
        this.hide();
        if (this.onLoad) this.onLoad(data);
      })
      .catch((err) => {
        this.statusText.setText(err.message).setColor('#ff4444');
      });
  }

  private handleDelete(slot: number): void {
    deleteSlot(slot);
    this.statusText.setText(`Slot ${slot} deleted`).setColor('#ffaa44');
    this.refreshSlots();
  }
}
