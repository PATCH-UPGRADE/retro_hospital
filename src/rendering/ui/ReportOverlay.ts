import Phaser from 'phaser';
import type { AfterActionReport } from '../../simulation/cyber/AfterActionReport';
import type { ExerciseSummaryReport } from '../../simulation/cyber/AfterActionReport';
import { GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH } from '../../config/GameConfig';

const OVERLAY_W = GAME_WIDTH - PANEL_WIDTH;
const CARD_W = 420;
const BASE_CARD_H = 360;
const CARD_X = (OVERLAY_W - CARD_W) / 2;

export class ReportOverlay {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;
  private backdrop: Phaser.GameObjects.Rectangle;
  private card: Phaser.GameObjects.Rectangle;
  private titleText: Phaser.GameObjects.Text;
  private bodyText: Phaser.GameObjects.Text;
  private scoreText: Phaser.GameObjects.Text;
  private scoreBar: Phaser.GameObjects.Rectangle;
  private scoreBarBg: Phaser.GameObjects.Rectangle;
  private dismissBtn: Phaser.GameObjects.Text;
  private _visible = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.container = scene.add.container(0, 0).setDepth(500).setScrollFactor(0).setVisible(false);

    // Semi-transparent dark backdrop
    this.backdrop = scene.add.rectangle(OVERLAY_W / 2, GAME_HEIGHT / 2, OVERLAY_W, GAME_HEIGHT, 0x000000, 0.6);
    this.backdrop.setInteractive(); // block clicks through
    this.container.add(this.backdrop);

    // Card background
    const CARD_Y = (GAME_HEIGHT - BASE_CARD_H) / 2;
    this.card = scene.add.rectangle(CARD_X + CARD_W / 2, CARD_Y + BASE_CARD_H / 2, CARD_W, BASE_CARD_H, 0x1a1a2e, 0.95);
    this.card.setStrokeStyle(2, 0x4444aa);
    this.container.add(this.card);

    // Title
    this.titleText = scene.add.text(CARD_X + 20, CARD_Y + 16, '', {
      fontSize: '18px', fontFamily: 'monospace', color: '#ffffff',
      wordWrap: { width: CARD_W - 40 },
    });
    this.container.add(this.titleText);

    // Body metrics
    this.bodyText = scene.add.text(CARD_X + 20, CARD_Y + 50, '', {
      fontSize: '13px', fontFamily: 'monospace', color: '#ccccdd',
      lineSpacing: 6,
      wordWrap: { width: CARD_W - 40 },
    });
    this.container.add(this.bodyText);

    // Score bar background
    this.scoreBarBg = scene.add.rectangle(CARD_X + 20, CARD_Y + BASE_CARD_H - 80, CARD_W - 40, 20, 0x333344);
    this.scoreBarBg.setOrigin(0, 0);
    this.container.add(this.scoreBarBg);

    // Score bar fill
    this.scoreBar = scene.add.rectangle(CARD_X + 20, CARD_Y + BASE_CARD_H - 80, 1, 20, 0x44ff44);
    this.scoreBar.setOrigin(0, 0);
    this.container.add(this.scoreBar);

    // Score label
    this.scoreText = scene.add.text(CARD_X + 20, CARD_Y + BASE_CARD_H - 54, '', {
      fontSize: '14px', fontFamily: 'monospace', color: '#ffffff',
    });
    this.container.add(this.scoreText);

    // Dismiss button
    this.dismissBtn = scene.add.text(CARD_X + CARD_W / 2, CARD_Y + BASE_CARD_H - 20, '[ Dismiss ]', {
      fontSize: '14px', fontFamily: 'monospace', color: '#88aaff',
    }).setOrigin(0.5, 1).setInteractive({ useHandCursor: true });

