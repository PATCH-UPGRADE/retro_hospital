import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { CYBER_SCENARIOS } from '../../simulation/cyber/CyberThreatScenario';

const PANEL_X = 12;
const PANEL_Y = 96; // just below the speed buttons (which sit at y=68)
const BTN_W = 190;
const BTN_H = 22;
const BTN_GAP = 4;

const COLOR_INACTIVE_BG = '#442222';
const COLOR_INACTIVE_HOVER = '#663333';
const COLOR_ACTIVE_BG = '#881111';
const COLOR_ACTIVE_HOVER = '#aa2222';
const COLOR_TITLE = '#ff4444';
const COLOR_INACTIVE_TEXT = '#ffaaaa';
const COLOR_ACTIVE_TEXT = '#ffffff';

export class CyberThreatPanel {
  private scene: Phaser.Scene;
  private titleText: Phaser.GameObjects.Text;
  private buttons: Array<{
    bg: Phaser.GameObjects.Text;
    scenarioId: string;
  }> = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.titleText = scene.add.text(PANEL_X, PANEL_Y, '⚡ CYBER THREATS', {
      fontSize: '11px',
      fontFamily: 'monospace',
      color: COLOR_TITLE,
      backgroundColor: '#00000099',
      padding: { x: 4, y: 2 },
    }).setScrollFactor(0).setDepth(100);

    let by = PANEL_Y + 20;
    for (const scenario of CYBER_SCENARIOS) {
      const btn = scene.add.text(PANEL_X, by, this.buttonLabel(scenario.id, false), {
        fontSize: '11px',
        fontFamily: 'monospace',
        color: COLOR_INACTIVE_TEXT,
        backgroundColor: COLOR_INACTIVE_BG,
        padding: { x: 6, y: 3 },
        fixedWidth: BTN_W,
      }).setScrollFactor(0).setDepth(100).setInteractive({ useHandCursor: true });

      const sid = scenario.id;
      btn.on('pointerdown', () => {
        const sim = scene.registry.get('sim') as SimulationEngine | undefined;
        if (!sim) return;
        if (sim.cyberThreatManager.isActive(sid)) {
          sim.resolveCyberThreat(sid);
        } else {
          sim.triggerCyberThreat(sid);
        }
      });

      btn.on('pointerover', () => {
        const sim = scene.registry.get('sim') as SimulationEngine | undefined;
        const active = sim?.cyberThreatManager.isActive(sid) ?? false;
        btn.setStyle({ backgroundColor: active ? COLOR_ACTIVE_HOVER : COLOR_INACTIVE_HOVER });
      });

      btn.on('pointerout', () => {
        const sim = scene.registry.get('sim') as SimulationEngine | undefined;
        const active = sim?.cyberThreatManager.isActive(sid) ?? false;
        btn.setStyle({ backgroundColor: active ? COLOR_ACTIVE_BG : COLOR_INACTIVE_BG });
      });

      this.buttons.push({ bg: btn, scenarioId: sid });
      by += BTN_H + BTN_GAP;
    }
  }

  update(sim: SimulationEngine): void {
    let pulseAlpha = 0.7 + 0.3 * Math.abs(Math.sin(Date.now() / 400));

    for (const { bg, scenarioId } of this.buttons) {
      const active = sim.cyberThreatManager.isActive(scenarioId);
      bg.setText(this.buttonLabel(scenarioId, active));
      bg.setStyle({
        color: active ? COLOR_ACTIVE_TEXT : COLOR_INACTIVE_TEXT,
        backgroundColor: active ? COLOR_ACTIVE_BG : COLOR_INACTIVE_BG,
      });
      if (active) {
        bg.setAlpha(pulseAlpha);
      } else {
        bg.setAlpha(1);
      }
    }
  }

  private buttonLabel(scenarioId: string, active: boolean): string {
    const scenario = CYBER_SCENARIOS.find((s) => s.id === scenarioId);
    if (!scenario) return scenarioId;
    const icon = scenario.icon.padEnd(3);
    const statusTag = active ? ' [ACTIVE]' : '';
    // Truncate name so it fits in fixed width
    const maxNameLen = 14;
    const name = scenario.name.length > maxNameLen
      ? scenario.name.slice(0, maxNameLen - 1) + '…'
      : scenario.name.padEnd(maxNameLen);
    return `${icon} ${name}${statusTag}`;
  }
}
