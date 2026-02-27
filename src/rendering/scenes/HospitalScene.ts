import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { deserialize } from '../../simulation/persistence/SaveManager';
import { resetEntityIds } from '../../simulation/entities/Entity';
import { resetOrderIds } from '../../simulation/medical/Order';
import { resetDeviceIds } from '../../simulation/devices/MedicalDevice';
import type { SaveFile } from '../../simulation/persistence/SaveTypes';
import { TilemapRenderer } from '../map/TilemapRenderer';
import { PersonSprite } from '../sprites/PersonSprite';
import { DeviceSprite } from '../sprites/DeviceSprite';
import { CyberThreatOverlay } from '../sprites/CyberThreatOverlay';
import { NetworkTopologyRenderer } from '../network/NetworkTopologyRenderer';
import { TILE_SIZE, UI_BAR_HEIGHT, GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH, GRAPH_HEIGHT } from '../../config/GameConfig';
import { MAP_WIDTH, MAP_HEIGHT, ROOM_DEFINITIONS } from '../../config/HospitalLayout';
import { Room } from '../../simulation/hospital/Room';
import { RoomType } from '../../simulation/hospital/RoomType';
import { AudioManager } from '../audio/AudioManager';

export class HospitalScene extends Phaser.Scene {
  private sim!: SimulationEngine;
  private tilemapRenderer!: TilemapRenderer;
  private personSprites: Map<string, PersonSprite> = new Map();
  private deviceSprites: Map<string, DeviceSprite> = new Map();
  private selectedEntityId: string | null = null;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private camSpeed = 2;
  private deviceSyncCounter = 0;
  private cyberOverlays: Map<string, CyberThreatOverlay> = new Map();
  private networkTopology!: NetworkTopologyRenderer;
  private audioManager!: AudioManager;

  constructor() {
    super({ key: 'HospitalScene' });
  }

