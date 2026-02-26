import Phaser from 'phaser';

export const GAME_WIDTH = 1480;
export const GAME_HEIGHT = 700;
export const TILE_SIZE = 32;
export const ZOOM = 1;

/** Height of the top control bar (clock, speed, stats) */
export const UI_BAR_HEIGHT = 96;

/** Height of the bottom line graph area */
export const GRAPH_HEIGHT = 160;

/** Width of the always-open people panel on the right */
export const PANEL_WIDTH = 280;

export function createGameConfig(scenes: Phaser.Types.Scenes.SceneType[]): Phaser.Types.Core.GameConfig {
  return {
    type: Phaser.AUTO,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    parent: 'game-container',
    pixelArt: true,
    zoom: ZOOM,
    backgroundColor: '#16213e',
    scene: scenes,
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
  };
}
