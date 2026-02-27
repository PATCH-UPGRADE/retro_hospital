/**
 * Command registry for exercise effects.
 *
 * All exercise effects are named commands with typed params.
 * This replaces the old InjectEffect union type and switch-based dispatch.
 */

import { CYBER_SCENARIOS } from '../cyber/CyberThreatScenario';

export interface CommandDefinition {
  description: string;
  validateParams: (params: Record<string, unknown> | undefined) => string | null;
  execute: (params: Record<string, unknown> | undefined) => void;
}

export class CommandRegistry {
  private commands = new Map<string, CommandDefinition>();

  register(name: string, definition: CommandDefinition): void {
    this.commands.set(name, definition);
  }

  has(name: string): boolean {
    return this.commands.has(name);
  }

  getRegisteredNames(): string[] {
    return Array.from(this.commands.keys());
  }

  getDefinition(name: string): CommandDefinition | undefined {
    return this.commands.get(name);
  }

  /** Validate a command + params. Returns null if valid, error string if not. */
  validate(command: string, params?: Record<string, unknown>): string | null {
    const def = this.commands.get(command);
    if (!def) return `Unknown command: '${command}'`;
    return def.validateParams(params);
  }

  /** Execute a command. Throws if command is unknown or params are invalid. */
  execute(command: string, params?: Record<string, unknown>): void {
    const def = this.commands.get(command);
    if (!def) throw new Error(`Unknown command: '${command}'`);
    const err = def.validateParams(params);
    if (err) throw new Error(`Invalid params for '${command}': ${err}`);
    def.execute(params);
  }
}

const VALID_SEVERITIES = ['minor', 'moderate', 'severe'] as const;
const VALID_SPEEDS = [0, 1, 10, 60] as const;

function requireString(params: Record<string, unknown> | undefined, key: string): string | null {
  if (!params || typeof params[key] !== 'string' || !params[key]) {
    return `${key}: required string`;
  }
  return null;
}

/**
 * Create a registry with all 10 commands registered for **validation only** (no-op execute).
 * Used by ExerciseSchema so it doesn't need a full SimulationEngine.
 */
export function createValidationRegistry(): CommandRegistry {
  const registry = new CommandRegistry();
  const knownScenarioIds = CYBER_SCENARIOS.map((s) => s.id);
  const noop = () => {};

  registry.register('trigger_threat', {
    description: 'Activate a cyber threat scenario',
    validateParams: (params) => {
      const err = requireString(params, 'scenarioId');
      if (err) return err;
      if (!knownScenarioIds.includes(params!.scenarioId as string)) {
        return `scenarioId: unknown scenario '${params!.scenarioId}' (valid: ${knownScenarioIds.join(', ')})`;
      }
      return null;
    },
    execute: noop,
  });

  registry.register('resolve_threat', {
    description: 'Resolve an active cyber threat scenario',
    validateParams: (params) => {
      const err = requireString(params, 'scenarioId');
      if (err) return err;
      if (!knownScenarioIds.includes(params!.scenarioId as string)) {
        return `scenarioId: unknown scenario '${params!.scenarioId}' (valid: ${knownScenarioIds.join(', ')})`;
      }
      return null;
    },
    execute: noop,
  });

  registry.register('spawn_patients', {
    description: 'Spawn patients into the simulation',
    validateParams: (params) => {
      if (params?.count !== undefined && (typeof params.count !== 'number' || params.count < 1)) {
        return 'count: must be a positive number';
      }
      if (params?.severity !== undefined && !(VALID_SEVERITIES as readonly string[]).includes(params.severity as string)) {
        return `severity: must be one of ${VALID_SEVERITIES.join(', ')}`;
      }
      return null;
    },
    execute: noop,
  });

  registry.register('disable_device', {
    description: 'Transition a device to Broken state',
    validateParams: (params) => requireString(params, 'deviceId'),
    execute: noop,
  });

  registry.register('repair_device', {
    description: 'Transition a device to Idle state',
    validateParams: (params) => requireString(params, 'deviceId'),
    execute: noop,
  });

  registry.register('compromise_device', {
    description: 'Soft-compromise a device (isCompromised + alarmsSupressed)',
    validateParams: (params) => requireString(params, 'deviceId'),
    execute: noop,
  });

  registry.register('set_staff_state', {
    description: 'Transition a staff member to a given state',
    validateParams: (params) => {
      const idErr = requireString(params, 'staffId');
      if (idErr) return idErr;
      return requireString(params, 'state');
    },
    execute: noop,
  });

  registry.register('set_patient_state', {
    description: 'Transition a patient to a given workflow state',
    validateParams: (params) => {
      const idErr = requireString(params, 'patientId');
      if (idErr) return idErr;
      return requireString(params, 'state');
    },
    execute: noop,
  });

  registry.register('set_speed', {
    description: 'Change simulation speed',
    validateParams: (params) => {
      if (!params || typeof params.speed !== 'number') return 'speed: required number';
      if (!(VALID_SPEEDS as readonly number[]).includes(params.speed)) {
        return `speed: must be one of ${VALID_SPEEDS.join(', ')}`;
      }
      return null;
    },
    execute: noop,
  });

  registry.register('show_message', {
    description: 'Display a message in the exercise overlay',
    validateParams: (params) => requireString(params, 'text'),
    execute: noop,
  });

  return registry;
}