  create(): void {
    // Check for save data to load
    const saveData = this.registry.get('loadSaveData') as SaveFile | undefined;
    if (saveData) {
      this.registry.remove('loadSaveData');
      resetEntityIds();
      resetOrderIds();
      resetDeviceIds();
      this.sim = deserialize(saveData);
    } else {
      this.sim = new SimulationEngine();
    }

    // Make sim accessible to UI scene
    this.registry.set('sim', this.sim);

    // Render tilemap
    this.tilemapRenderer = new TilemapRenderer(this);
    this.tilemapRenderer.render(this.sim.map);

    // Set camera viewport below the control bar, left of people panel, above graph
    const viewportW = GAME_WIDTH - PANEL_WIDTH;
    const viewportH = GAME_HEIGHT - UI_BAR_HEIGHT - GRAPH_HEIGHT;
    this.cameras.main.setViewport(0, UI_BAR_HEIGHT, viewportW, viewportH);

    // Set world bounds
    const worldW = MAP_WIDTH * TILE_SIZE;
    const worldH = MAP_HEIGHT * TILE_SIZE;
    this.cameras.main.setBounds(0, 0, worldW, worldH);

    // Center camera
    this.cameras.main.centerOn(worldW / 2, worldH / 2);

    // Keyboard controls
    this.cursors = this.input.keyboard!.createCursorKeys();

    // Click to select entity
    let entityClickedThisFrame = false;
    this.input.on('gameobjectdown', (_pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject) => {
      // Find which person/device sprite was clicked
      for (const [id, ps] of this.personSprites) {
        if (ps.sprite === gameObject) {
          entityClickedThisFrame = true;
          this.selectEntity(id);
          return;
        }
      }
      for (const [id, ds] of this.deviceSprites) {
        if (ds.sprite === gameObject) {
          entityClickedThisFrame = true;
          this.selectEntity(id);
          return;
        }
      }
    });

    // Click empty space to deselect
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.downElement || pointer.downElement.tagName === 'CANVAS') {
        // Small delay to let gameobjectdown fire first
        this.time.delayedCall(50, () => {
          if (entityClickedThisFrame) {
            entityClickedThisFrame = false;
            return;
          }
          if (this.selectedEntityId) {
            this.deselectEntity();
          }
        });
      }
    });

    // Create network topology renderer (room icons + IT hub lines)
    this.networkTopology = new NetworkTopologyRenderer(this);

    // Render initial devices (they don't move)
    this.syncDeviceSprites();

    // Audio manager
    this.audioManager = new AudioManager();
    this.audioManager.init(this.sim.eventBus, this.registry);
    this.registry.set('audioManager', this.audioManager);

    // Apply volume prefs from menu
    const musicVol = this.registry.get('menuMusicVolume');
    const sfxVol = this.registry.get('menuSfxVolume');
    if (musicVol !== undefined) this.audioManager.setMusicVolume(musicVol);
    if (sfxVol !== undefined) this.audioManager.setSfxVolume(sfxVol);

    // Start simulation at 1x
    this.sim.setSpeed(1);

    // Auto-start exercise if selected from menu
    const exerciseId = this.registry.get('startExerciseId');
    if (exerciseId) {
      this.registry.remove('startExerciseId');
      this.sim.startExercise(exerciseId);
    }

    // Launch UI scene in parallel
    this.scene.launch('UIScene');
  }

  update(_time: number, delta: number): void {
    // Camera panning
    const cam = this.cameras.main;
    if (this.cursors.left.isDown) cam.scrollX -= this.camSpeed;
    if (this.cursors.right.isDown) cam.scrollX += this.camSpeed;
    if (this.cursors.up.isDown) cam.scrollY -= this.camSpeed;
    if (this.cursors.down.isDown) cam.scrollY += this.camSpeed;

    // Tick simulation
    const realDeltaSec = delta / 1000;
    this.sim.tick(realDeltaSec).catch((err) => console.error('Simulation tick error:', err));

    // Sync sprites
    this.syncPersonSprites();

    // Devices and room states rarely change — sync every 30 frames (~0.5s)
    if (++this.deviceSyncCounter >= 30) {
      this.deviceSyncCounter = 0;
      this.syncDeviceSprites();
      this.tilemapRenderer.updateRoomStates(this.sim.roomManager.getAllStatuses());
      this.syncCyberOverlays();
    }

    // Animate active cyber overlays every frame
    for (const overlay of this.cyberOverlays.values()) {
      if (overlay.isVisible) overlay.update(_time);
    }

    // Update network topology every 30 frames
    if (this.deviceSyncCounter === 0) {
      this.networkTopology.update(this.sim, _time);
    }
  }

  private syncPersonSprites(): void {
    const people = this.sim.getAllPeople();
    const activeIds = new Set<string>();

    // Group people by roomId so we can offset overlapping occupants
    const roomOccupants = new Map<string, string[]>();
    for (const person of people) {
      if (person.roomId) {
        let list = roomOccupants.get(person.roomId);
        if (!list) {
          list = [];
          roomOccupants.set(person.roomId, list);
        }
        list.push(person.id);
      }
    }

    // Rooms that use tight grid packing instead of horizontal spread
    const packedRoomIds = new Set<string>();
    const packedRooms = new Map<string, Room>();
    for (const type of [RoomType.WaitingRoom, RoomType.StaffRoom]) {
      const room = this.sim.map.getRoomsByType(type)[0];
      if (room) {
        packedRoomIds.add(room.id);
        packedRooms.set(room.id, room);
      }
    }

    for (const person of people) {
      activeIds.add(person.id);
      let sprite = this.personSprites.get(person.id);

      if (!sprite) {
        sprite = new PersonSprite(this, person.id, person.type, person.x, person.y);
        this.personSprites.set(person.id, sprite);
      }

      // Compute pixel offsets for room occupants
      let offsetPx = 0;
      let offsetPy = 0;
      if (person.roomId && packedRoomIds.has(person.roomId)) {
        // Tight grid packing for high-capacity rooms
        const packedRoom = packedRooms.get(person.roomId)!;
        const occupants = roomOccupants.get(person.roomId)!;
        const idx = occupants.indexOf(person.id);
        const spacing = 14; // tight spacing so sprites overlap slightly
        const roomPixelW = packedRoom.width * TILE_SIZE;
        const cols = Math.max(1, Math.floor(roomPixelW / spacing));
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        // Position relative to room top-left, then offset from room center
        const roomLeftPx = packedRoom.x * TILE_SIZE + spacing / 2 + 4;
        const roomTopPy = packedRoom.y * TILE_SIZE + spacing / 2 + 4;
        const personPx = roomLeftPx + col * spacing;
        const personPy = roomTopPy + row * spacing;
        // Convert to offsets from the person's tile-based position
        const tilePx = person.x * TILE_SIZE + TILE_SIZE / 2;
        const tilePy = person.y * TILE_SIZE + TILE_SIZE / 2;
        offsetPx = personPx - tilePx;
        offsetPy = personPy - tilePy;
      } else if (person.roomId) {
        const occupants = roomOccupants.get(person.roomId)!;
        if (occupants.length > 1) {
          const idx = occupants.indexOf(person.id);
          // Spread occupants evenly: center them around 0
          const spacing = TILE_SIZE;
          const totalWidth = (occupants.length - 1) * spacing;
          offsetPx = idx * spacing - totalWidth / 2;
        }
      }

      sprite.update(person.x, person.y, person.state, person.name, offsetPx, offsetPy, person.isBlocked);

      // Show info for selected entity
      sprite.setShowInfo(person.id === this.selectedEntityId);
    }

    // Remove sprites for entities that no longer exist
    for (const [id, sprite] of this.personSprites) {
      if (!activeIds.has(id)) {
        sprite.destroy();
        this.personSprites.delete(id);
      }
    }
  }

  private syncCyberOverlays(): void {
    const affectedRooms = this.sim.getAffectedRoomIds();

    // Show overlays for newly affected rooms
    for (const roomId of affectedRooms) {
      if (!this.cyberOverlays.has(roomId)) {
        const roomDef = ROOM_DEFINITIONS.find((r) => r.id === roomId);
        if (roomDef) {
          const overlay = new CyberThreatOverlay(this, roomDef);
          overlay.show();
          this.cyberOverlays.set(roomId, overlay);
        }
      }
    }

    // Remove overlays for rooms no longer affected
    for (const [roomId, overlay] of this.cyberOverlays) {
      if (!affectedRooms.has(roomId)) {
        overlay.hide();
        this.cyberOverlays.delete(roomId);
      }
    }
  }

  private syncDeviceSprites(): void {
    const devices = this.sim.getAllDevices();

    for (const device of devices) {
      let sprite = this.deviceSprites.get(device.id);

      if (!sprite) {
        sprite = new DeviceSprite(this, device.id, device.type, device.x, device.y);
        this.deviceSprites.set(device.id, sprite);
      }

      sprite.update(device.x, device.y, device.state, device.hasAdapter);
    }
  }

  private selectEntity(id: string): void {
    this.deselectEntity();
    this.selectedEntityId = id;
    this.registry.set('selectedEntity', id);
    this.events.emit('entitySelected', id);
  }

  private deselectEntity(): void {
    if (this.selectedEntityId) {
      const old = this.personSprites.get(this.selectedEntityId);
      old?.setShowInfo(false);
    }
    this.selectedEntityId = null;
    this.registry.set('selectedEntity', null);
    this.events.emit('entityDeselected');
  }
}
