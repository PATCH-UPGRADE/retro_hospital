import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { TimeSpeed } from '../../simulation/time/GameClock';
import { AudioManager } from '../audio/AudioManager';

export class ClockDisplay {
  private scene: Phaser.Scene;
  private timeText: Phaser.GameObjects.Text;
  private speedText: Phaser.GameObjects.Text;
  private speedButtons: Phaser.GameObjects.Text[] = [];
  private muteBtn!: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.timeText = scene.add.text(12, 12, 'Day 1 06:00', {
      fontSize: '20px',
      fontFamily: 'monospace',
      color: '#ffffff',
      backgroundColor: '#000000aa',
      padding: { x: 8, y: 4 },
    }).setScrollFactor(0).setDepth(100);

    this.speedText = scene.add.text(12, 42, 'Speed: 1x', {
      fontSize: '14px',
      fontFamily: 'monospace',
      color: '#88ff88',
      backgroundColor: '#000000aa',
      padding: { x: 8, y: 4 },
    }).setScrollFactor(0).setDepth(100);

    const speeds: { label: string; speed: TimeSpeed }[] = [
      { label: '||', speed: 0 },
      { label: '1x', speed: 1 },
      { label: '10x', speed: 10 },
      { label: '60x', speed: 60 },
    ];

    let bx = 12;
    for (const { label, speed } of speeds) {
      const btn = scene.add.text(bx, 68, label, {
        fontSize: '14px',
        fontFamily: 'monospace',
        color: '#ffffff',
        backgroundColor: '#444488',
        padding: { x: 6, y: 4 },
      }).setScrollFactor(0).setDepth(100).setInteractive({ useHandCursor: true });

      btn.on('pointerdown', () => {
        const sim = scene.registry.get('sim') as SimulationEngine | undefined;
        sim?.setSpeed(speed);
      });

      btn.on('pointerover', () => btn.setStyle({ backgroundColor: '#6666aa' }));
      btn.on('pointerout', () => btn.setStyle({ backgroundColor: '#444488' }));

      this.speedButtons.push(btn);
      bx += btn.width + 10;
    }

    // Zoom buttons
    bx += 16; // gap before zoom controls
    for (const { label, delta } of [{ label: 'Z-', delta: -0.25 }, { label: 'Z+', delta: 0.25 }]) {
      const btn = scene.add.text(bx, 68, label, {
        fontSize: '14px',
        fontFamily: 'monospace',
        color: '#ffffff',
        backgroundColor: '#334455',
        padding: { x: 6, y: 4 },
      }).setScrollFactor(0).setDepth(100).setInteractive({ useHandCursor: true });

      btn.on('pointerdown', () => {
        const hospitalScene = scene.scene.get('HospitalScene');
        if (!hospitalScene) return;
        const cam = hospitalScene.cameras.main;
        cam.setZoom(Phaser.Math.Clamp(cam.zoom + delta, 0.5, 4));
      });

      btn.on('pointerover', () => btn.setStyle({ backgroundColor: '#556677' }));
      btn.on('pointerout', () => btn.setStyle({ backgroundColor: '#334455' }));

      bx += btn.width + 6;
    }

    // Audio controls
    bx += 10;

    // Mute toggle
    this.muteBtn = scene.add.text(bx, 68, 'SND', {
      fontSize: '14px',
      fontFamily: 'monospace',
      color: '#88ff88',
      backgroundColor: '#334455',
      padding: { x: 6, y: 4 },
    }).setScrollFactor(0).setDepth(100).setInteractive({ useHandCursor: true });

    this.muteBtn.on('pointerdown', () => {
      const audioManager = scene.registry.get('audioManager') as AudioManager | undefined;
      if (!audioManager) return;
      const muted = audioManager.toggleMute();
      this.muteBtn.setText(muted ? 'MUTE' : 'SND');
      this.muteBtn.setColor(muted ? '#ff6666' : '#88ff88');
    });

    this.muteBtn.on('pointerover', () => this.muteBtn.setStyle({ backgroundColor: '#556677' }));
    this.muteBtn.on('pointerout', () => this.muteBtn.setStyle({ backgroundColor: '#334455' }));

    bx += this.muteBtn.width + 8;

    // Volume step (each click adjusts by 25%)
    const VOL_STEP = 0.25;

    // SFX volume controls
    const sfxLabel = scene.add.text(bx, 68, 'SFX', {
      fontSize: '12px',
      fontFamily: 'monospace',
      color: '#aaaacc',
      backgroundColor: '#000000aa',
      padding: { x: 4, y: 5 },
    }).setScrollFactor(0).setDepth(100);
    bx += sfxLabel.width + 2;

    for (const { label, delta } of [{ label: '-', delta: -VOL_STEP }, { label: '+', delta: VOL_STEP }]) {
      const btn = scene.add.text(bx, 68, label, {
        fontSize: '14px',
        fontFamily: 'monospace',
        color: '#ffffff',
        backgroundColor: '#334455',
        padding: { x: 5, y: 4 },
      }).setScrollFactor(0).setDepth(100).setInteractive({ useHandCursor: true });

      btn.on('pointerdown', () => {
        const am = scene.registry.get('audioManager') as AudioManager | undefined;
        if (!am) return;
        am.setSfxVolume(am.sfxVolume + delta);
      });
      btn.on('pointerover', () => btn.setStyle({ backgroundColor: '#556677' }));
      btn.on('pointerout', () => btn.setStyle({ backgroundColor: '#334455' }));
      bx += btn.width + 2;
    }

    bx += 6;

    // Music volume controls
    const musLabel = scene.add.text(bx, 68, 'MUS', {
      fontSize: '12px',
      fontFamily: 'monospace',
      color: '#aaaacc',
      backgroundColor: '#000000aa',
      padding: { x: 4, y: 5 },
    }).setScrollFactor(0).setDepth(100);
    bx += musLabel.width + 2;

    for (const { label, delta } of [{ label: '-', delta: -VOL_STEP }, { label: '+', delta: VOL_STEP }]) {
      const btn = scene.add.text(bx, 68, label, {
        fontSize: '14px',
        fontFamily: 'monospace',
        color: '#ffffff',
        backgroundColor: '#334455',
        padding: { x: 5, y: 4 },
      }).setScrollFactor(0).setDepth(100).setInteractive({ useHandCursor: true });

      btn.on('pointerdown', () => {
        const am = scene.registry.get('audioManager') as AudioManager | undefined;
        if (!am) return;
        am.setMusicVolume(am.musicVolume + delta);
      });
      btn.on('pointerover', () => btn.setStyle({ backgroundColor: '#556677' }));
      btn.on('pointerout', () => btn.setStyle({ backgroundColor: '#334455' }));
      bx += btn.width + 2;
    }
  }

  update(sim: SimulationEngine): void {
    this.timeText.setText(sim.clock.displayString);
    const speed = sim.clock.currentSpeed;
    const exerciseState = sim.getExerciseState();
    if (exerciseState === 'paused_for_inject') {
      this.speedText.setText('EXERCISE PAUSED').setColor('#ffaa44');
    } else {
      this.speedText.setText(speed === 0 ? 'PAUSED' : `Speed: ${speed}x`).setColor('#88ff88');
    }
  }
}