    this.dismissBtn.on('pointerover', () => this.dismissBtn.setColor('#bbddff'));
    this.dismissBtn.on('pointerout', () => this.dismissBtn.setColor('#88aaff'));
    this.dismissBtn.on('pointerdown', () => this.hide());
    this.container.add(this.dismissBtn);
  }

  show(report: AfterActionReport): void {
    const CARD_Y = (GAME_HEIGHT - BASE_CARD_H) / 2;
    this.layoutCard(BASE_CARD_H, CARD_Y);

    const durationHrs = (report.durationMinutes / 60).toFixed(1);
    const durationDays = (report.durationMinutes / 1440).toFixed(1);
    const durationStr = report.durationMinutes >= 1440
      ? `${durationDays} days (${durationHrs} hrs)`
      : `${durationHrs} hours`;

    this.titleText.setText(`AFTER-ACTION REPORT\n${report.scenarioName}`);

    const lines = [
      `Duration:        ${durationStr}`,
      ``,
      `LWBS:            ${report.lwbsDuringThreat}`,
      `Medivacs:        ${report.medivacsDuringThreat}`,
      `Diverted:        ${report.divertedDuringThreat}`,
      `Devices hit:     ${report.devicesCompromised}`,
    ];

    if (report.segmentsAffected.length > 0) {
      lines.push(`Segments:        ${report.segmentsAffected.join(', ')}`);
    }
    if (report.ehrModulesAffected.length > 0) {
      lines.push(`EHR modules:     ${report.ehrModulesAffected.join(', ')}`);
    }
    if (report.fallbacksUsed > 0) {
      lines.push(`Fallbacks used:  ${report.fallbacksUsed} (${report.fallbackFailures} failed)`);
    }

    this.bodyText.setText(lines.join('\n'));
    this.renderScoreBar(report.impactScore, BASE_CARD_H, (GAME_HEIGHT - BASE_CARD_H) / 2);

    this.container.setVisible(true);
    this._visible = true;
  }

  showExerciseSummary(report: ExerciseSummaryReport): void {
    // Dynamic card height: base + per-threat lines + per-decision lines
    const threatLineCount = report.threatSummaries.length;
    const decisionLineCount = report.decisionHistory.length;
    const cardH = BASE_CARD_H + threatLineCount * 20 + decisionLineCount * 20;
    const cardY = Math.max(10, (GAME_HEIGHT - cardH) / 2);
    this.layoutCard(cardH, cardY);

    const durationHrs = (report.durationMinutes / 60).toFixed(1);
    const durationDays = (report.durationMinutes / 1440).toFixed(1);
    const durationStr = report.durationMinutes >= 1440
      ? `${durationDays} days (${durationHrs} hrs)`
      : `${durationHrs} hours`;

    this.titleText.setText(`EXERCISE SUMMARY\n${report.exerciseName}`);

    const lines: string[] = [
      `Duration:        ${durationStr}`,
      ``,
      `LWBS:            ${report.lwbsDuringExercise}`,
      `Medivacs:        ${report.medivacsDuringExercise}`,
      `Diverted:        ${report.divertedDuringExercise}`,
      `Devices hit:     ${report.totalDevicesCompromised}`,
    ];

    if (report.fallbacksUsed > 0) {
      lines.push(`Fallbacks used:  ${report.fallbacksUsed} (${report.fallbackFailures} failed)`);
    }

    if (threatLineCount > 0) {
      lines.push(``);
      lines.push(`── Threats ──`);
      for (const t of report.threatSummaries) {
        const tDur = (t.durationMinutes / 60).toFixed(1);
        lines.push(`  ${t.scenarioName}: ${tDur}h, ${t.devicesCompromised} devices`);
      }
    }

    if (decisionLineCount > 0) {
      lines.push(``);
      lines.push(`── Decisions ──`);
      for (const decision of report.decisionHistory) {
        const timeStr = (decision.triggeredAt / 60).toFixed(1); // Convert to hours if needed
        lines.push(`  ${timeStr}h: Decision made`);
      }
    }

    this.bodyText.setText(lines.join('\n'));
    this.renderScoreBar(report.impactScore, cardH, cardY);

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

  private layoutCard(cardH: number, cardY: number): void {
    this.card.setPosition(CARD_X + CARD_W / 2, cardY + cardH / 2);
    this.card.setSize(CARD_W, cardH);
    this.titleText.setPosition(CARD_X + 20, cardY + 16);
    this.bodyText.setPosition(CARD_X + 20, cardY + 50);
    this.dismissBtn.setPosition(CARD_X + CARD_W / 2, cardY + cardH - 20);
  }

  private renderScoreBar(score: number, cardH: number, cardY: number): void {
    const barW = CARD_W - 40;
    const barY = cardY + cardH - 80;
    this.scoreBarBg.setPosition(CARD_X + 20, barY);
    this.scoreBar.setPosition(CARD_X + 20, barY);

    const fillW = Math.max(1, (score / 100) * barW);
    const barColor = score <= 30 ? 0x44ff44 : score <= 60 ? 0xffaa00 : 0xff4444;
    this.scoreBar.setSize(fillW, 20);
    this.scoreBar.setFillStyle(barColor);

    const label = score <= 30 ? 'LOW' : score <= 60 ? 'MODERATE' : 'HIGH';
    this.scoreText.setPosition(CARD_X + 20, barY + 26);
    this.scoreText.setText(`Impact Score: ${score}/100 — ${label}`);
    this.scoreText.setColor(score <= 30 ? '#44ff44' : score <= 60 ? '#ffaa00' : '#ff4444');
  }
}