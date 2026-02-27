/**
 * Pre-built tabletop exercise definitions.
 *
 * Exercises 1–2 are enhanced versions of the originals with branching paths.
 * Exercises 3–5 are new scenarios based on real-world incidents and research
 * (Change Healthcare, Dameff/Tully, CISA insider threat CTEP).
 */

import { TabletopExercise } from './ExerciseTypes';

export const EXERCISES: TabletopExercise[] = [
  // ─── Exercise 1: Ransomware Response (enhanced with branching) ───────────
  {
    id: 'ransomware_response',
    name: 'Ransomware Response',
    description:
      'A phishing email leads to a VPN breach that escalates to full ransomware. Early containment can short-circuit the attack — or it detonates into a mass casualty crisis.',
    initialSpeed: 10,
    injects: [
      {
        id: 'rr-1',
        order: 1,
        title: 'Unusual Network Activity',
        narrative:
          'The SOC alerts to anomalous outbound traffic from a workstation in administration. The traffic pattern matches known C2 beaconing. An employee reported clicking a link in a suspicious email 30 minutes ago.',
        trigger: { type: 'time', atMinutes: 30 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'vpn_breach' } }],
        choices: [
          {
            id: 'rr-1a',
            label: 'Isolate immediately',
            description:
              'Disconnect the compromised workstation and block the C2 IP at the firewall. Faster containment but alerts the attacker.',
            effects: [{ command: 'resolve_threat', params: { scenarioId: 'vpn_breach' } }],
            nextInjectId: 'rr-1c',
          },
          {
            id: 'rr-1b',
            label: 'Investigate quietly',
            description:
              'Monitor the traffic and gather forensic evidence before acting. Risk: attacker may escalate during investigation.',
            effects: [],
            nextInjectId: 'rr-2',
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'rr-1c',
        order: 2,
        title: 'Contained — Forensic Recovery',
        narrative:
          'Rapid isolation succeeded. The attacker\'s foothold is eliminated before lateral movement could begin. Forensic analysis reveals the phishing email targeted three other employees — all links are now blocked. IT begins a full credential rotation and endpoint sweep. Lessons learned: detection-to-containment time was under 45 minutes, well within best-practice thresholds.',
        trigger: { type: 'time', atMinutes: 60 },
        autoEffects: [
          { command: 'show_message', params: { text: 'VPN breach contained. Forensic recovery underway. Exercise complete — early containment path.' } },
        ],
        choices: [],
        pauseOnTrigger: true,
        nextInjectId: null,
      },
      {
        id: 'rr-2',
        order: 3,
        title: 'Ransomware Detected',
        narrative:
          'Encryption activity detected across lab and imaging systems. Ransom note displayed on affected workstations demanding $2.5M in cryptocurrency. EHR systems are becoming unresponsive. The investigation window has closed — the attacker escalated while you gathered evidence.',
        trigger: { type: 'time', atMinutes: 90 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'ransomware' } }],
        choices: [
          {
            id: 'rr-2a',
            label: 'Full network shutdown',
            description:
              'Shut down all network segments to prevent further spread. Maximum disruption but stops encryption immediately.',
            effects: [
              { command: 'show_message', params: { text: 'All network segments shutting down. Staff switching to paper workflows.' } },
            ],
          },
          {
            id: 'rr-2b',
            label: 'Activate downtime procedures',
            description:
              'Switch to paper-based workflows and bedside alternatives. Clinical operations continue at reduced capacity.',
            effects: [
              { command: 'show_message', params: { text: 'Downtime procedures activated. Bedside alternatives in use.' } },
            ],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'rr-3',
        order: 4,
        title: 'Mass Casualty Incoming',
        narrative:
          'EMS reports a multi-vehicle accident on the nearby highway. 5 patients incoming, 2 critical. Your hospital is the nearest Level 1 trauma center but systems are compromised. Diversion would add 20 minutes of transport time for critical patients.',
        trigger: { type: 'time', atMinutes: 180 },
        autoEffects: [
          { command: 'spawn_patients', params: { count: 3, severity: 'moderate' } },
          { command: 'spawn_patients', params: { count: 2, severity: 'severe' } },
        ],
        choices: [
          {
            id: 'rr-3a',
            label: 'Accept all patients',
            description:
              'Accept all incoming patients despite degraded systems. Staff will manage with downtime procedures.',
            effects: [],
          },
          {
            id: 'rr-3b',
            label: 'Divert moderate cases',
            description:
              'Accept only the 2 critical patients and divert the 3 moderate cases to other facilities.',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'rr-4',
        order: 5,
        title: 'Ransom Demand & Data Exfiltration',
        narrative:
          'The threat actor contacts hospital administration directly. They claim to have exfiltrated 2.3 TB of patient data including PHI, financial records, and employee SSNs. They threaten public release within 72 hours unless the $2.5M ransom is paid. FBI cyber division has been notified and advises against payment, but recovery from backups is estimated at 2–3 weeks.',
        trigger: { type: 'time', atMinutes: 300 },
        autoEffects: [],
        choices: [
          {
            id: 'rr-4a',
            label: 'Pay ransom and begin recovery',
            description:
              'Pay the ransom to obtain decryption keys and prevent data release. Faster recovery but funds criminal enterprise and no guarantee of compliance.',
            effects: [
              { command: 'show_message', params: { text: 'Ransom payment authorized. Negotiating with threat actor.' } },
            ],
            nextInjectId: null,
          },
          {
            id: 'rr-4b',
            label: 'Restore from backups',
            description:
              'Refuse payment and begin full restoration from backups. Slower but principled — prepare breach notification for affected patients.',
            effects: [
              { command: 'show_message', params: { text: 'Backup restoration initiated. Patient breach notification being prepared.' } },
            ],
            nextInjectId: null,
          },
        ],
        pauseOnTrigger: true,
      },
    ],
  },

  // ─── Exercise 2: Device Compromise Escalation (enhanced with branching) ──
  {
    id: 'device_compromise',
    name: 'Device Compromise Escalation',
    description:
      'A targeted attack on infusion pumps escalates across medical devices. Early manual switchover contains the blast radius — or the attacker pivots through the device VLAN.',
    initialSpeed: 10,
    injects: [
      {
        id: 'dc-1',
        order: 1,
        title: 'Pump Anomaly',
        narrative:
          'Biomedical engineering reports that ICU infusion pumps are showing unexpected rate changes. Telemetry data appears normal in the monitoring system but bedside nurses report discrepancies between displayed and actual flow rates.',
        trigger: { type: 'time', atMinutes: 20 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'pump_attack' } }],
        choices: [
          {
            id: 'dc-1a',
            label: 'Switch to manual mode',
            description:
              'Take all networked pumps offline and switch to manual infusion control. Immediate containment.',
            effects: [{ command: 'resolve_threat', params: { scenarioId: 'pump_attack' } }],
            nextInjectId: 'dc-1c',
          },
          {
            id: 'dc-1b',
            label: 'Continue monitoring',
            description:
              'Increase bedside checks while the security team investigates the network. Risk: attacker may pivot.',
            effects: [],
            nextInjectId: 'dc-2',
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'dc-1c',
        order: 2,
        title: 'Pumps Secured — Imaging Pivot',
        narrative:
          'Manual pump switchover succeeded. However, forensic analysis of the pump controller reveals the attacker used it as a staging point. Anomalous traffic is now detected targeting the CT scanner control interface. The attacker pivoted before you contained the pumps.',
        trigger: { type: 'time', atMinutes: 45 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'ct_compromise' } }],
        choices: [
          {
            id: 'dc-1c-a',
            label: 'Isolate imaging network',
            description:
              'Emergency segmentation of the imaging VLAN. CT scans unavailable until verified clean.',
            effects: [{ command: 'resolve_threat', params: { scenarioId: 'ct_compromise' } }],
            nextInjectId: null,
          },
          {
            id: 'dc-1c-b',
            label: 'Request vendor emergency patch',
            description:
              'Contact the CT vendor for an emergency firmware update. Keeps imaging online but depends on vendor response time.',
            effects: [
              { command: 'show_message', params: { text: 'Vendor contacted. Emergency patch ETA: 4 hours. CT remains online but monitored.' } },
            ],
            nextInjectId: null,
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'dc-2',
        order: 3,
        title: 'Lateral Movement Detected',
        narrative:
          'The attacker has moved from pump controllers to patient monitoring systems. Monitors in multiple units are showing frozen vital signs — replaying old data. The attack is spreading through the medical device VLAN. Your investigation window allowed the attacker to establish persistence.',
        trigger: { type: 'time', atMinutes: 60 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'lateral_movement' } }],
        choices: [
          {
            id: 'dc-2a',
            label: 'Emergency VLAN segmentation',
            description:
              'Segment the medical device VLAN to isolate compromised segments. Some devices may lose connectivity.',
            effects: [],
          },
          {
            id: 'dc-2b',
            label: 'Full device network shutdown',
            description:
              'Disconnect all medical devices from the network. Maximum disruption but guaranteed containment.',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'dc-3',
        order: 4,
        title: 'Monitoring Failure',
        narrative:
          'Patient monitoring across the hospital is now offline. Critical care nurses report having no remote visibility into patient vitals. Two ICU patients require continuous hemodynamic monitoring — manual checks every 5 minutes are the only option.',
        trigger: { type: 'time', atMinutes: 120 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'monitoring_down' } }],
        choices: [
          {
            id: 'dc-3a',
            label: 'Emergency staffing increase',
            description:
              'Call in additional nursing staff for 1:1 manual monitoring of critical patients.',
            effects: [],
            nextInjectId: null,
          },
          {
            id: 'dc-3b',
            label: 'Transfer critical patients',
            description:
              'Begin transferring the most critical patients to nearby hospitals with functioning monitoring.',
            effects: [],
            nextInjectId: null,
          },
        ],
        pauseOnTrigger: true,
      },
    ],
  },

  // ─── Exercise 3: Supply Chain Cascade (NEW) ──────────────────────────────
  {
    id: 'supply_chain_cascade',
    name: 'Supply Chain Cascade',
    description:
      'Based on Change Healthcare (2024) — a third-party vendor compromise cascades through lab and pharmacy systems. Tests downtime fallback procedures and vendor dependency management.',
    initialSpeed: 10,
    injects: [
      {
        id: 'sc-1',
        order: 1,
        title: 'Vendor System Failure',
        narrative:
          'Your third-party pharmacy benefit manager (PBM) reports a major system outage. E-prescribing, insurance verification, and formulary checks are all offline. The vendor states "an ongoing cybersecurity incident" with no ETA for restoration. This vendor processes 40% of US pharmacy claims — the outage is industry-wide.',
        trigger: { type: 'time', atMinutes: 15 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'segmentation_failure' } }],
        choices: [],
        pauseOnTrigger: true,
        nextInjectId: 'sc-2',
      },
      {
        id: 'sc-2',
        order: 2,
        title: 'Lab Systems Offline',
        narrative:
          'The lab information system (LIS) shares authentication infrastructure with the compromised vendor. Lab interfaces are now rejecting credentials and results cannot be transmitted electronically. Pending lab orders are stuck in queue. Point-of-care testing is available but has limited test menus and longer turnaround.',
        trigger: { type: 'time', atMinutes: 45 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'lab_ransomware' } }],
        choices: [
          {
            id: 'sc-2a',
            label: 'Activate point-of-care testing',
            description:
              'Switch to bedside POC analyzers for critical labs. Limited test menu but results in minutes. Resolve the lab system outage with manual workaround.',
            effects: [{ command: 'resolve_threat', params: { scenarioId: 'lab_ransomware' } }],
            nextInjectId: 'sc-2c',
          },
          {
            id: 'sc-2b',
            label: 'Wait for vendor to restore',
            description:
              'The vendor says restoration is "imminent." Hold off on workarounds to avoid dual-process confusion. Risk: vendor timeline is unreliable.',
            effects: [],
            nextInjectId: 'sc-3',
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'sc-2c',
        order: 3,
        title: 'Stabilized — Pharmacy Holding',
        narrative:
          'POC testing is active and handling critical labs effectively. Pharmacy is managing with manual insurance verification and paper prescriptions, though throughput is reduced by 60%. The situation is stable but fragile — staff fatigue will become a factor if this extends beyond 24 hours. Vendor now estimates 5–7 days for full restoration.',
        trigger: { type: 'time', atMinutes: 90 },
        autoEffects: [
          { command: 'show_message', params: { text: 'Situation stabilized with manual workarounds. Monitoring for further cascade effects.' } },
        ],
        choices: [],
        pauseOnTrigger: true,
        nextInjectId: null,
      },
      {
        id: 'sc-3',
        order: 4,
        title: 'Pharmacy Cascade',
        narrative:
          'The vendor outage has now fully cascaded into pharmacy operations. Automated dispensing cabinets cannot verify orders, and the formulary database is inaccessible. Manual dispensing is possible but requires pharmacist verification of every order — throughput drops to 25% of normal. Three new moderate-acuity patients have arrived.',
        trigger: { type: 'time', atMinutes: 120 },
        autoEffects: [
          { command: 'spawn_patients', params: { count: 3, severity: 'moderate' } },
        ],
        choices: [
          {
            id: 'sc-3a',
            label: 'Switch to manual dispensing',
            description:
              'Full manual pharmacy operations with paper verification. Slow but maintains medication safety.',
            effects: [
              { command: 'show_message', params: { text: 'Manual dispensing protocols activated. Pharmacist verification required for all orders.' } },
            ],
          },
          {
            id: 'sc-3b',
            label: 'Restrict to emergencies only',
            description:
              'Limit pharmacy to emergency and critical medications only. Non-urgent prescriptions deferred until systems restore.',
            effects: [
              { command: 'show_message', params: { text: 'Pharmacy restricted to emergency medications. Non-urgent prescriptions queued.' } },
            ],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'sc-4',
        order: 5,
        title: 'Data Breach Revelation',
        narrative:
          'The compromised vendor confirms that attackers exfiltrated claims data before deploying ransomware. Your hospital\'s patient records — names, SSNs, diagnoses, and insurance information for approximately 14,000 patients — were included in the breach. HHS and state attorney general notification requirements apply. Patients are calling the front desk asking about news reports of the breach.',
        trigger: { type: 'time', atMinutes: 240 },
        autoEffects: [],
        choices: [
          {
            id: 'sc-4a',
            label: 'Immediate patient notification',
            description:
              'Proactive notification to all affected patients within 24 hours. Builds trust but may overwhelm call center capacity.',
            effects: [
              { command: 'show_message', params: { text: 'Patient notification letters being prepared. Call center surge staffing activated.' } },
            ],
            nextInjectId: null,
          },
          {
            id: 'sc-4b',
            label: 'Await forensic scope confirmation',
            description:
              'Wait for complete forensic analysis to determine exact scope before notifying. More accurate but risks appearing slow to respond.',
            effects: [
              { command: 'show_message', params: { text: 'Forensic analysis contracted. Estimated 2 weeks for full scope determination.' } },
            ],
            nextInjectId: null,
          },
        ],
        pauseOnTrigger: true,
      },
    ],
  },

  // ─── Exercise 4: Simultaneous Crisis (NEW) ──────────────────────────────
  {
    id: 'simultaneous_crisis',
    name: 'Simultaneous Crisis',
    description:
      'Based on Dameff/Tully high-fidelity simulation — a mass casualty event hits during an active cyber incident. Forces split attention between clinical surge and cyber response.',
    initialSpeed: 10,
    injects: [
      {
        id: 'cr-1',
        order: 1,
        title: 'Cyber + MCI Simultaneous',
        narrative:
          'Two crises hit simultaneously. The SOC reports suspicious VPN activity matching a known threat actor\'s TTPs — a breach is underway. At the same moment, EMS dispatches report a multi-vehicle accident on the interstate: 5 patients incoming, 2 with life-threatening injuries. Your incident command structure was designed for one crisis at a time.',
        trigger: { type: 'time', atMinutes: 10 },
        autoEffects: [
          { command: 'trigger_threat', params: { scenarioId: 'vpn_breach' } },
          { command: 'spawn_patients', params: { count: 2, severity: 'severe' } },
          { command: 'spawn_patients', params: { count: 3, severity: 'moderate' } },
        ],
        choices: [
          {
            id: 'cr-1a',
            label: 'Prioritize clinical response',
            description:
              'All hands on the MCI. Cyber team logs the alert but active response is deferred until patients are stabilized. Risk: attacker has an open window.',
            effects: [],
            nextInjectId: 'cr-2a',
          },
          {
            id: 'cr-1b',
            label: 'Split team response',
            description:
              'Activate dual incident command — clinical team handles MCI while IT/security handles cyber. Divides resources but addresses both threats.',
            effects: [],
            nextInjectId: 'cr-2b',
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'cr-2a',
        order: 2,
        title: 'Ransomware Escalation',
        narrative:
          'While the clinical team stabilized trauma patients, the attacker escalated from VPN breach to full ransomware deployment. Encryption is spreading through clinical systems. The EHR is intermittent. Lab and radiology results are no longer transmitting. You now face ransomware AND an active MCI with patients still being treated.',
        trigger: { type: 'time', atMinutes: 60 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'ransomware' } }],
        choices: [
          {
            id: 'cr-2a-a',
            label: 'Emergency shutdown now',
            description:
              'Shut down all systems to stop encryption. Clinical staff switch to full paper/manual workflows mid-surge.',
            effects: [
              { command: 'show_message', params: { text: 'Network shutdown initiated. All clinical workflows switching to paper.' } },
            ],
            nextInjectId: 'cr-3',
          },
          {
            id: 'cr-2a-b',
            label: 'Continue clinical, contain later',
            description:
              'Keep systems running as long as possible to support active patient care. Accept more encryption damage.',
            effects: [
              { command: 'show_message', params: { text: 'Systems remain online. Encryption spreading but clinical access maintained for now.' } },
            ],
            nextInjectId: 'cr-3',
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'cr-2b',
        order: 3,
        title: 'Dual Response Success',
        narrative:
          'The split team approach is working. The cyber team isolated the VPN breach before lateral movement could occur — the threat actor\'s access has been revoked. Meanwhile, the clinical team has stabilized all five trauma patients. However, the parallel response has exhausted your reserves.',
        trigger: { type: 'time', atMinutes: 60 },
        autoEffects: [{ command: 'resolve_threat', params: { scenarioId: 'vpn_breach' } }],
        choices: [],
        pauseOnTrigger: true,
      },
      {
        id: 'cr-3',
        order: 4,
        title: 'Blood Bank System Offline',
        narrative:
          'The blood bank crossmatch system has gone offline — whether from the ransomware (Path A) or from the aggressive network segmentation during containment (Path B). Two trauma patients require blood products. Type-and-screen results are unavailable electronically. Emergency release of O-negative is possible but depletes a limited supply.',
        trigger: { type: 'time', atMinutes: 120 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'lab_ransomware' } }],
        choices: [
          {
            id: 'cr-3a',
            label: 'Emergency release O-negative',
            description:
              'Release uncrossmatched O-negative blood immediately. Fast but depletes universal donor supply — blood bank has 6 units remaining.',
            effects: [
              { command: 'show_message', params: { text: 'O-negative blood released. Remaining supply: 6 units.' } },
            ],
          },
          {
            id: 'cr-3b',
            label: 'Manual crossmatch',
            description:
              'Perform manual tube crossmatch in the blood bank. Takes 30 minutes but preserves O-negative supply and provides type-specific blood.',
            effects: [
              { command: 'show_message', params: { text: 'Manual crossmatch initiated. ETA: 30 minutes for first unit.' } },
            ],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'cr-4',
        order: 5,
        title: 'Extended Recovery Under Load',
        narrative:
          'Four hours in. Systems are partially restored but the backlog is growing. Two more moderate-acuity patients have arrived via EMS (unrelated to the original MCI). Staff are fatigued from manual workflows. The medical staff committee is asking when normal operations will resume. Neighboring hospitals report they are also near capacity.',
        trigger: { type: 'time', atMinutes: 240 },
        autoEffects: [{ command: 'spawn_patients', params: { count: 2, severity: 'moderate' } }],
        choices: [
          {
            id: 'cr-4a',
            label: 'Resume normal operations cautiously',
            description:
              'Begin transitioning back to electronic workflows for stable systems. Maintain paper backup for any system not yet verified.',
            effects: [
              { command: 'show_message', params: { text: 'Phased return to electronic workflows initiated.' } },
            ],
            nextInjectId: null,
          },
          {
            id: 'cr-4b',
            label: 'Maintain diversion until fully restored',
            description:
              'Keep ED on diversion and continue manual workflows until all systems are verified clean and fully operational.',
            effects: [
              { command: 'show_message', params: { text: 'Diversion maintained. Full system verification in progress.' } },
            ],
            nextInjectId: null,
          },
        ],
        pauseOnTrigger: true,
      },
    ],
  },

  // ─── Exercise 5: Insider Device Tampering (NEW) ──────────────────────────
  {
    id: 'insider_device_tampering',
    name: 'Insider Device Tampering',
    description:
      'Based on Dameff/Tully CyberMed simulations and CISA insider threat guidance. Subtle device compromise with no network signature — tests clinical detection vs. IT detection approaches.',
    initialSpeed: 10,
    injects: [
      {
        id: 'id-1',
        order: 1,
        title: 'Subtle Pump Anomalies',
        narrative:
          'Biomedical engineering receives a report from an ICU nurse: two infusion pumps are delivering medications at rates that don\'t match the programmed values. The discrepancy is small — about 8% above ordered rate — but consistent across both devices. Network monitoring shows no anomalies. No alerts have fired. The pumps passed their last scheduled maintenance check.',
        trigger: { type: 'time', atMinutes: 20 },
        autoEffects: [
          { command: 'compromise_device', params: { deviceId: 'pump-1' } },
          { command: 'compromise_device', params: { deviceId: 'pump-2' } },
        ],
        choices: [
          {
            id: 'id-1a',
            label: 'Check device audit logs',
            description:
              'Pull the internal audit logs from both pumps and review access/configuration history. IT-focused detection approach.',
            effects: [],
            nextInjectId: 'id-2a',
          },
          {
            id: 'id-1b',
            label: 'Increase bedside monitoring',
            description:
              'Post additional nursing checks on all pump patients. Clinical detection approach — watch for patient impact.',
            effects: [],
            nextInjectId: 'id-2b',
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'id-2a',
        order: 2,
        title: 'Audit Logs Reveal Insider Pattern',
        narrative:
          'The pump audit logs reveal configuration changes made from an authorized biomedical engineering account — but at 3:47 AM, outside any scheduled maintenance window. The same credential was used to access both pumps within a 4-minute window. Badge access records show the credential holder was not in the building at that time. Someone has compromised or shared these credentials.',
        trigger: { type: 'time', atMinutes: 60 },
        autoEffects: [{ command: 'trigger_threat', params: { scenarioId: 'pump_attack' } }],
        choices: [
          {
            id: 'id-2a-a',
            label: 'Revoke account and isolate devices',
            description:
              'Immediately disable the compromised credential and isolate both pumps. Alerts the insider but stops further access.',
            effects: [],
            nextInjectId: 'id-3',
          },
          {
            id: 'id-2a-b',
            label: 'Monitor account to identify scope',
            description:
              'Keep the account active but under surveillance to identify all devices the insider may have accessed. Risk: more devices may be tampered.',
            effects: [],
            nextInjectId: 'id-3',
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'id-2b',
        order: 3,
        title: 'Patient Event — Suppressed Alarms',
        narrative:
          'A nurse on rounds discovers a patient with oxygen saturation of 84% — but the bedside monitor shows 97% and no alarm is sounding. The alarm thresholds have been silently raised to non-clinical values. This is not a malfunction — someone deliberately changed alarm parameters. A second monitor on the unit shows the same tampering. This is now a patient safety emergency.',
        trigger: { type: 'time', atMinutes: 60 },
        autoEffects: [
          { command: 'trigger_threat', params: { scenarioId: 'pump_attack' } },
          { command: 'trigger_threat', params: { scenarioId: 'monitoring_down' } },
        ],
        choices: [
          {
            id: 'id-2b-a',
            label: 'All devices to manual',
            description:
              'Emergency order: disconnect all networked medical devices from the network. Full manual monitoring and infusion control hospital-wide.',
            effects: [],
          },
          {
            id: 'id-2b-b',
            label: 'Isolate affected room only',
            description:
              'Contain to the affected unit — replace devices in that room and investigate before escalating hospital-wide.',
            effects: [],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'id-3',
        order: 4,
        title: 'Scope Assessment',
        narrative:
          'Both investigation paths converge on the same question: how many devices did the insider access? Preliminary review suggests the compromised credential had access to all medical devices on the biomed VLAN — pumps, monitors, and ventilators across 4 units. The full audit will take hours. Patient care decisions can\'t wait that long.',
        trigger: { type: 'time', atMinutes: 120 },
        autoEffects: [],
        choices: [
          {
            id: 'id-3a',
            label: 'Hospital-wide device audit',
            description:
              'Pull audit logs from every networked medical device. Comprehensive but takes 6+ hours and requires biomed staff on every unit.',
            effects: [
              { command: 'show_message', params: { text: 'Hospital-wide device audit initiated. Biomed teams dispatched to all units.' } },
            ],
          },
          {
            id: 'id-3b',
            label: 'Targeted audit of affected units',
            description:
              'Focus the audit on the 4 units where the compromised credential had confirmed access. Faster but may miss devices accessed through other means.',
            effects: [
              { command: 'show_message', params: { text: 'Targeted audit of 4 affected units underway. Other units on heightened monitoring.' } },
            ],
          },
        ],
        pauseOnTrigger: true,
      },
      {
        id: 'id-4',
        order: 5,
        title: 'Containment & Legal Decision',
        narrative:
          'The investigation has identified the insider: a recently terminated contractor whose remote access credentials were not properly revoked. The contractor had expressed grievances about unpaid invoices. Hospital counsel and HR are asking for direction. The FBI offers to investigate, but that means the incident becomes public record. Internal investigation is quieter but may not meet regulatory reporting requirements.',
        trigger: { type: 'time', atMinutes: 180 },
        autoEffects: [],
        choices: [
          {
            id: 'id-4a',
            label: 'Involve law enforcement',
            description:
              'Report to FBI and local law enforcement. Ensures proper investigation and regulatory compliance but incident becomes public.',
            effects: [
              { command: 'show_message', params: { text: 'FBI Cyber Division contacted. Criminal investigation initiated.' } },
            ],
            nextInjectId: null,
          },
          {
            id: 'id-4b',
            label: 'Internal investigation first',
            description:
              'Complete internal forensics before deciding on law enforcement referral. Maintains control of narrative but risks regulatory scrutiny if reporting is delayed.',
            effects: [
              { command: 'show_message', params: { text: 'Internal investigation team assembled. Legal reviewing reporting obligations.' } },
            ],
            nextInjectId: null,
          },
        ],
        pauseOnTrigger: true,
      },
    ],
  },
];
