import Phaser from 'phaser';
import { SimulationEngine } from '../../simulation/SimulationEngine';
import { RoomStatus } from '../../simulation/hospital/RoomManager';
import { CYBER_SCENARIOS } from '../../simulation/cyber/CyberThreatScenario';
import { ROOM_TO_SEGMENT } from '../../simulation/network/NetworkTypes';
import { GAME_WIDTH, GAME_HEIGHT, PANEL_WIDTH } from '../../config/GameConfig';

/** Colors for each entity type */
const TYPE_COLORS: Record<string, string> = {
  patient: '#44aaff',
  doctor: '#ffffff',
  nurse: '#44ff88',
  receptionist: '#ff88cc',
  technician: '#ffaa44',
  room: '#8888cc',
};

const ROOM_STATUS_COLORS: Partial<Record<RoomStatus, string>> = {
  Available: '#44cc44',
  Reserved: '#88aa44',
  Occupied: '#ffcc44',
  Cleaning: '#cccc44',
  Maintenance: '#ff8800',
  OutOfService: '#ff4444',
};

const DEVICE_TYPE_COLORS: Record<string, string> = {
  Monitor: '#00ff88',
  Ventilator: '#0088ff',
  ImagingMachine: '#ff8800',
  InfusionPump: '#ff00ff',
  LabAnalyzer: '#44ffff',
};

const DEVICE_STATE_COLORS: Record<string, string> = {
  Idle: '#44cc44',
  InUse: '#ffcc44',
  Maintenance: '#ff8800',
  Broken: '#ff4444',
};

const ROW_HEIGHT = 18;
const HEADER_HEIGHT = 26;
const PADDING = 8;
const UPDATE_INTERVAL_MS = 500; // throttle rebuilds
const TAB_BAR_HEIGHT = 28;

type TabId = 'people' | 'rooms' | 'devices' | 'threats';

interface RowEntry {
  id: string;
  name: string;
  type: string;
  state: string;
  location: string;
  activity: string;
  color: string;
}

/** Reusable row display: 4 text objects + 1 hit area */
interface RowSlot {
  nameCol: Phaser.GameObjects.Text;
  stateCol: Phaser.GameObjects.Text;
  locCol: Phaser.GameObjects.Text;
  actCol: Phaser.GameObjects.Text;
  hitArea: Phaser.GameObjects.Rectangle;
  boundId: string | null;
}

/** Reusable header display */
interface HeaderSlot {
  label: Phaser.GameObjects.Text;
  line: Phaser.GameObjects.Rectangle;
}

/** One slot per cyber threat scenario in the Threats tab */
interface ThreatSlot {
  titleText: Phaser.GameObjects.Text;
  statusText: Phaser.GameObjects.Text;
  descText: Phaser.GameObjects.Text;
  durationText: Phaser.GameObjects.Text;
  hitArea: Phaser.GameObjects.Rectangle;
  divider: Phaser.GameObjects.Rectangle;
  boundId: string | null;
}

/** Device detail panel — all text lines fixed, updated every frame */
interface DeviceDetailView {
  backBtn: Phaser.GameObjects.Text;
  deviceName: Phaser.GameObjects.Text;
  deviceTypeLine: Phaser.GameObjects.Text;
  roomLine: Phaser.GameObjects.Text;
  idLine: Phaser.GameObjects.Text;
  patientLine: Phaser.GameObjects.Text;
  compromisedBadge: Phaser.GameObjects.Text;
  pacsOfflineBadge: Phaser.GameObjects.Text;
  telemetryHeader: Phaser.GameObjects.Text;
  telem1: Phaser.GameObjects.Text;
  telem2: Phaser.GameObjects.Text;
  telem3: Phaser.GameObjects.Text;
  telem4: Phaser.GameObjects.Text;
  telem5: Phaser.GameObjects.Text;
  alarmHeader: Phaser.GameObjects.Text;
  alarmLine: Phaser.GameObjects.Text;
  alarmSuppLine: Phaser.GameObjects.Text;
  maintHeader: Phaser.GameObjects.Text;
  maintBar: Phaser.GameObjects.Text;
  maintNumbers: Phaser.GameObjects.Text;
  adapterHeader: Phaser.GameObjects.Text;
  adapterLine: Phaser.GameObjects.Text;
  divider1: Phaser.GameObjects.Rectangle;
  divider2: Phaser.GameObjects.Rectangle;
  divider3: Phaser.GameObjects.Rectangle;
}

export class SidePanel {
  private scene: Phaser.Scene;
  private scrollY: number = 0;
  private maxScroll: number = 0;
  private activeTab: TabId = 'people';

  // Panel elements
  private panelBg!: Phaser.GameObjects.Rectangle;
  private maskShape!: Phaser.GameObjects.Rectangle;
  private contentContainer!: Phaser.GameObjects.Container;

  // Tab bar elements (fixed, above scroll mask)
  private tabTexts: Map<TabId, Phaser.GameObjects.Text> = new Map();
  private tabUnderlines: Map<TabId, Phaser.GameObjects.Rectangle> = new Map();

  // Object pools — reuse instead of destroy/create
  private rowSlots: RowSlot[] = [];
  private headerSlots: HeaderSlot[] = [];
  private visibleRows: number = 0;
  private visibleHeaders: number = 0;
  private threatSlots: ThreatSlot[] = [];

  // Device detail view
  private detailDeviceId: string | null = null;
  private deviceDetailView: DeviceDetailView | null = null;

  // Exercise elements
  private exerciseBtn: Phaser.GameObjects.Text | null = null;
  private exerciseProgressText: Phaser.GameObjects.Text | null = null;

