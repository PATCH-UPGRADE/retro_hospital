// Task registry for the gameplay coder+tester+critic loop. Each task gets its
// own iterate-to-convergence loop, its own git commit on success, and its own
// entry in the run log for later review.
export const TASKS = [
  {
    id: 'broker-threat-bridge',
    title: 'Bridge broker device compromise into CyberThreatManager',
    contextFiles: [
      'src/simulation/devices/DeviceBrokerClient.ts',
      'src/simulation/devices/WebSocketDeviceAdapter.ts',
      'src/simulation/devices/DeviceAdapter.ts',
      'src/simulation/devices/MedicalDevice.ts',
      'src/simulation/cyber/CyberThreatManager.ts',
      'src/simulation/cyber/CyberThreatScenario.ts',
      'src/simulation/SimulationEngine.ts',
    ],
    brief: `Today, when a broker-connected device (e.g. tools/device-panel.html, or any
real client speaking the broker protocol) sends a snapshot with isCompromised: true,
MedicalDevice.applySnapshot() flips that device's own compromised flag directly - but
this completely bypasses CyberThreatManager. No room fire overlay, no full-screen
cyber-wipe effect, no after-action tracking, no network/EHR cascading. For our CTF
use case (capturing a "flag" on a real/simulated device at a security conference
demo), this means the compromise is currently invisible to a watching crowd.

Goal: wire broker-reported device compromise into CyberThreatManager so it produces
the real, full spectacle pipeline.

Concretely:
- SimulationEngine already owns both this.deviceManager, this.cyberThreatManager, and
  creates this.brokerClient in connectBroker() (around line 518-522). This is the
  natural place to bridge them - you may need a hook into DeviceBrokerClient/
  WebSocketDeviceAdapter's onUpdate/snapshot flow (adapters are per-device; each
  WebSocketDeviceAdapter has an onUpdate(cb) method that fires on every snapshot).
- When a snapshot for a device that is NOT already the target of an active threat
  reports isCompromised: true (or transitions from false -> true), call
  this.cyberThreatManager.activate(scenario, this.clock.elapsed) with a scenario
  whose targets is [{ mode: 'deviceId', deviceId: <simId> }] - see CyberTarget in
  CyberThreatScenario.ts for the shape. Look at how triggerCyberThreat() (around
  line 539) already looks up a scenario and calls activate() for the pattern to
  follow, and how SOFT_COMPROMISE_SCENARIOS / ALARM_SUPPRESSION_SCENARIOS work in
  CyberThreatManager.ts if relevant.
- When the device's snapshot reports isCompromised: false again (recovered), resolve
  the corresponding threat via cyberThreatManager.resolve(scenarioId) - don't leave
  it active forever.
- Do not double-activate: if a threat for that device/scenario is already active
  (check cyberThreatManager.isActive(...) or getActiveThreats()), do nothing.
- This must not change behavior for devices with no broker adapter (pure-simulation
  devices) at all - only broker-sourced compromise should feed this bridge.

Write a NEW Vitest test file (tests/simulation/BrokerThreatBridge.test.ts) that:
  1. Constructs a SimulationEngine (or the minimal set of collaborators needed -
     look at existing tests like tests/simulation/RoomManager.test.ts or similar for
     how the test suite typically constructs engine/device-manager instances).
  2. Registers a fake DeviceAdapter (implementing the DeviceAdapter interface) for
     a known device, and drives it through onUpdate/registerAdapter the same way
     DeviceBrokerClient does.
  3. Emits a snapshot with isCompromised: true for that device.
  4. Asserts cyberThreatManager now has an active threat targeting that device
     (via getActiveThreats() or isActive()) - i.e. asserts the BRIDGE fired, not
     just that the device's own flag changed.
  5. Emits a follow-up snapshot with isCompromised: false and asserts the threat
     resolves.
This test is the acceptance criterion - a passing existing test suite alone does
NOT prove this task is done, since no existing test currently exercises this path.`,
  },
  {
    id: 'facilitator-live-controls',
    title: 'Live facilitator controls for ExerciseRunner (pause/resume/skip/manual trigger)',
    contextFiles: [
      'src/simulation/exercise/ExerciseRunner.ts',
      'src/simulation/exercise/ExerciseScenarios.ts',
      'src/rendering/ui/ExerciseOverlay.ts',
      'src/rendering/ui/ExerciseStartPanel.ts',
    ],
    brief: `The exercise system only supports scripted, time-triggered injects (trigger.type
=== 'time') that auto-pause the clock and present choices. There is no way for a
human facilitator running a LIVE tabletop with real hospital/MDM security
professionals to: pause/resume the exercise on demand independent of scripted
injects, manually skip ahead to a later inject if the room is short on time, or
manually fire an inject early/out of order to react to how the room is engaging.
This makes the system solo-play-shaped rather than facilitator-shaped - a real gap
for the live-tabletop use case.

Goal: add a facilitator control surface to ExerciseRunner (the engine-level API) and
expose it through ExerciseOverlay (the UI) as a small always-visible control strip
during an active exercise:
  - Pause/resume the exercise clock at will, independent of scripted pauseOnTrigger
    behavior (must not conflict with or break existing auto-pause-on-inject).
  - Skip directly to a specific inject by id (jumping the scripted flow forward),
    firing that inject's autoEffects immediately as if time had reached it.
  - Manually fire a currently-pending time-triggered inject early, before its
    scheduled elapsed-time trigger, without needing to wait.
Add public methods to ExerciseRunner for these three operations (name them sensibly
given the existing API shape - look at whatever public methods already exist for
starting/advancing the exercise). Then wire a minimal facilitator control strip into
ExerciseOverlay: a pause/resume button, and some way to pick + jump to another
inject (a simple list/dropdown is fine, this doesn't need to be polished - focus on
the ExerciseRunner API being correct and tested; the UI wiring can be minimal).

Write a NEW Vitest test file (tests/simulation/ExerciseFacilitatorControls.test.ts)
that constructs an ExerciseRunner with one of the existing EXERCISES scenarios and:
  1. Asserts pause() stops injects from firing even once their trigger.time has
     elapsed (advance the runner's clock/update past the trigger time and assert
     nothing fired), and resume() lets it proceed.
  2. Asserts skipToInject(someLaterInjectId) actually applies that inject's
     autoEffects and updates history/current state, without requiring elapsed time
     to reach it first.
  3. Asserts firing a pending inject manually produces the same history/state
     change firing it via elapsed time would have.
Look at how existing exercise tests (if any exist under tests/simulation/) drive
the runner's update loop, to match the existing test style.`,
  },
  {
    id: 'decision-history-in-report',
    title: 'Surface exercise decision history in the after-action report',
    contextFiles: [
      'src/simulation/exercise/ExerciseRunner.ts',
      'src/simulation/cyber/AfterActionCollector.ts',
      'src/rendering/ui/ReportOverlay.ts',
    ],
    brief: `ExerciseRunner already tracks every inject that fired and which choice was made
via its injectHistory getter (returns InjectHistoryEntry[]), but this is never
surfaced anywhere in the after-action report UI (ReportOverlay.ts) or the collector
(AfterActionCollector.ts). For the live-tabletop use case, a facilitator needs to be
able to debrief a room with "at minute 12 you chose X, here's what that caused" -
right now the report is just a static end-of-run score with no decision trail.

Goal: thread injectHistory through into the exercise summary report so ReportOverlay
can render a decision timeline: for each history entry, show which inject fired,
what choice (if any) was selected, and at what elapsed time. Look at how
AfterActionCollector currently produces its report data structure and how
ReportOverlay.showExerciseSummary (or equivalent) currently renders it, then extend
both the data shape and the render call to include the decision list. This should
be a straightforward plumbing task - the data already exists in
ExerciseRunner.injectHistory, it just needs to flow into whatever object
ReportOverlay consumes and get rendered as a simple list (inject label, choice
label, elapsed-time label) below the existing score/stats content.

Write a NEW Vitest test file (tests/simulation/AfterActionDecisionHistory.test.ts)
(or extend an existing AfterActionCollector test file if one exists under
tests/simulation/ - check first) that runs an exercise scenario through a couple of
choices and asserts the collector's/report's output object actually contains an
entry per choice made, with the correct inject id and choice id/label - not just
that the report object has more fields, but that the CONTENT matches what was
actually chosen during the run.`,
  },
];
