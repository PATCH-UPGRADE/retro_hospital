import Phaser from 'phaser';
import { TILE_SIZE } from '../../config/GameConfig';
import { HospitalMap } from '../../simulation/hospital/HospitalMap';
import { ROOM_DEFINITIONS, HALLWAY_ROWS, MAP_WIDTH, MAP_HEIGHT } from '../../config/HospitalLayout';
import { RoomType } from '../../simulation/hospital/RoomType';
import { RoomStatus } from '../../simulation/hospital/RoomManager';

const ROOM_STATUS_TINTS: Partial<Record<RoomStatus, number>> = {
  Cleaning: 0xffff88,
  Maintenance: 0xffaa44,
  OutOfService: 0xff4444,
};

const ROOM_BORDER_COLORS: Partial<Record<RoomStatus, number>> = {
  Cleaning: 0xcccc44,
  Maintenance: 0xff8800,
  OutOfService: 0xff2222,
};

export class TilemapRenderer {
  private scene: Phaser.Scene;
  private tileSprites: Phaser.GameObjects.Image[][] = [];
  private roomLabels: Phaser.GameObjects.Text[] = [];
  private roomTiles: Map<string, Phaser.GameObjects.Image[]> = new Map();
  private roomBorders: Map<string, Phaser.GameObjects.Rectangle> = new Map();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  render(map: HospitalMap): void {
    const grid = map.getGrid();

    // Render all tiles
    for (let y = 0; y < MAP_HEIGHT; y++) {
      this.tileSprites[y] = [];
      for (let x = 0; x < MAP_WIDTH; x++) {
        const isWalkable = grid[y]?.[x] === 0;
        let textureKey = 'tile_wall';
        let tileRoom: ReturnType<typeof map.getRoomAt> = undefined;

        if (isWalkable) {
          // Check if it's a hallway row
          if (HALLWAY_ROWS.includes(y)) {
            textureKey = 'tile_hallway';
          } else {
            // Find which room this belongs to
            tileRoom = map.getRoomAt(x, y);
            if (tileRoom) {
              textureKey = `tile_${tileRoom.type}`;
            } else {
              textureKey = 'tile_hallway'; // Connector corridors
            }
          }
        }

        const sprite = this.scene.add.image(
          x * TILE_SIZE + TILE_SIZE / 2,
          y * TILE_SIZE + TILE_SIZE / 2,
          textureKey,
        );
        this.tileSprites[y][x] = sprite;

        // Build room-to-tiles lookup
        if (tileRoom) {
          let tiles = this.roomTiles.get(tileRoom.id);
          if (!tiles) {
            tiles = [];
            this.roomTiles.set(tileRoom.id, tiles);
          }
          tiles.push(sprite);
        }
      }
    }

    // Add room labels and border rectangles
    for (const roomDef of ROOM_DEFINITIONS) {
      const cx = (roomDef.x + roomDef.width / 2) * TILE_SIZE;
      const cy = (roomDef.y + roomDef.height / 2) * TILE_SIZE;
      const label = this.scene.add.text(cx, cy, roomDef.label, {
        fontSize: '12px',
        fontFamily: 'monospace',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3,
      }).setOrigin(0.5).setDepth(50);
      this.roomLabels.push(label);

      // Pre-create border rectangle (hidden by default)
      const border = this.scene.add.rectangle(
        cx, cy,
        roomDef.width * TILE_SIZE, roomDef.height * TILE_SIZE,
      ).setStrokeStyle(3, 0xffffff, 1).setFillStyle().setVisible(false);
      this.roomBorders.set(roomDef.id, border);
    }
  }

  updateRoomStates(statuses: Array<{ roomId: string; status: RoomStatus }>): void {
    // Clear all room tints and hide borders
    for (const tiles of this.roomTiles.values()) {
      for (const tile of tiles) {
        tile.clearTint();
      }
    }
    for (const border of this.roomBorders.values()) {
      border.setVisible(false);
    }

    // Apply status-based tints and borders
    for (const { roomId, status } of statuses) {
      const tint = ROOM_STATUS_TINTS[status];
      if (tint !== undefined) {
        const tiles = this.roomTiles.get(roomId);
        if (tiles) {
          for (const tile of tiles) {
            tile.setTint(tint);
          }
        }
      }

      const borderColor = ROOM_BORDER_COLORS[status];
      if (borderColor !== undefined) {
        const border = this.roomBorders.get(roomId);
        if (border) {
          border.setStrokeStyle(3, borderColor, 1);
          border.setVisible(true);
        }
      }
    }
  }
}
