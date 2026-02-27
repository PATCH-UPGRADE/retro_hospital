import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../../config/GameConfig';
import { EXERCISES } from '../../simulation/exercise/ExerciseScenarios';
import { getSaveSlots, loadFromSlot, importFromFile } from '../../simulation/persistence/SaveSlots';
import type { SaveFile } from '../../simulation/persistence/SaveTypes';

type MenuView = 'main' | 'tabletop' | 'settings' | 'load';

interface MenuItem {
  label: string;
  description: string;
  action: () => void;
}

/**
 * Main menu scene — shown after BootScene, before the game.
 * Three options: Tabletop, Sandbox, Settings.
 */
export class MainMenuScene extends Phaser.Scene {
  private view: MenuView = 'main';
  private selectedIndex = 0;
  private menuItems: MenuItem[] = [];

  // Main menu display objects
  private titleText!: Phaser.GameObjects.Text;
  private menuTexts: Phaser.GameObjects.Text[] = [];
  private descTexts: Phaser.GameObjects.Text[] = [];
  private indicators: Phaser.GameObjects.Text[] = [];

  // Load sub-view objects
  private loadContainer!: Phaser.GameObjects.Container;
  private loadSlotTexts: Phaser.GameObjects.Text[] = [];
  private loadSlotIndicators: Phaser.GameObjects.Text[] = [];
  private loadImportBtn!: Phaser.GameObjects.Text;
  private loadStatusText!: Phaser.GameObjects.Text;

  // Tabletop sub-view objects
  private tabletopContainer!: Phaser.GameObjects.Container;
  private exerciseTexts: Phaser.GameObjects.Text[] = [];
  private exerciseDescTexts: Phaser.GameObjects.Text[] = [];
  private exerciseIndicators: Phaser.GameObjects.Text[] = [];
  private tabletopTitle!: Phaser.GameObjects.Text;
  private tabletopBack!: Phaser.GameObjects.Text;

  // Settings sub-view objects
  private settingsContainer!: Phaser.GameObjects.Container;
  private musicVolume = 100;
  private sfxVolume = 100;
  private musicKnob!: Phaser.GameObjects.Arc;
  private sfxKnob!: Phaser.GameObjects.Arc;
  private musicValueText!: Phaser.GameObjects.Text;
  private sfxValueText!: Phaser.GameObjects.Text;

  // Slider geometry
  private readonly SLIDER_X = GAME_WIDTH / 2 - 120;
  private readonly SLIDER_W = 240;
  private readonly SLIDER_Y_MUSIC = GAME_HEIGHT / 2 - 40;
  private readonly SLIDER_Y_SFX = GAME_HEIGHT / 2 + 40;

  constructor() {
    super({ key: 'MainMenuScene' });
  }

  create(): void {
    // Dark background
    this.cameras.main.setBackgroundColor('#16213e');

    // Title
    this.titleText = this.add.text(GAME_WIDTH / 2, 80, 'RETRO HOSPITAL\nSIMULATOR', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '28px',
      color: '#ffffff',
      align: 'center',
      lineSpacing: 10,
      stroke: '#cc0000',
      strokeThickness: 3,
    }).setOrigin(0.5, 0);

    // Define menu items
    this.menuItems = [
      {
        label: 'TABLETOP',
        description: 'Run a guided cyber incident exercise',
        action: () => this.showTabletop(),
      },
      {
        label: 'SANDBOX',
        description: 'Free-play hospital simulation',
        action: () => this.startGame(),
      },
      {
        label: 'LOAD GAME',
        description: 'Resume a saved simulation',
        action: () => this.showLoadView(),
      },
      {
        label: 'SETTINGS',
        description: 'Audio & preferences',
        action: () => this.showSettings(),
      },
    ];

    this.createMainMenu();
    this.createTabletopView();
    this.createLoadView();
    this.createSettingsView();

