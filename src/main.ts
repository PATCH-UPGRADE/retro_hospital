import Phaser from 'phaser';
import { createGameConfig } from './config/GameConfig';
import { BootScene } from './rendering/scenes/BootScene';
import { HospitalScene } from './rendering/scenes/HospitalScene';
import { UIScene } from './rendering/scenes/UIScene';

const config = createGameConfig([BootScene, HospitalScene, UIScene]);
new Phaser.Game(config);