  // Throttle
  private lastUpdateTime: number = 0;
  private lastData: string = '';

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.createPanel();
  }

  private createPanel(): void {
    const px = GAME_WIDTH - PANEL_WIDTH;
    const panelH = GAME_HEIGHT;

    // Background — full height
    this.panelBg = this.scene.add.rectangle(
      px + PANEL_WIDTH / 2, panelH / 2,
      PANEL_WIDTH, panelH, 0x0a0a1e, 0.92,
    ).setScrollFactor(0).setDepth(150);

    // Scroll on panel background
    this.panelBg.setInteractive();
    this.panelBg.on('wheel', (_pointer: Phaser.Input.Pointer, _dx: number, dy: number) => {
      this.scrollY = Phaser.Math.Clamp(this.scrollY + dy * 0.5, 0, this.maxScroll);
    });

    // Tab bar
    this.createTabBar(px);

    // Content container
    this.contentContainer = this.scene.add.container(px, 0)
      .setScrollFactor(0).setDepth(151);

    // Mask for scrolling — starts below tab bar
    const maskTop = TAB_BAR_HEIGHT + PADDING;
    this.maskShape = this.scene.add.rectangle(
      px + PANEL_WIDTH / 2, maskTop + (GAME_HEIGHT - maskTop) / 2,
      PANEL_WIDTH, GAME_HEIGHT - maskTop,
      0xffffff,
    ).setScrollFactor(0).setVisible(false);

    const mask = this.maskShape.createGeometryMask();
    this.contentContainer.setMask(mask);
  }

  private createTabBar(px: number): void {
    const tabs: { id: TabId; label: string }[] = [
      { id: 'people', label: 'People' },
      { id: 'rooms', label: 'Rooms' },
      { id: 'devices', label: 'Devices' },
      { id: 'threats', label: 'Threats' },
    ];

    const tabWidth = PANEL_WIDTH / tabs.length;

    for (let i = 0; i < tabs.length; i++) {
      const tab = tabs[i];
      const cx = px + tabWidth * i + tabWidth / 2;

      const text = this.scene.add.text(cx, TAB_BAR_HEIGHT / 2, tab.label, {
        fontSize: '12px',
        fontFamily: 'monospace',
        fontStyle: 'bold',
        color: tab.id === this.activeTab ? '#ffffff' : '#666688',
      }).setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(155);

      text.setInteractive({ useHandCursor: true });
      text.on('pointerdown', () => this.switchTab(tab.id));

      const underline = this.scene.add.rectangle(
        cx, TAB_BAR_HEIGHT - 1, tabWidth - 12, 2,
        0x6666ff,
      ).setScrollFactor(0).setDepth(155).setVisible(tab.id === this.activeTab);

      this.tabTexts.set(tab.id, text);
      this.tabUnderlines.set(tab.id, underline);
    }

    // Separator line below tab bar
    this.scene.add.rectangle(
      px + PANEL_WIDTH / 2, TAB_BAR_HEIGHT, PANEL_WIDTH, 1, 0x333366,
    ).setScrollFactor(0).setDepth(155);
  }

  private switchTab(tab: TabId): void {
    if (tab === this.activeTab && !this.detailDeviceId) return;

    // Exit device detail view if switching tabs
    if (this.detailDeviceId) {
      this.clearDetailView();
      this.detailDeviceId = null;
    }

    // Hide content from the previous tab
    if (this.activeTab === 'threats') {
      this.hideAllThreatSlots();
    } else {
      for (let i = 0; i < this.visibleRows; i++) {
        this.rowSlots[i].nameCol.setVisible(false);
        this.rowSlots[i].stateCol.setVisible(false);
        this.rowSlots[i].locCol.setVisible(false);
        this.rowSlots[i].actCol.setVisible(false);
        this.rowSlots[i].hitArea.setVisible(false);
      }
      for (let i = 0; i < this.visibleHeaders; i++) {
        this.headerSlots[i].label.setVisible(false);
        this.headerSlots[i].line.setVisible(false);
      }
      this.visibleRows = 0;
      this.visibleHeaders = 0;
    }

    this.activeTab = tab;
    this.scrollY = 0;
    this.lastData = ''; // force rebuild on next non-threat update

    // Update tab visuals
    for (const [id, text] of this.tabTexts) {
      text.setColor(id === tab ? '#ffffff' : '#666688');
    }
    for (const [id, underline] of this.tabUnderlines) {
      underline.setVisible(id === tab);
    }
  }

  update(sim: SimulationEngine): void {
    // Check if a device has been selected from the registry
    const selectedId: string | null = this.scene.registry.get('selectedEntity') ?? null;

    // Determine if selected entity is a device
    const isDevice = selectedId ? !!sim.getDevice(selectedId) : false;

    if (isDevice && selectedId !== this.detailDeviceId) {
      // Entering device detail mode
      this.enterDeviceDetail(selectedId!, sim);
    } else if (!isDevice && this.detailDeviceId) {
      // Exiting device detail mode (person selected or deselected)
      this.clearDetailView();
      this.detailDeviceId = null;
      this.lastData = '';
    }

    // If in device detail mode, update it every frame and return
    if (this.detailDeviceId) {
      this.contentContainer.setY(TAB_BAR_HEIGHT + PADDING);
      this.updateDeviceDetail(sim, this.detailDeviceId);
      return;
    }

    // Apply scroll offset always
    const topOffset = TAB_BAR_HEIGHT + PADDING;
    this.contentContainer.setY(-this.scrollY + topOffset);

    // Threats tab updates every frame (buttons pulse, timers tick)
    if (this.activeTab === 'threats') {
      this.updateThreatContent(sim);
      return;
    }

    // Throttle other tabs
    const now = performance.now();
    if (now - this.lastUpdateTime < UPDATE_INTERVAL_MS) return;
    this.lastUpdateTime = now;

    const rows = this.buildActiveRows(sim);
    const dataKey = rows.map((r) => `${r.id}|${r.state}|${r.location}`).join(';');

    if (dataKey !== this.lastData) {
      this.lastData = dataKey;
      this.hideAllThreatSlots();
      this.updateContent(rows);
    }
  }

  // ── Device Detail View ─────────────────────────────────────────────────────

  private enterDeviceDetail(deviceId: string, _sim: SimulationEngine): void {
    // Hide existing list content
    this.hideAllThreatSlots();
    for (let i = 0; i < this.visibleRows; i++) {
      this.rowSlots[i].nameCol.setVisible(false);
      this.rowSlots[i].stateCol.setVisible(false);
      this.rowSlots[i].locCol.setVisible(false);
      this.rowSlots[i].actCol.setVisible(false);
      this.rowSlots[i].hitArea.setVisible(false);
    }
    for (let i = 0; i < this.visibleHeaders; i++) {
      this.headerSlots[i].label.setVisible(false);
      this.headerSlots[i].line.setVisible(false);
    }
    this.visibleRows = 0;
    this.visibleHeaders = 0;

    this.detailDeviceId = deviceId;

    // Create detail view objects if not yet created
    if (!this.deviceDetailView) {
      this.deviceDetailView = this.createDeviceDetailView();
    }
    this.showDetailView();
  }

  private createDeviceDetailView(): DeviceDetailView {
    const add = (y: number, text: string, opts: Phaser.Types.GameObjects.Text.TextStyle): Phaser.GameObjects.Text => {
      const t = this.scene.add.text(PADDING, y, text, {
        fontSize: '11px', fontFamily: 'monospace', color: '#aaaaaa', ...opts,
      });
      this.contentContainer.add(t);
      return t;
    };

    const addDivider = (y: number): Phaser.GameObjects.Rectangle => {
      const r = this.scene.add.rectangle(PANEL_WIDTH / 2, y, PANEL_WIDTH - PADDING * 2, 1, 0x333355);
      this.contentContainer.add(r);
      return r;
    };

    let y = 0;

    const backBtn = add(y, '← Back', { fontSize: '11px', color: '#6688ff' });
    backBtn.setInteractive({ useHandCursor: true });
    backBtn.on('pointerover', () => backBtn.setColor('#aabbff'));
    backBtn.on('pointerout', () => backBtn.setColor('#6688ff'));
    backBtn.on('pointerdown', () => {
      this.scene.registry.set('selectedEntity', null);
    });
    y += 20;

    const deviceName = add(y, '', { fontSize: '14px', color: '#ffffff', fontStyle: 'bold' });
    y += 20;
    const deviceTypeLine = add(y, '', { fontSize: '11px', color: '#aaaaaa' });
    y += 16;
    const roomLine = add(y, '', { fontSize: '11px', color: '#888899' });
    y += 16;
    const idLine = add(y, '', { fontSize: '11px', color: '#556677' });
    y += 16;
    const patientLine = add(y, '', { fontSize: '11px', color: '#44aaff' });
    y += 20;

    const compromisedBadge = add(y, '', { fontSize: '12px', color: '#ff4444', fontStyle: 'bold' });
    y += 18;
    const pacsOfflineBadge = add(y, '', { fontSize: '11px', color: '#ffaa44', fontStyle: 'bold' });
    y += 18;

    const divider1 = addDivider(y); y += 8;
    const telemetryHeader = add(y, '── Telemetry ──', { fontSize: '11px', color: '#666688' });
    y += 18;
    const telem1 = add(y, '', {}); y += 16;
    const telem2 = add(y, '', {}); y += 16;
    const telem3 = add(y, '', {}); y += 16;
    const telem4 = add(y, '', {}); y += 16;
    const telem5 = add(y, '', {}); y += 20;

    const divider2 = addDivider(y); y += 8;
    const alarmHeader = add(y, '── Alarms ──', { fontSize: '11px', color: '#666688' });
    y += 18;
    const alarmLine = add(y, '', { fontSize: '11px', color: '#ff6644' });
    y += 16;
    const alarmSuppLine = add(y, '', { fontSize: '11px', color: '#ff8800', fontStyle: 'bold' });
    y += 20;

    const divider3 = addDivider(y); y += 8;
    const maintHeader = add(y, '── Maintenance ──', { fontSize: '11px', color: '#666688' });
    y += 18;
    const maintBar = add(y, '', { fontSize: '11px', color: '#88aaff' });
    y += 16;
    const maintNumbers = add(y, '', { fontSize: '10px', color: '#666688' });
    y += 20;

    const adapterHeader = add(y, '── Adapter ──', { fontSize: '11px', color: '#666688' });
    y += 18;
    const adapterLine = add(y, '', { fontSize: '11px', color: '#668866' });

    return {
      backBtn, deviceName, deviceTypeLine, roomLine, idLine, patientLine,
      compromisedBadge, pacsOfflineBadge,
      telemetryHeader,
      telem1, telem2, telem3, telem4, telem5,
      alarmHeader, alarmLine, alarmSuppLine,
      maintHeader, maintBar, maintNumbers,
      adapterHeader, adapterLine,
      divider1, divider2, divider3,
    };
  }

  private showDetailView(): void {
    if (!this.deviceDetailView) return;
    const v = this.deviceDetailView;
    const all: (Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle)[] = [
      v.backBtn, v.deviceName, v.deviceTypeLine, v.roomLine, v.idLine, v.patientLine,
      v.compromisedBadge, v.pacsOfflineBadge,
      v.telemetryHeader, v.telem1, v.telem2, v.telem3, v.telem4, v.telem5,
      v.alarmHeader, v.alarmLine, v.alarmSuppLine,
      v.maintHeader, v.maintBar, v.maintNumbers,
      v.adapterHeader, v.adapterLine,
      v.divider1, v.divider2, v.divider3,
    ];
    for (const item of all) item.setVisible(true);
  }

  private clearDetailView(): void {
    if (!this.deviceDetailView) return;
    const v = this.deviceDetailView;
    const all: (Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle)[] = [
      v.backBtn, v.deviceName, v.deviceTypeLine, v.roomLine, v.idLine, v.patientLine,
      v.compromisedBadge, v.pacsOfflineBadge,
      v.telemetryHeader, v.telem1, v.telem2, v.telem3, v.telem4, v.telem5,
      v.alarmHeader, v.alarmLine, v.alarmSuppLine,
      v.maintHeader, v.maintBar, v.maintNumbers,
      v.adapterHeader, v.adapterLine,
      v.divider1, v.divider2, v.divider3,
    ];
    for (const item of all) item.setVisible(false);
  }

  private updateDeviceDetail(sim: SimulationEngine, deviceId: string): void {
    const device = sim.getDevice(deviceId);
    if (!device || !this.deviceDetailView) return;

    const v = this.deviceDetailView;
    const t = device.telemetry;
    const typeColor = DEVICE_TYPE_COLORS[device.deviceType] ?? '#aaaaaa';
    const stateCol = DEVICE_STATE_COLORS[device.state] ?? '#aaaaaa';

    // Header
    v.deviceName.setText(device.label).setColor(typeColor);
    v.deviceTypeLine.setText(`${device.deviceType}  [${device.state}]`).setColor(stateCol);

    const room = device.roomId ? sim.map.getRoom(device.roomId) : null;
    v.roomLine.setText(room ? `Room: ${room.label}` : 'Room: —');
    v.idLine.setText(`ID: ${device.id}`);

    if (device.assignedPatientId) {
      const pat = sim.patients.get(device.assignedPatientId);
      v.patientLine.setText(pat ? `Patient: ${pat.name}` : 'Patient: —').setVisible(true);
    } else {
      v.patientLine.setText('').setVisible(false);
    }

    // Compromised badge
    const pulse = 0.6 + 0.4 * Math.abs(Math.sin(Date.now() / 350));
    if (device.isCompromised) {
      v.compromisedBadge.setText('[!! COMPROMISED !!]').setAlpha(pulse).setVisible(true);
    } else {
      v.compromisedBadge.setVisible(false);
    }

    // PACS offline badge — show for imaging-segment devices when imaging is blocked
    const deviceSegment = device.roomId ? ROOM_TO_SEGMENT[device.roomId] : null;
    if (deviceSegment === 'imaging' && !sim.cyberThreatManager.isImagingEnabled()) {
      v.pacsOfflineBadge.setText('[PACS OFFLINE]').setAlpha(pulse).setVisible(true);
    } else {
      v.pacsOfflineBadge.setVisible(false);
    }

    // Telemetry fields
    const fields: [string, string][] = [];
    switch (t.deviceType) {
      case 'InfusionPump':
        fields.push(['Drug', t.drugName]);
        fields.push(['Conc', t.concentration]);
        fields.push(['Rate', `${t.rateMLperHr.toFixed(1)} mL/hr`]);
        fields.push(['VTBI', `${t.vtbi.toFixed(0)} mL`]);
        fields.push(['Infused', `${t.volumeInfused.toFixed(1)} mL`]);
        break;
      case 'Monitor':
        fields.push(['HR', `${Math.round(t.heartRate)} bpm`]);
        fields.push(['SpO2', `${t.spo2.toFixed(0)}%`]);
        fields.push(['NIBP', `${Math.round(t.nibpSystolic)}/${Math.round(t.nibpDiastolic)} mmHg`]);
        fields.push(['RespRate', `${Math.round(t.respRate)} br/min`]);
        fields.push(['Temp', `${t.tempCelsius.toFixed(1)} °C`]);
        break;
      case 'Ventilator':
        fields.push(['Mode', t.mode]);
        fields.push(['TV', `${Math.round(t.tidalVolumeMl)} mL`]);
        fields.push(['PEEP', `${t.peepCmH2O.toFixed(1)} cmH₂O`]);
        fields.push(['FiO2', `${Math.round(t.fiO2Pct)}%`]);
        fields.push(['PeakP', `${t.peakPressureCmH2O.toFixed(1)} cmH₂O`]);
        break;
      case 'ImagingMachine':
        fields.push(['Type', t.subType]);
        fields.push(['kVp', `${Math.round(t.kvp)}`]);
        fields.push(['Protocol', t.protocol]);
        fields.push(['Scan', t.scanStatus]);
        fields.push(['Dose', `${t.radiationDoseMgy.toFixed(2)} mGy`]);
        break;
      case 'LabAnalyzer':
        fields.push(['Reagent', `${Math.round(t.reagentLevelPct)}%`]);
        fields.push(['Queue', `${t.samplesQueued}`]);
        fields.push(['Processed', `${t.samplesProcessed}`]);
        fields.push(['Status', t.runStatus]);
        fields.push(['Cal.Age', `${Math.round(t.lastCalibrationMinutes)} min`]);
        break;
    }

    const telemSlots = [v.telem1, v.telem2, v.telem3, v.telem4, v.telem5];
    for (let i = 0; i < telemSlots.length; i++) {
      if (i < fields.length) {
        const [label, value] = fields[i];
        telemSlots[i].setText(`${label.padEnd(9)}: ${value}`).setVisible(true);
      } else {
        telemSlots[i].setText('').setVisible(false);
      }
    }

    // Alarms
    const visibleAlarms = device.alarmsSupressed ? [] : t.alarms;
    if (visibleAlarms.length > 0) {
      v.alarmLine.setText(visibleAlarms.join(', ')).setColor('#ff6644').setVisible(true);
    } else {
      v.alarmLine.setText('[none]').setColor('#446644').setVisible(true);
    }

    if (device.alarmsSupressed) {
      v.alarmSuppLine.setText('Alarms: [SUPPRESSED]').setVisible(true);
    } else {
      v.alarmSuppLine.setVisible(false);
    }

    // Maintenance bar
    const pct = Math.min(100, Math.round((device.usageMinutes / device.maintenanceInterval) * 100));
    const barLen = 16;
    const filled = Math.round((pct / 100) * barLen);
    const bar = '█'.repeat(filled) + '░'.repeat(barLen - filled);
    const barColor = pct > 90 ? '#ff4444' : pct > 70 ? '#ff8800' : '#88aaff';
    v.maintBar.setText(`${bar} ${pct}%`).setColor(barColor);
    v.maintNumbers.setText(`${Math.round(device.usageMinutes)} / ${device.maintenanceInterval} min`);

    // Adapter source
    v.adapterLine.setText(`Source: ${device.adapterSource}`);
  }

  // ── Tab content builders ───────────────────────────────────────────────────

  private buildActiveRows(sim: SimulationEngine): RowEntry[] {
    switch (this.activeTab) {
      case 'people': return this.buildPeopleRows(sim);
      case 'rooms': return this.buildRoomRows(sim);
      case 'devices': return this.buildDeviceRows(sim);
      case 'threats': return [];
    }
  }

  private buildPeopleRows(sim: SimulationEngine): RowEntry[] {
    const rows: RowEntry[] = [];

    // Doctors
    for (const d of sim.doctors.values()) {
      const room = d.roomId ? sim.map.getRoom(d.roomId) : null;
      let activity = '';
      if (d.currentPatientId) {
        const pat = sim.patients.get(d.currentPatientId);
        activity = pat ? `→ ${pat.name}` : '';
      }
      if (d.patientIds.length > 1) {
        activity += ` (${d.patientIds.length} pts)`;
      }
      rows.push({
        id: d.id, name: d.name, type: 'doctor',
        state: d.state, location: room?.label ?? locFromPos(d, sim),
        activity, color: TYPE_COLORS.doctor,
      });
    }

    // Nurses
    for (const n of sim.nurses.values()) {
      const room = n.roomId ? sim.map.getRoom(n.roomId) : null;
      let activity = '';
      if (n.assignedPatientId) {
        const pat = sim.patients.get(n.assignedPatientId);
        activity = pat ? `→ ${pat.name}` : '';
      }
      rows.push({
        id: n.id, name: n.name, type: 'nurse',
        state: n.state, location: room?.label ?? locFromPos(n, sim),
        activity, color: TYPE_COLORS.nurse,
      });
    }

    // Technicians
    for (const t of sim.technicians.values()) {
      const room = t.roomId ? sim.map.getRoom(t.roomId) : null;
      let activity = '';
      if (t.assignedOrderId) activity = `order ${t.assignedOrderId}`;
      rows.push({
        id: t.id, name: t.name, type: 'technician',
        state: t.state, location: room?.label ?? locFromPos(t, sim),
        activity, color: TYPE_COLORS.technician,
      });
    }

    // Receptionists
    for (const r of sim.receptionists.values()) {
      const room = r.roomId ? sim.map.getRoom(r.roomId) : null;
      let activity = '';
      if (r.assignedPatientId) {
        const pat = sim.patients.get(r.assignedPatientId);
        activity = pat ? `→ ${pat.name}` : '';
      }
      rows.push({
        id: r.id, name: r.name, type: 'receptionist',
        state: r.state, location: room?.label ?? 'Reception',
        activity, color: TYPE_COLORS.receptionist,
      });
    }

    // Patients
    for (const p of sim.patients.values()) {
      const room = p.roomId ? sim.map.getRoom(p.roomId) : null;
      let activity = '';
      if (p.complaint) activity = p.complaint;
      if (p.diagnosis) activity = p.diagnosis;
      const pendingTests = p.pendingOrders.filter((o) => o.status !== 'Reviewed');
      if (pendingTests.length > 0) {
        activity += ` [${pendingTests.map((o) => o.testType.replace('_', '')).join(',')}]`;
      }
      rows.push({
        id: p.id, name: p.name, type: 'patient',
        state: p.state, location: room?.label ?? locFromPos(p, sim),
        activity, color: TYPE_COLORS.patient,
      });
    }

    return rows;
  }

  private buildRoomRows(sim: SimulationEngine): RowEntry[] {
    const rows: RowEntry[] = [];

    const statuses = sim.roomManager.getAllStatuses();
    for (const { roomId, status } of statuses) {
      const room = sim.map.getRoom(roomId);
      if (!room) continue;
      const patientId = sim.roomManager.getReservedPatientId(roomId);
      let activity = '';
      if (patientId) {
        const pat = sim.patients.get(patientId);
        activity = pat ? `← ${pat.name}` : '';
      }
      rows.push({
        id: roomId, name: room.label, type: 'room',
        state: status, location: room.type,
        activity, color: TYPE_COLORS.room,
      });
    }

    return rows;
  }

  private buildDeviceRows(sim: SimulationEngine): RowEntry[] {
    const rows: RowEntry[] = [];

    // Group by device type
    const grouped = new Map<string, RowEntry[]>();
    for (const device of sim.devices.values()) {
      const roomDef = device.roomId ? sim.map.getRoom(device.roomId) : null;
      let activity = '';
      if (device.assignedPatientId) {
        const pat = sim.patients.get(device.assignedPatientId);
        activity = pat ? `→ ${pat.name}` : '';
      } else if (device.state === 'InUse') {
        const pct = Math.min(100, Math.round((device.usageMinutes / device.maintenanceInterval) * 100));
        activity = `${pct}%`;
      }
      if (device.isCompromised) activity = '[COMP]' + (activity ? ' ' + activity : '');

      const entry: RowEntry = {
        id: device.id,
        name: device.label,
        type: device.deviceType,
        state: device.state,
        location: roomDef?.label ?? `(${Math.round(device.x)},${Math.round(device.y)})`,
        activity,
        color: device.isCompromised ? '#ff4444' : (DEVICE_TYPE_COLORS[device.deviceType] ?? '#aaaaaa'),
      };

      if (!grouped.has(device.deviceType)) grouped.set(device.deviceType, []);
      grouped.get(device.deviceType)!.push(entry);
    }

    for (const entries of grouped.values()) {
      rows.push(...entries);
    }

    return rows;
  }

  /** Update content in-place using pooled objects instead of destroy/recreate */
  private updateContent(rows: RowEntry[]): void {
    let y = 0;
    let currentType = '';
    let headerIdx = 0;
    let rowIdx = 0;

    for (const row of rows) {
      // Group header
      if (row.type !== currentType) {
        currentType = row.type;
        const typeRows = rows.filter((r) => r.type === currentType);
        const count = typeRows.length;
        let headerLabel = `${currentType.toUpperCase()}S (${count})`;
        if (currentType === 'room') {
          const down = typeRows.filter((r) => r.state === 'Maintenance' || r.state === 'OutOfService').length;
          headerLabel = down > 0 ? `ROOMS (${count}) — ${down} down` : `ROOMS (${count})`;
        }

        const slot = this.getHeaderSlot(headerIdx);
        slot.label.setText(headerLabel).setPosition(PADDING, y + 4).setColor(row.color).setVisible(true);
        slot.line.setPosition(PANEL_WIDTH / 2, y + HEADER_HEIGHT - 2).setVisible(true);
        headerIdx++;

        y += HEADER_HEIGHT;
      }

      // Row
      const stateShort = shortenState(row.state);
      const locShort = row.location.length > 10 ? row.location.substring(0, 9) + '…' : row.location;
      const actShort = row.activity.length > 16 ? row.activity.substring(0, 15) + '…' : row.activity;

      const slot = this.getRowSlot(rowIdx);

      slot.nameCol.setText(row.name).setPosition(PADDING, y + 1).setColor(row.color).setVisible(true);
      slot.stateCol.setText(stateShort).setPosition(100, y + 1).setColor(stateColor(row.state)).setVisible(true);
      slot.locCol.setText(locShort).setPosition(175, y + 1).setVisible(true);
      slot.actCol.setText(actShort).setPosition(PANEL_WIDTH - PADDING, y + 1).setVisible(true);

      slot.hitArea.setPosition(PANEL_WIDTH / 2, y + ROW_HEIGHT / 2).setVisible(true);
      // Rebind click only if ID changed
      if (slot.boundId !== row.id) {
        slot.hitArea.removeAllListeners();
        const rowId = row.id;
        slot.hitArea.on('pointerover', () => slot.hitArea.setFillStyle(0x333355, 0.6));
        slot.hitArea.on('pointerout', () => slot.hitArea.setFillStyle(0x000000, 0));
        slot.hitArea.on('pointerdown', () => {
          this.scene.registry.set('selectedEntity', rowId);
        });
        slot.boundId = row.id;
      }

      rowIdx++;
      y += ROW_HEIGHT;
    }

    // Hide unused slots
    for (let i = headerIdx; i < this.visibleHeaders; i++) {
      this.headerSlots[i].label.setVisible(false);
      this.headerSlots[i].line.setVisible(false);
    }
    for (let i = rowIdx; i < this.visibleRows; i++) {
      this.rowSlots[i].nameCol.setVisible(false);
      this.rowSlots[i].stateCol.setVisible(false);
      this.rowSlots[i].locCol.setVisible(false);
      this.rowSlots[i].actCol.setVisible(false);
      this.rowSlots[i].hitArea.setVisible(false);
    }
    this.visibleHeaders = headerIdx;
    this.visibleRows = rowIdx;

    this.maxScroll = Math.max(0, y - (GAME_HEIGHT - TAB_BAR_HEIGHT - 20));
  }

  /** Get or create a header slot from the pool */
  private getHeaderSlot(index: number): HeaderSlot {
    if (index < this.headerSlots.length) return this.headerSlots[index];

    const label = this.scene.add.text(0, 0, '', {
      fontSize: '12px', fontFamily: 'monospace', color: '#ffffff', fontStyle: 'bold',
    });
    const line = this.scene.add.rectangle(0, 0, PANEL_WIDTH - PADDING * 2, 1, 0x444466);
    this.contentContainer.add([label, line]);

    const slot: HeaderSlot = { label, line };
    this.headerSlots.push(slot);
    return slot;
  }

  // ── Threats tab ────────────────────────────────────────────────────────────

  private readonly THREAT_SLOT_H = 54; // px per scenario card

  private getOrCreateThreatSlot(index: number): ThreatSlot {
    if (index < this.threatSlots.length) return this.threatSlots[index];

    const titleText = this.scene.add.text(PADDING, 0, '', {
      fontSize: '12px', fontFamily: 'monospace', color: '#ffaaaa', fontStyle: 'bold',
    });
    const statusText = this.scene.add.text(PANEL_WIDTH - PADDING, 0, '', {
      fontSize: '11px', fontFamily: 'monospace', color: '#ff4444',
    }).setOrigin(1, 0);
    const descText = this.scene.add.text(PADDING, 16, '', {
      fontSize: '10px', fontFamily: 'monospace', color: '#887788',
      wordWrap: { width: PANEL_WIDTH - PADDING * 2 },
    });
    const durationText = this.scene.add.text(PADDING, 36, '', {
      fontSize: '10px', fontFamily: 'monospace', color: '#664444',
    });
    const hitArea = this.scene.add.rectangle(
      PANEL_WIDTH / 2, this.THREAT_SLOT_H / 2, PANEL_WIDTH, this.THREAT_SLOT_H, 0x000000, 0,
    ).setInteractive({ useHandCursor: true });
    const divider = this.scene.add.rectangle(
      PANEL_WIDTH / 2, this.THREAT_SLOT_H - 1, PANEL_WIDTH - PADDING * 2, 1, 0x332222,
    );

    this.contentContainer.add([hitArea, divider, titleText, statusText, descText, durationText]);

    const slot: ThreatSlot = { titleText, statusText, descText, durationText, hitArea, divider, boundId: null };
    this.threatSlots.push(slot);
    return slot;
  }

  private updateThreatContent(sim: SimulationEngine): void {
    // Header text (reuse first header slot)
    const activeCount = sim.getActiveThreats().length;
    const header = this.getHeaderSlot(0);
    const headerLabel = activeCount > 0
      ? `CYBER THREATS — ${activeCount} ACTIVE`
      : 'CYBER THREATS';
    header.label.setText(headerLabel)
      .setPosition(PADDING, 4)
      .setColor(activeCount > 0 ? '#ff4444' : '#888899')
      .setVisible(true);
    header.line.setPosition(PANEL_WIDTH / 2, HEADER_HEIGHT - 2).setVisible(true);
    if (this.visibleHeaders < 1) this.visibleHeaders = 1;

    const pulse = 0.65 + 0.35 * Math.abs(Math.sin(Date.now() / 400));

    let y = HEADER_HEIGHT + 4;

    // Exercise controls
    const exerciseState = sim.getExerciseState();
    if (!this.exerciseBtn) {
      this.exerciseBtn = this.scene.add.text(0, 0, '', {
        fontSize: '11px', fontFamily: 'monospace', color: '#88aaff',
        backgroundColor: '#1a1a3a', padding: { x: 6, y: 3 },
      }).setInteractive({ useHandCursor: true });
      this.exerciseBtn.on('pointerover', () => this.exerciseBtn?.setColor('#bbddff'));
      this.exerciseBtn.on('pointerout', () => this.exerciseBtn?.setColor('#88aaff'));
      this.exerciseBtn.on('pointerdown', () => {
        // Emit event for UIScene to handle showing the start panel
        this.scene.registry.set('showExercisePanel', true);
      });
      this.contentContainer.add(this.exerciseBtn);
    }
    if (!this.exerciseProgressText) {
      this.exerciseProgressText = this.scene.add.text(0, 0, '', {
        fontSize: '11px', fontFamily: 'monospace', color: '#ffaa44',
      });
      this.contentContainer.add(this.exerciseProgressText);
    }

    if (exerciseState === 'idle') {
      this.exerciseBtn.setText('[ Start Exercise ]').setPosition(PADDING, y).setVisible(true);
      this.exerciseProgressText.setVisible(false);
      y += 24;
    } else if (exerciseState === 'running' || exerciseState === 'paused_for_inject') {
      this.exerciseBtn.setVisible(false);
      const progress = sim.exerciseRunner.progress;
      const name = sim.exerciseRunner.currentExercise?.name ?? '';
      const statusLabel = exerciseState === 'paused_for_inject' ? 'PAUSED' : 'IN PROGRESS';
      this.exerciseProgressText
        .setText(`${name} — ${statusLabel}\nInject ${progress.current}/${progress.total}`)
        .setPosition(PADDING, y)
        .setColor(exerciseState === 'paused_for_inject' ? '#ffaa44' : '#88ff88')
        .setVisible(true);
      y += 34;
    } else if (exerciseState === 'completed') {
      this.exerciseBtn.setText('[ Start Exercise ]').setPosition(PADDING, y).setVisible(true);
      this.exerciseProgressText.setText('Last exercise completed').setPosition(PADDING + 130, y + 2).setColor('#888899').setVisible(true);
      y += 24;
    }

    y += 4;

    for (let i = 0; i < CYBER_SCENARIOS.length; i++) {
      const scenario = CYBER_SCENARIOS[i];
      const active = sim.cyberThreatManager.isActive(scenario.id);
      const slot = this.getOrCreateThreatSlot(i);

      // Reposition slot vertically
      slot.titleText.setPosition(PADDING, y);
      slot.statusText.setPosition(PANEL_WIDTH - PADDING, y);
      slot.descText.setPosition(PADDING, y + 16);
      slot.durationText.setPosition(PADDING, y + 36);
      slot.hitArea.setPosition(PANEL_WIDTH / 2, y + this.THREAT_SLOT_H / 2);
      slot.divider.setPosition(PANEL_WIDTH / 2, y + this.THREAT_SLOT_H - 1);

      // Title
      slot.titleText
        .setText(`[${scenario.icon}] ${scenario.name}`)
        .setColor(active ? '#ff8888' : '#996666')
        .setVisible(true);

      // Status badge
      if (active) {
        const threat = sim.getActiveThreats().find((t) => t.scenario.id === scenario.id);
        const remainDays = threat ? (threat.remainingMinutes / 1440).toFixed(1) : '?';
        slot.statusText.setText(`${remainDays}d left`).setColor('#ff4444').setAlpha(pulse).setVisible(true);
      } else {
        slot.statusText.setText('[ trigger ]').setColor('#553333').setAlpha(1).setVisible(true);
      }

      // Description (truncate to 2 lines)
      const descTrunc = scenario.description.length > 70
        ? scenario.description.slice(0, 68) + '…'
        : scenario.description;
      slot.descText.setText(descTrunc).setVisible(true);

      // Duration hint
      const days = scenario.durationMinutes / 1440;
      slot.durationText
        .setText(`Auto-resolves in ~${days}d game time`)
        .setColor(active ? '#885555' : '#443333')
        .setVisible(true);

      slot.hitArea.setAlpha(1).setVisible(true);
      slot.divider.setVisible(true);

      // Hover highlight + click
      if (slot.boundId !== scenario.id) {
        slot.hitArea.removeAllListeners();
        const sid = scenario.id;
        slot.hitArea.on('pointerover', () => {
          slot.hitArea.setFillStyle(active ? 0x551111 : 0x331111, 0.6);
        });
        slot.hitArea.on('pointerout', () => slot.hitArea.setFillStyle(0x000000, 0));
        slot.hitArea.on('pointerdown', () => {
          const s = this.scene.registry.get('sim') as SimulationEngine | undefined;
          if (!s) return;
          if (s.cyberThreatManager.isActive(sid)) {
            s.resolveCyberThreat(sid);
          } else {
            s.triggerCyberThreat(sid);
          }
        });
        slot.boundId = scenario.id;
      }

      y += this.THREAT_SLOT_H + 2;
    }

    // Downtime mode section
    if (sim.downtimeManager.isDowntimeModeActive()) {
      y += 8;
      const dtHeader = this.getHeaderSlot(1);
      const fallbacks = sim.downtimeManager.getActiveFallbacks();
      dtHeader.label
        .setText(`DOWNTIME MODE — ${fallbacks.length} fallback${fallbacks.length > 1 ? 's' : ''} active`)
        .setPosition(PADDING, y)
        .setColor('#ff8844')
        .setVisible(true);
      dtHeader.line.setPosition(PANEL_WIDTH / 2, y + HEADER_HEIGHT - 6).setVisible(true);
      if (this.visibleHeaders < 2) this.visibleHeaders = 2;

      y += HEADER_HEIGHT;
      for (const pathway of fallbacks) {
        const fallback = sim.downtimeManager.getFallback(pathway);
        if (!fallback) continue;
        // Reuse a threat slot for display
        const idx = CYBER_SCENARIOS.length + fallbacks.indexOf(pathway);
        const slot = this.getOrCreateThreatSlot(idx);
        slot.titleText.setText(`${pathway.toUpperCase()} fallback`).setColor('#ff8844').setPosition(PADDING, y).setVisible(true);
        slot.descText.setText(`Method: ${fallback.method.replace(/_/g, ' ')}`).setColor('#886644').setPosition(PADDING, y + 16).setVisible(true);
        slot.durationText.setText(`${fallback.durationMult}x duration, ${(fallback.failureRate * 100).toFixed(0)}% fail rate`).setColor('#664422').setPosition(PADDING, y + 30).setVisible(true);
        slot.statusText.setVisible(false);
        slot.hitArea.setAlpha(0).setVisible(false);
        slot.divider.setPosition(PANEL_WIDTH / 2, y + 44).setVisible(true);
        y += 48;
      }
    }

    this.maxScroll = Math.max(0, y - (GAME_HEIGHT - TAB_BAR_HEIGHT - 20));
  }

  private hideAllThreatSlots(): void {
    for (const slot of this.threatSlots) {
      slot.titleText.setVisible(false);
      slot.statusText.setVisible(false);
      slot.descText.setVisible(false);
      slot.durationText.setVisible(false);
      slot.hitArea.setVisible(false);
      slot.divider.setVisible(false);
    }
  }

  /** Get or create a row slot from the pool */
  private getRowSlot(index: number): RowSlot {
    if (index < this.rowSlots.length) return this.rowSlots[index];

    const nameCol = this.scene.add.text(0, 0, '', {
      fontSize: '11px', fontFamily: 'monospace', color: '#ffffff',
    });
    const stateCol = this.scene.add.text(0, 0, '', {
      fontSize: '11px', fontFamily: 'monospace', color: '#aaaaaa',
    });
    const locCol = this.scene.add.text(0, 0, '', {
      fontSize: '10px', fontFamily: 'monospace', color: '#888899',
    });
    const actCol = this.scene.add.text(0, 0, '', {
      fontSize: '10px', fontFamily: 'monospace', color: '#99aa88',
    }).setOrigin(1, 0);

    const hitArea = this.scene.add.rectangle(
      0, 0, PANEL_WIDTH, ROW_HEIGHT, 0x000000, 0,
    ).setInteractive({ useHandCursor: true });

    this.contentContainer.add([hitArea, nameCol, stateCol, locCol, actCol]);

    const slot: RowSlot = { nameCol, stateCol, locCol, actCol, hitArea, boundId: null };
    this.rowSlots.push(slot);
    return slot;
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function locFromPos(entity: { x: number; y: number }, sim: SimulationEngine): string {
  const room = sim.map.getRoomAt(Math.round(entity.x), Math.round(entity.y));
  if (room) return room.label;
  return `(${Math.round(entity.x)},${Math.round(entity.y)})`;
}

function shortenState(state: string): string {
  const map: Record<string, string> = {
    'WaitingForCheckIn': 'WaitChkIn',
    'CheckingIn': 'ChkIn',
    'WaitingForTriage': 'WaitTriage',
    'InTriage': 'Triage',
    'WaitingForRoom': 'WaitRoom',
    'MovingToExam': '→Exam',
    'WaitingForDoctor': 'WaitDoc',
    'InExam': 'Exam',
    'MovingToLab': '→Lab',
    'WaitingForTest': 'WaitTest',
    'InTest': 'Testing',
    'MovingToExamPostTest': '→Exam',
    'WaitingForResults': 'WaitRes',
    'InReview': 'Review',
    'MovingToPharmacy': '→Pharm',
    'AtPharmacy': 'Pharmacy',
    'InTreatment': 'Treating',
    'Discharging': 'Leaving',
    'Discharged': 'Gone',
    'MovingToPatient': '→Patient',
    'ReviewingResults': 'Review',
    'MovingToIdle': '→Idle',
    'Triaging': 'Triage',
    'Administering': 'Admin',
    'MovingToER': '→ER',
    'InERBay': 'ER Bay',
    'WaitingForOR': 'WaitOR',
    'MovingToOR': '→OR',
    'InSurgery': 'Surgery',
    'MovingToICU': '→ICU',
    'InICU': 'ICU',
  };
  return map[state] ?? state;
}

function stateColor(state: string): string {
  // Device states
  const deviceColor = DEVICE_STATE_COLORS[state];
  if (deviceColor) return deviceColor;

  // Room statuses
  const roomColor = ROOM_STATUS_COLORS[state as RoomStatus];
  if (roomColor) return roomColor;

  if (state.startsWith('Waiting') || state === 'Idle' || state === 'OffShift') return '#777788';
  if (state.startsWith('Moving') || state === 'Arriving' || state === 'Discharging') return '#88aa44';
  if (state.startsWith('In') || state === 'Examining' || state === 'Treating' || state === 'Triaging' || state === 'Operating') return '#ffcc44';
  if (state === 'CheckingIn' || state === 'AtPharmacy' || state === 'ReviewingResults') return '#ffcc44';
  return '#aaaaaa';
}
