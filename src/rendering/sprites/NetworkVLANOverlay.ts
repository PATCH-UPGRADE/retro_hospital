import Phaser from 'phaser';
import { NetworkSegmentState } from '../../simulation/network/NetworkTypes';
import { TILE_SIZE } from '../../config/GameConfig';

/**
 * VLAN segment overlay for a single room.
 * - online:   invisible (alpha 0)
 * - degraded: segment color fill, alpha 0.12, amber pulse ~1 Hz
 * - offline:  red fill, alpha 0.25, fast red pulse ~2 Hz
 */
export class NetworkVLANOverlay {
  private rect: Phaser.GameObjects.Rectangle;
  private segmentColor: number;

  constructor(
    scene: Phaser.Scene,
    tileX: number,
    tileY: number,
    tileW: number,
    tileH: number,
    segmentColor: number,
  ) {
    this.segmentColor = segmentColor;

    const px = tileX * TILE_SIZE;
    const py = tileY * TILE_SIZE;
    const pw = tileW * TILE_SIZE;
    const ph = tileH * TILE_SIZE;

    this.rect = scene.add.rectangle(
      px + pw / 2,
      py + ph / 2,
      pw,
      ph,
      segmentColor,
      0,
    ).setDepth(5); // above tilemap but below sprites (sprites are ~10+)
  }

  update(state: NetworkSegmentState, time: number): void {
    if (state === 'online') {
      this.rect.setFillStyle(this.segmentColor, 0);
      return;
    }

    if (state === 'degraded') {
      // Amber pulse at ~1 Hz (1000 ms period)
      const pulse = 0.08 + 0.04 * Math.abs(Math.sin((time / 1000) * Math.PI));
      this.rect.setFillStyle(this.segmentColor, pulse);
    } else {
      // Offline: red fill, fast pulse ~2 Hz
      const pulse = 0.18 + 0.07 * Math.abs(Math.sin((time / 500) * Math.PI));
      this.rect.setFillStyle(0xff2222, pulse);
    }
  }

  destroy(): void {
    this.rect.destroy();
  }
}
