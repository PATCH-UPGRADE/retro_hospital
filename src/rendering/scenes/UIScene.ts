import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { ClockDisplay } from '../ui/ClockDisplay';
import { EntityInfoPanel } from '../ui/EntityInfoPanel';
import { SidePanel } from '../ui/SidePanel';
import { StatsLineGraph } from '../ui/StatsLineGraph';
import { ReportOverlay } from '../ui/ReportOverlay';
import { ExerciseOverlay } from '../ui/ExerciseOverlay';
import { ExerciseStartPanel } from '../ui/ExerciseStartPanel';
import { GAME_WIDTH, GAME_HEIGHT, UI_BAR_HEIGHT, PANEL_WIDTH, GRAPH_HEIGHT } from '../../config/GameConfig';
import { SaveLoadOverlay } from '../ui/SaveLoadOverlay';
import { deserialize } from '../../simulation/persistence/SaveManager';
import { resetEntityIds } from '../../simulation/entities/Entity';
import { resetOrderIds } from '../../simulation/medical/Order';
import { resetDeviceIds } from '../../simulation/devices/MedicalDevice';
import type { SaveFile } from '../../simulation/persistence/SaveTypes';
import { CyberWipeEffect } from '../effects/CyberWipeEffect';

export class UIScene extends Phaser.Scene {
  private clockDisplay!: ClockDisplay;
  private infoPanel!: EntityInfoPanel;
  private sidePanel!: SidePanel;
  private statsGraph!: StatsLineGraph;
  private statsText!: Phaser.GameObjects.Text;
  private ehrStatusText!: Phaser.GameObjects.Text;
  private brokerStatusText!: Phaser.GameObjects.Text;
  private networkModeBtn!: Phaser.GameObjects.Text;
  private downtimeText!: Phaser.GameObjects.Text;
  private reportOverlay!: ReportOverlay;
  private exerciseOverlay!: ExerciseOverlay;
  private exerciseStartPanel!: ExerciseStartPanel;
  private saveLoadOverlay!: SaveLoadOverlay;
  private saveBtn!: Phaser.GameObjects.Text;
  private loadBtn!: Phaser.GameObjects.Text;
  private barBg!: Phaser.GameObjects.Rectangle;
  private statsUpdateCounter = 0;
  private lastSelectedId: string | null | undefined = undefined;

  constructor() {
    super({ key: 'UIScene' });
  }

