/**
 * Pre-built tabletop exercise definitions.
 */

import { TabletopExercise } from './ExerciseTypes';

export const EXERCISES: TabletopExercise[] = [
  {
    id: 'ransomware_response',
    name: 'Ransomware Response',
    description: 'A phishing email leads to a VPN breach that escalates to full ransomware. Practice incident response decisions under pressure.',
    initialSpeed: 10,
    injects: [
      {
        id: 'rr-1',
        order: 1,
        title: 'Unusual Network Activity',
        narrative: 'The SOC alerts to anomalous outbound traffic from a workstation in administration. The traffic pattern matches known C2 beaconing. An employee reported clicking a link in a suspicious email 30 minutes ago.',
        trigger: { type: 'time', atMinutes: 30 },
        autoEffects: [{ type: 'trigger_threat', scenarioId: 'vpn_breach' }],
        choices: [
          {
            id: 'rr-1a',
            label: 'Investigate quietly',
            description: 'Monitor the traffic and gather forensic evidence before acting. Risk: attacker may escalate during investigation.',
            effects: [],
          },
          {
            id: 'rr-1b',
            label: 'Isolate immediately',
            description: 'Disconnect the compromised workstation and block the C2 IP at the firewall. Faster containment but alerts the attacker.',
            effects: [{ type: 'resolve_threat', scenarioId: 'vpn_breach' }],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'rr-2',
        order: 2,
        title: 'Ransomware Detected',
        narrative: 'Encryption activity detected across lab and imaging systems. Ransom note displayed on affected workstations demanding $2.5M in cryptocurrency. EHR systems are becoming unresponsive.',
        trigger: { type: 'time', atMinutes: 90 },
        autoEffects: [{ type: 'trigger_threat', scenarioId: 'ransomware' }],
        choices: [
          {
            id: 'rr-2a',
            label: 'Full network shutdown',
            description: 'Shut down all network segments to prevent further spread. Maximum disruption but stops encryption immediately.',
            effects: [],
          },
          {
            id: 'rr-2b',
            label: 'Activate downtime procedures',
            description: 'Switch to paper-based workflows and bedside alternatives. Clinical operations continue at reduced capacity.',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'rr-3',
        order: 3,
        title: 'Mass Casualty Incoming',
        narrative: 'EMS reports a multi-vehicle accident on the nearby highway. 5 patients incoming, 2 critical. Your hospital is the nearest Level 1 trauma center but systems are compromised.',
        trigger: { type: 'time', atMinutes: 180 },
        autoEffects: [
          { type: 'spawn_patients', patientCount: 3, patientSeverity: 'moderate' },
          { type: 'spawn_patients', patientCount: 2, patientSeverity: 'severe' },
        ],
        choices: [
          {
            id: 'rr-3a',
            label: 'Accept all patients',
            description: 'Accept all incoming patients despite degraded systems. Staff will manage with downtime procedures.',
            effects: [],
          },
          {
            id: 'rr-3b',
            label: 'Divert moderate cases',
            description: 'Accept only the 2 critical patients and divert the 3 moderate cases to other facilities.',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
    ],
  },
  {
    id: 'device_compromise',
    name: 'Device Compromise Escalation',
    description: 'A targeted attack progressively compromises medical devices across the hospital. Practice detection and containment of IoMT threats.',
    initialSpeed: 10,
    injects: [
      {
        id: 'dc-1',
        order: 1,
        title: 'Pump Anomaly',
        narrative: 'Biomedical engineering reports that ICU infusion pumps are showing unexpected rate changes. Telemetry data appears normal in the monitoring system but bedside nurses report discrepancies.',
        trigger: { type: 'time', atMinutes: 20 },
        autoEffects: [{ type: 'trigger_threat', scenarioId: 'pump_attack' }],
        choices: [
          {
            id: 'dc-1a',
            label: 'Switch to manual mode',
            description: 'Take all networked pumps offline and switch to manual infusion control.',
            effects: [{ type: 'resolve_threat', scenarioId: 'pump_attack' }],
          },
          {
            id: 'dc-1b',
            label: 'Continue monitoring',
            description: 'Increase bedside checks while the security team investigates the network.',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'dc-2',
        order: 2,
        title: 'Lateral Movement Detected',
        narrative: 'The attacker has moved from pump controllers to patient monitoring systems. Monitors in multiple units are showing frozen vital signs. The attack is spreading through the medical device VLAN.',
        trigger: { type: 'time', atMinutes: 60 },
        autoEffects: [{ type: 'trigger_threat', scenarioId: 'lateral_movement' }],
        choices: [
          {
            id: 'dc-2a',
            label: 'Segment the network',
            description: 'Emergency VLAN segmentation to isolate compromised segments.',
            effects: [],
          },
          {
            id: 'dc-2b',
            label: 'Full device network shutdown',
            description: 'Disconnect all medical devices from the network. Maximum disruption but guaranteed containment.',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'dc-3',
        order: 3,
        title: 'Monitoring Failure',
        narrative: 'Patient monitoring across the hospital is now offline. Critical care nurses report having no remote visibility into patient vitals. Manual monitoring is the only option.',
        trigger: { type: 'time', atMinutes: 120 },
        autoEffects: [{ type: 'trigger_threat', scenarioId: 'monitoring_down' }],
        choices: [
          {
            id: 'dc-3a',
            label: 'Emergency staffing increase',
            description: 'Call in additional nursing staff for 1:1 manual monitoring of critical patients.',
            effects: [],
          },
          {
            id: 'dc-3b',
            label: 'Transfer critical patients',
            description: 'Begin transferring the most critical patients to nearby hospitals with functioning monitoring.',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
    ],
  },
];