    // Keyboard input
    this.input.keyboard!.on('keydown', (event: KeyboardEvent) => {
      this.handleKey(event.code);
    });
  }

  // ── Main Menu ─────────────────────────────────────────────────────────

  private createMainMenu(): void {
    const startY = GAME_HEIGHT / 2 - 80;
    const spacing = 80;

    for (let i = 0; i < this.menuItems.length; i++) {
      const item = this.menuItems[i];
      const y = startY + i * spacing;

      // Selection indicator
      const indicator = this.add.text(GAME_WIDTH / 2 - 160, y, '>', {
        fontFamily: '"Press Start 2P", "Courier New", monospace',
        fontSize: '22px',
        color: '#ffcc00',
      }).setOrigin(0, 0.5).setVisible(i === 0);
      this.indicators.push(indicator);

      // Menu label
      const label = this.add.text(GAME_WIDTH / 2 - 130, y, item.label, {
        fontFamily: '"Press Start 2P", "Courier New", monospace',
        fontSize: '22px',
        color: i === 0 ? '#ffcc00' : '#aaaacc',
      }).setOrigin(0, 0.5);
      label.setInteractive({ useHandCursor: true });
      label.on('pointerover', () => this.selectMainItem(i));
      label.on('pointerdown', () => { this.selectMainItem(i); item.action(); });
      this.menuTexts.push(label);

      // Description
      const desc = this.add.text(GAME_WIDTH / 2 - 130, y + 22, item.description, {
        fontFamily: '"Courier New", monospace',
        fontSize: '12px',
        color: '#667788',
      }).setOrigin(0, 0.5);
      this.descTexts.push(desc);
    }
  }

  private selectMainItem(index: number): void {
    if (this.view !== 'main') return;
    this.selectedIndex = index;
    this.updateMainHighlights();
  }

  private updateMainHighlights(): void {
    for (let i = 0; i < this.menuItems.length; i++) {
      const selected = i === this.selectedIndex;
      this.indicators[i].setVisible(selected);
      this.menuTexts[i].setColor(selected ? '#ffcc00' : '#aaaacc');
    }
  }

  private setMainMenuVisible(visible: boolean): void {
    for (const t of this.menuTexts) t.setVisible(visible);
    for (const t of this.descTexts) t.setVisible(visible);
    for (const t of this.indicators) t.setVisible(visible);
  }

  // ── Tabletop Sub-View ────────────────────────────────────────────────

  private createTabletopView(): void {
    this.tabletopContainer = this.add.container(0, 0);
    this.tabletopContainer.setVisible(false);

    this.tabletopTitle = this.add.text(GAME_WIDTH / 2, 180, 'SELECT EXERCISE', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '20px',
      color: '#ffffff',
    }).setOrigin(0.5, 0.5);
    this.tabletopContainer.add(this.tabletopTitle);

    const startY = 240;
    const spacing = 60;

    for (let i = 0; i < EXERCISES.length; i++) {
      const ex = EXERCISES[i];
      const y = startY + i * spacing;

      // Indicator
      const indicator = this.add.text(GAME_WIDTH / 2 - 280, y, '>', {
        fontFamily: '"Press Start 2P", "Courier New", monospace',
        fontSize: '16px',
        color: '#ffcc00',
      }).setOrigin(0, 0.5).setVisible(i === 0);
      this.exerciseIndicators.push(indicator);
      this.tabletopContainer.add(indicator);

      // Name
      const name = this.add.text(GAME_WIDTH / 2 - 250, y, ex.name, {
        fontFamily: '"Press Start 2P", "Courier New", monospace',
        fontSize: '16px',
        color: i === 0 ? '#ffcc00' : '#aaaacc',
      }).setOrigin(0, 0.5);
      name.setInteractive({ useHandCursor: true });
      name.on('pointerover', () => this.selectExercise(i));
      name.on('pointerdown', () => { this.selectExercise(i); this.launchExercise(i); });
      this.exerciseTexts.push(name);
      this.tabletopContainer.add(name);

      // Description (truncate to fit)
      const descStr = ex.description.length > 80 ? ex.description.slice(0, 77) + '...' : ex.description;
      const desc = this.add.text(GAME_WIDTH / 2 - 250, y + 20, descStr, {
        fontFamily: '"Courier New", monospace',
        fontSize: '11px',
        color: '#667788',
        wordWrap: { width: 560 },
      }).setOrigin(0, 0);
      this.exerciseDescTexts.push(desc);
      this.tabletopContainer.add(desc);
    }

    // Back button
    this.tabletopBack = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 60, '< BACK', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '14px',
      color: '#aaaacc',
    }).setOrigin(0.5, 0.5);
    this.tabletopBack.setInteractive({ useHandCursor: true });
    this.tabletopBack.on('pointerover', () => this.tabletopBack.setColor('#ffcc00'));
    this.tabletopBack.on('pointerout', () => this.tabletopBack.setColor('#aaaacc'));
    this.tabletopBack.on('pointerdown', () => this.showMain());
    this.tabletopContainer.add(this.tabletopBack);
  }

  private selectExercise(index: number): void {
    if (this.view !== 'tabletop') return;
    this.selectedIndex = index;
    for (let i = 0; i < EXERCISES.length; i++) {
      const selected = i === this.selectedIndex;
      this.exerciseIndicators[i].setVisible(selected);
      this.exerciseTexts[i].setColor(selected ? '#ffcc00' : '#aaaacc');
    }
  }

  private launchExercise(index: number): void {
    const ex = EXERCISES[index];
    this.registry.set('startExerciseId', ex.id);
    this.startGame();
  }

  // ── Load Sub-View ───────────────────────────────────────────────────

  private createLoadView(): void {
    this.loadContainer = this.add.container(0, 0);
    this.loadContainer.setVisible(false);

    const title = this.add.text(GAME_WIDTH / 2, 180, 'LOAD GAME', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '20px',
      color: '#ffffff',
    }).setOrigin(0.5, 0.5);
    this.loadContainer.add(title);

    const slots = getSaveSlots();
    const startY = 240;
    const spacing = 60;

    for (let i = 0; i < 3; i++) {
      const y = startY + i * spacing;
      const meta = slots[i];
      const label = meta.isEmpty
        ? `Slot ${i + 1}: -- Empty --`
        : `Slot ${i + 1}: ${meta.label}`;

      // Indicator
      const indicator = this.add.text(GAME_WIDTH / 2 - 280, y, '>', {
        fontFamily: '"Press Start 2P", "Courier New", monospace',
        fontSize: '16px',
        color: '#ffcc00',
      }).setOrigin(0, 0.5).setVisible(i === 0);
      this.loadSlotIndicators.push(indicator);
      this.loadContainer.add(indicator);

      // Slot text
      const text = this.add.text(GAME_WIDTH / 2 - 250, y, label, {
        fontFamily: '"Press Start 2P", "Courier New", monospace',
        fontSize: '14px',
        color: meta.isEmpty ? '#555566' : (i === 0 ? '#ffcc00' : '#aaaacc'),
      }).setOrigin(0, 0.5);
      text.setInteractive({ useHandCursor: true });
      text.on('pointerover', () => this.selectLoadSlot(i));
      text.on('pointerdown', () => { this.selectLoadSlot(i); this.launchLoadSlot(i); });
      this.loadSlotTexts.push(text);
      this.loadContainer.add(text);
    }

    // Import from file button
    const importY = startY + 3 * spacing;
    const importIndicator = this.add.text(GAME_WIDTH / 2 - 280, importY, '>', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '16px',
      color: '#ffcc00',
    }).setOrigin(0, 0.5).setVisible(false);
    this.loadSlotIndicators.push(importIndicator);
    this.loadContainer.add(importIndicator);

    this.loadImportBtn = this.add.text(GAME_WIDTH / 2 - 250, importY, 'IMPORT FILE', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '14px',
      color: '#aaaacc',
    }).setOrigin(0, 0.5);
    this.loadImportBtn.setInteractive({ useHandCursor: true });
    this.loadImportBtn.on('pointerover', () => this.selectLoadSlot(3));
    this.loadImportBtn.on('pointerdown', () => { this.selectLoadSlot(3); this.handleImport(); });
    this.loadContainer.add(this.loadImportBtn);

    // Status text
    this.loadStatusText = this.add.text(GAME_WIDTH / 2, importY + 40, '', {
      fontFamily: '"Courier New", monospace',
      fontSize: '12px',
      color: '#ff4444',
    }).setOrigin(0.5, 0.5);
    this.loadContainer.add(this.loadStatusText);

    // Back button
    const back = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 60, '< BACK', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '14px',
      color: '#aaaacc',
    }).setOrigin(0.5, 0.5);
    back.setInteractive({ useHandCursor: true });
    back.on('pointerover', () => back.setColor('#ffcc00'));
    back.on('pointerout', () => back.setColor('#aaaacc'));
    back.on('pointerdown', () => this.showMain());
    this.loadContainer.add(back);
  }

  private selectLoadSlot(index: number): void {
    if (this.view !== 'load') return;
    this.selectedIndex = index;
    for (let i = 0; i < this.loadSlotIndicators.length; i++) {
      const selected = i === this.selectedIndex;
      this.loadSlotIndicators[i].setVisible(selected);
    }
    for (let i = 0; i < this.loadSlotTexts.length; i++) {
      this.loadSlotTexts[i].setColor(i === this.selectedIndex ? '#ffcc00' : '#aaaacc');
    }
    this.loadImportBtn.setColor(this.selectedIndex === 3 ? '#ffcc00' : '#aaaacc');
  }

  private refreshLoadSlots(): void {
    const slots = getSaveSlots();
    for (let i = 0; i < 3; i++) {
      const meta = slots[i];
      if (meta.isEmpty) {
        this.loadSlotTexts[i].setText(`Slot ${i + 1}: -- Empty --`);
        this.loadSlotTexts[i].setColor('#555566');
      } else {
        this.loadSlotTexts[i].setText(`Slot ${i + 1}: ${meta.label}`);
        this.loadSlotTexts[i].setColor(i === this.selectedIndex ? '#ffcc00' : '#aaaacc');
      }
    }
  }

  private launchLoadSlot(index: number): void {
    const data = loadFromSlot(index + 1);
    if (!data) {
      this.loadStatusText.setText('Slot is empty or corrupted');
      return;
    }
    this.loadSaveData(data);
  }

  private handleImport(): void {
    importFromFile()
      .then((data) => this.loadSaveData(data))
      .catch((err) => {
        this.loadStatusText.setText(err.message);
      });
  }

  private loadSaveData(data: SaveFile): void {
    this.registry.set('loadSaveData', data);
    this.startGame();
  }

  private showLoadView(): void {
    this.view = 'load';
    this.selectedIndex = 0;
    this.setMainMenuVisible(false);
    this.tabletopContainer.setVisible(false);
    this.settingsContainer.setVisible(false);
    this.loadContainer.setVisible(true);
    this.loadStatusText.setText('');
    this.refreshLoadSlots();
    this.selectLoadSlot(0);
  }

  // ── Settings Sub-View ─────────────────────────────────────────────────

  private createSettingsView(): void {
    this.settingsContainer = this.add.container(0, 0);
    this.settingsContainer.setVisible(false);

    const settingsTitle = this.add.text(GAME_WIDTH / 2, 180, 'SETTINGS', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '20px',
      color: '#ffffff',
    }).setOrigin(0.5, 0.5);
    this.settingsContainer.add(settingsTitle);

    // Music volume
    const musicLabel = this.add.text(this.SLIDER_X - 10, this.SLIDER_Y_MUSIC, 'MUSIC', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '14px',
      color: '#aaaacc',
    }).setOrigin(1, 0.5);
    this.settingsContainer.add(musicLabel);

    this.createSlider(this.SLIDER_Y_MUSIC, this.musicVolume, 'music');

    // SFX volume
    const sfxLabel = this.add.text(this.SLIDER_X - 10, this.SLIDER_Y_SFX, 'SFX', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '14px',
      color: '#aaaacc',
    }).setOrigin(1, 0.5);
    this.settingsContainer.add(sfxLabel);

    this.createSlider(this.SLIDER_Y_SFX, this.sfxVolume, 'sfx');

    // Back button
    const back = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT - 60, '< BACK', {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '14px',
      color: '#aaaacc',
    }).setOrigin(0.5, 0.5);
    back.setInteractive({ useHandCursor: true });
    back.on('pointerover', () => back.setColor('#ffcc00'));
    back.on('pointerout', () => back.setColor('#aaaacc'));
    back.on('pointerdown', () => this.showMain());
    this.settingsContainer.add(back);
  }

  private createSlider(y: number, initialValue: number, type: 'music' | 'sfx'): void {
    const trackGfx = this.add.graphics();
    trackGfx.lineStyle(2, 0x667788, 1);
    trackGfx.lineBetween(this.SLIDER_X, y, this.SLIDER_X + this.SLIDER_W, y);
    this.settingsContainer.add(trackGfx);

    const knobX = this.SLIDER_X + (initialValue / 100) * this.SLIDER_W;
    const knob = this.add.circle(knobX, y, 10, 0xffcc00);
    knob.setInteractive({ useHandCursor: true, draggable: true });
    this.settingsContainer.add(knob);

    const valueText = this.add.text(this.SLIDER_X + this.SLIDER_W + 16, y, `${initialValue}%`, {
      fontFamily: '"Press Start 2P", "Courier New", monospace',
      fontSize: '12px',
      color: '#ffcc00',
    }).setOrigin(0, 0.5);
    this.settingsContainer.add(valueText);

    if (type === 'music') {
      this.musicKnob = knob;
      this.musicValueText = valueText;
    } else {
      this.sfxKnob = knob;
      this.sfxValueText = valueText;
    }

    this.input.setDraggable(knob);
    knob.on('drag', (_pointer: Phaser.Input.Pointer, dragX: number) => {
      const clamped = Phaser.Math.Clamp(dragX, this.SLIDER_X, this.SLIDER_X + this.SLIDER_W);
      knob.x = clamped;
      const pct = Math.round(((clamped - this.SLIDER_X) / this.SLIDER_W) * 100);
      valueText.setText(`${pct}%`);
      if (type === 'music') {
        this.musicVolume = pct;
        this.registry.set('menuMusicVolume', pct / 100);
      } else {
        this.sfxVolume = pct;
        this.registry.set('menuSfxVolume', pct / 100);
      }
    });
  }

  // ── View transitions ──────────────────────────────────────────────────

  private showTabletop(): void {
    this.view = 'tabletop';
    this.selectedIndex = 0;
    this.setMainMenuVisible(false);
    this.tabletopContainer.setVisible(true);
    this.loadContainer.setVisible(false);
    this.settingsContainer.setVisible(false);
    this.selectExercise(0);
  }

  private showSettings(): void {
    this.view = 'settings';
    this.setMainMenuVisible(false);
    this.tabletopContainer.setVisible(false);
    this.loadContainer.setVisible(false);
    this.settingsContainer.setVisible(true);
  }

  private showMain(): void {
    this.view = 'main';
    this.selectedIndex = 0;
    this.setMainMenuVisible(true);
    this.tabletopContainer.setVisible(false);
    this.loadContainer.setVisible(false);
    this.settingsContainer.setVisible(false);
    this.updateMainHighlights();
  }

  private startGame(): void {
    this.cameras.main.fadeOut(400, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.start('HospitalScene');
    });
  }

  // ── Keyboard handling ─────────────────────────────────────────────────

  private handleKey(code: string): void {
    if (this.view === 'main') {
      if (code === 'ArrowUp') {
        this.selectedIndex = (this.selectedIndex - 1 + this.menuItems.length) % this.menuItems.length;
        this.updateMainHighlights();
      } else if (code === 'ArrowDown') {
        this.selectedIndex = (this.selectedIndex + 1) % this.menuItems.length;
        this.updateMainHighlights();
      } else if (code === 'Enter' || code === 'Space') {
        this.menuItems[this.selectedIndex].action();
      }
    } else if (this.view === 'tabletop') {
      if (code === 'ArrowUp') {
        this.selectExercise((this.selectedIndex - 1 + EXERCISES.length) % EXERCISES.length);
      } else if (code === 'ArrowDown') {
        this.selectExercise((this.selectedIndex + 1) % EXERCISES.length);
      } else if (code === 'Enter' || code === 'Space') {
        this.launchExercise(this.selectedIndex);
      } else if (code === 'Escape' || code === 'Backspace') {
        this.showMain();
      }
    } else if (this.view === 'load') {
      const totalItems = 4; // 3 slots + import
      if (code === 'ArrowUp') {
        this.selectLoadSlot((this.selectedIndex - 1 + totalItems) % totalItems);
      } else if (code === 'ArrowDown') {
        this.selectLoadSlot((this.selectedIndex + 1) % totalItems);
      } else if (code === 'Enter' || code === 'Space') {
        if (this.selectedIndex < 3) {
          this.launchLoadSlot(this.selectedIndex);
        } else {
          this.handleImport();
        }
      } else if (code === 'Escape' || code === 'Backspace') {
        this.showMain();
      }
    } else if (this.view === 'settings') {
      if (code === 'Escape' || code === 'Backspace') {
        this.showMain();
      }
    }
  }
}