  create(): void {
    const barWidth = GAME_WIDTH - PANEL_WIDTH;

    // Control bar background (left of people panel)
    this.barBg = this.add.rectangle(barWidth / 2, UI_BAR_HEIGHT / 2, barWidth, UI_BAR_HEIGHT, 0x0a0a1e, 0.95)
      .setScrollFactor(0).setDepth(99);

    // Separator line at bottom of bar
    this.add.rectangle(barWidth / 2, UI_BAR_HEIGHT - 1, barWidth, 2, 0x333366)
      .setScrollFactor(0).setDepth(100);

    // Vertical separator left of people panel
    this.add.rectangle(GAME_WIDTH - PANEL_WIDTH, GAME_HEIGHT / 2, 2, GAME_HEIGHT, 0x333366)
      .setScrollFactor(0).setDepth(160);

    // Horizontal separator above graph
    const graphTop = GAME_HEIGHT - GRAPH_HEIGHT;
    this.add.rectangle(barWidth / 2, graphTop, barWidth, 2, 0x333366)
      .setScrollFactor(0).setDepth(160);

    this.clockDisplay = new ClockDisplay(this);
    this.infoPanel = new EntityInfoPanel(this);
    this.sidePanel = new SidePanel(this);
    this.statsGraph = new StatsLineGraph(this);
    this.reportOverlay = new ReportOverlay(this);
    this.exerciseOverlay = new ExerciseOverlay(this);
    this.exerciseStartPanel = new ExerciseStartPanel(this);
    this.saveLoadOverlay = new SaveLoadOverlay(this);

    // Save / Load buttons in top bar
    this.saveBtn = this.add.text(170, 6, '[SAVE]', {
      fontSize: '11px', fontFamily: 'monospace', color: '#6688aa',
    }).setScrollFactor(0).setDepth(100).setInteractive({ useHandCursor: true });
    this.saveBtn.on('pointerover', () => this.saveBtn.setColor('#aaccff'));
    this.saveBtn.on('pointerout', () => this.saveBtn.setColor('#6688aa'));
    this.saveBtn.on('pointerdown', () => {
      if (!this.saveLoadOverlay.isVisible()) {
        this.saveLoadOverlay.show('save');
      }
    });

    this.loadBtn = this.add.text(220, 6, '[LOAD]', {
      fontSize: '11px', fontFamily: 'monospace', color: '#6688aa',
    }).setScrollFactor(0).setDepth(100).setInteractive({ useHandCursor: true });
    this.loadBtn.on('pointerover', () => this.loadBtn.setColor('#aaccff'));
    this.loadBtn.on('pointerout', () => this.loadBtn.setColor('#6688aa'));
    this.loadBtn.on('pointerdown', () => {
      if (!this.saveLoadOverlay.isVisible()) {
        this.saveLoadOverlay.show('load', (data: SaveFile) => {
          // Restart HospitalScene with save data
          this.registry.set('loadSaveData', data);
          this.scene.stop('UIScene');
          this.scene.stop('HospitalScene');
          this.scene.start('HospitalScene');
        });
      }
    });

    // Stats display (top bar, right of clock controls) — 3 lines: counts, queues, alerts
    this.statsText = this.add.text(280, 6, '', {
      fontSize: '13px',
      fontFamily: 'monospace',
      color: '#aaaaff',
      lineSpacing: 2,
    }).setScrollFactor(0).setDepth(100);

    // Network mode toggle button
    this.networkModeBtn = this.add.text(GAME_WIDTH - PANEL_WIDTH - 8, 18, '[NET: SEG]', {
      fontSize: '10px',
      fontFamily: 'monospace',
      color: '#6688ff',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(100)
      .setInteractive({ useHandCursor: true });

    this.networkModeBtn.on('pointerover', () => this.networkModeBtn.setColor('#aabbff'));
    this.networkModeBtn.on('pointerout', () => this.networkModeBtn.setColor('#6688ff'));
    this.networkModeBtn.on('pointerdown', () => {
      const s = this.registry.get('sim') as SimulationEngine | undefined;
      if (s) s.toggleNetworkMode();
    });

    // EHR status (pinned to bottom of title bar for max horizontal space)
    this.ehrStatusText = this.add.text(GAME_WIDTH - PANEL_WIDTH - 8, UI_BAR_HEIGHT - 6, '', {
      fontSize: '10px',
      fontFamily: 'monospace',
      color: '#ffaa44',
    }).setOrigin(1, 1).setScrollFactor(0).setDepth(100);

    // Broker status (top-right corner of control bar, left of side panel)
    this.brokerStatusText = this.add.text(GAME_WIDTH - PANEL_WIDTH - 8, 4, '', {
      fontSize: '10px',
      fontFamily: 'monospace',
      color: '#446644',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(100);

    // Downtime mode indicator (below broker status, above EHR)
    this.downtimeText = this.add.text(GAME_WIDTH - PANEL_WIDTH - 8, 30, '', {
      fontSize: '10px',
      fontFamily: 'monospace',
      color: '#ff8844',
    }).setOrigin(1, 0).setScrollFactor(0).setDepth(100).setVisible(false);

    // Attempt to auto-connect to local broker (silently ignores if not running)
    const sim = this.registry.get('sim') as SimulationEngine | undefined;
    if (sim) {
      sim.connectBroker('ws://localhost:3001').catch(() => {
        // Broker not running — normal for standalone use
      });

      // Cyber threat wipe effects
      sim.eventBus.on('cyber:activated', () => {
        new CyberWipeEffect(this, 'red').play();
      });
      sim.eventBus.on('cyber:resolved', () => {
        new CyberWipeEffect(this, 'blue').play();
      });

      // Exercise message command → show in overlay
      sim.eventBus.on('exercise:message', (data: { text: string }) => {
        if (!this.exerciseOverlay.isVisible()) {
          this.exerciseOverlay.showMessage(data.text);
        }
      });

      // Show exercise summary report when exercise completes
      sim.eventBus.on('afteraction:exercise_report_ready', () => {
        const summary = sim.getLatestExerciseSummary();
        if (summary && !this.reportOverlay.isVisible()) {
          this.reportOverlay.showExerciseSummary(summary);
        }
      });
    }
  }

  update(): void {
    const sim = this.registry.get('sim') as SimulationEngine | undefined;
    if (!sim) return;

    this.clockDisplay.update(sim);

    // Check for exercise start panel request from SidePanel
    if (this.registry.get('showExercisePanel')) {
      this.registry.set('showExercisePanel', false);
      if (!this.exerciseStartPanel.isVisible()) {
        this.exerciseStartPanel.show();
      }
    }

    // Check for exercise inject overlay
    const exerciseState = sim.getExerciseState();
    if (exerciseState === 'paused_for_inject' && !this.exerciseOverlay.isVisible() && !this.reportOverlay.isVisible()) {
      const inject = sim.getPendingInject();
      if (inject) {
        this.exerciseOverlay.show(inject, (choiceId) => {
          sim.makeExerciseChoice(choiceId);
        });
      }
    }

    // Update info panel — every frame for devices (live telemetry), throttled for people
    const selectedId = this.registry.get('selectedEntity') as string | null;
    const isDevice = selectedId ? !!sim.getDevice(selectedId) : false;
    if (selectedId !== this.lastSelectedId || isDevice) {
      this.lastSelectedId = selectedId;
      this.infoPanel.update(sim, selectedId);
    } else if (selectedId) {
      if (this.statsUpdateCounter % 15 === 0) {
        this.infoPanel.update(sim, selectedId);
      }
    }

    this.sidePanel.update(sim);
    this.statsGraph.update(sim);

    // Throttle stats text — every 15 frames (~250ms at 60fps)
    if (++this.statsUpdateCounter >= 15) {
      this.statsUpdateCounter = 0;

      // Network mode toggle label
      const netMode = sim.getNetworkMode();
      this.networkModeBtn.setText(netMode === 'flat' ? '[NET: FLAT]' : '[NET: SEG]');

      // EHR status indicator — show degraded/offline modules
      const degradedModules = sim.getEHRDegradedModules();
      if (degradedModules.length > 0) {
        const parts = degradedModules.map(({ name, state }) => `${name.toUpperCase()} ${state}`);
        this.ehrStatusText.setText(`EHR: ${parts.join('  ')}`);
        const hasOffline = degradedModules.some((m) => m.state === 'offline');
        this.ehrStatusText.setColor(hasOffline ? '#ff4444' : '#ffaa44').setVisible(true);
      } else {
        this.ehrStatusText.setVisible(false);
      }

      // Downtime mode indicator
      if (sim.downtimeManager.isDowntimeModeActive()) {
        const fallbacks = sim.downtimeManager.getActiveFallbacks();
        this.downtimeText.setText(`DOWNTIME: ${fallbacks.join(', ')}`).setVisible(true);
      } else {
        this.downtimeText.setVisible(false);
      }

      // Broker status indicator
      const brokerStatus = sim.brokerStatus;
      const liveDevices = sim.getBrokerDeviceIds().length;
      const [brokerLabel, brokerColor] = brokerStatus === 'connected'
        ? liveDevices > 0
          ? [`BROKER: ${liveDevices} live`, '#44ff88']
          : ['BROKER: connected', '#446644']
        : brokerStatus === 'connecting'
          ? ['BROKER: connecting…', '#ffaa44']
          : brokerStatus === 'error'
            ? ['BROKER: error', '#ff4444']
            : ['BROKER: offline', '#444466'];
      this.brokerStatusText.setText(brokerLabel).setColor(brokerColor);

      const stats = sim.getStats();
      const cyberCount = sim.getActiveThreats().length;

      // Surge indicator: blank for Normal, amber for Contingency, red flash for Diversion
      let surgeTag = '';
      if (stats.surgeLevel === 'Diversion') {
        surgeTag = '  [!! DIVERSION ACTIVE !!]';
      } else if (stats.surgeLevel === 'Contingency') {
        surgeTag = '  [SURGE: Contingency]';
      }
      const cyberSuffix = cyberCount > 0 ? `  [CYBER: ${cyberCount} active]` : '';

      // Color the stats text: red during diversion, amber during contingency, default otherwise
      const textColor = stats.surgeLevel === 'Diversion' ? '#ff4444'
        : stats.surgeLevel === 'Contingency' ? '#ffaa00'
        : '#aaaaff';
      this.statsText.setColor(textColor);

      this.statsText.setText(
        `Patients: ${stats.totalPatients}  Check-in: ${stats.checkInQueue}  Triage: ${stats.triageQueue}  Waiting: ${stats.waitingPatients}  Occ: ${Math.round(stats.occupancyPct)}%  Discharged: ${stats.totalDischarged}\n` +
        `Exam: ${stats.examRoomsOccupied}/${stats.examRoomsOccupied + stats.examRoomsAvailable}  Lab: ${stats.labQueue}  ER: ${stats.erQueue}  OR: ${stats.orQueue}  ICU: ${stats.icuQueue}  LWBS: ${stats.lwbsCount}  Diverted: ${stats.divertedCount}  Transferred: ${stats.testDivertedCount}  Medivac: ${stats.medivacCount}\n` +
        `${surgeTag}${cyberSuffix}`.trim(),
      );
    }
  }
}
