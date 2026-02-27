import { describe, it, expect } from 'vitest';
import { CommandRegistry, createValidationRegistry } from '../../src/simulation/exercise/CommandRegistry';

describe('CommandRegistry', () => {
  describe('basic operations', () => {
    it('register and has', () => {
      const registry = new CommandRegistry();
      expect(registry.has('test')).toBe(false);

      registry.register('test', {
        description: 'A test command',
        validateParams: () => null,
        execute: () => {},
      });

      expect(registry.has('test')).toBe(true);
    });

    it('getRegisteredNames returns all registered commands', () => {
      const registry = new CommandRegistry();
      registry.register('alpha', { description: '', validateParams: () => null, execute: () => {} });
      registry.register('beta', { description: '', validateParams: () => null, execute: () => {} });

      const names = registry.getRegisteredNames();
      expect(names).toContain('alpha');
      expect(names).toContain('beta');
      expect(names).toHaveLength(2);
    });

    it('getDefinition returns the definition', () => {
      const registry = new CommandRegistry();
      const def = { description: 'Test', validateParams: () => null, execute: () => {} };
      registry.register('test', def);

      expect(registry.getDefinition('test')).toBe(def);
      expect(registry.getDefinition('nonexistent')).toBeUndefined();
    });
  });

  describe('validate', () => {
    it('returns null for valid command', () => {
      const registry = new CommandRegistry();
      registry.register('test', {
        description: '',
        validateParams: () => null,
        execute: () => {},
      });

      expect(registry.validate('test')).toBeNull();
    });

    it('returns error for unknown command', () => {
      const registry = new CommandRegistry();
      const err = registry.validate('nonexistent');
      expect(err).toContain('Unknown command');
    });

    it('returns error from param validation', () => {
      const registry = new CommandRegistry();
      registry.register('test', {
        description: '',
        validateParams: (params) => params?.required ? null : 'required: missing',
        execute: () => {},
      });

      expect(registry.validate('test', {})).toBe('required: missing');
      expect(registry.validate('test', { required: true })).toBeNull();
    });
  });

  describe('execute', () => {
    it('calls handler with params', () => {
      const registry = new CommandRegistry();
      let received: Record<string, unknown> | undefined;

      registry.register('test', {
        description: '',
        validateParams: () => null,
        execute: (params) => { received = params; },
      });

      registry.execute('test', { foo: 'bar' });
      expect(received).toEqual({ foo: 'bar' });
    });

    it('throws on unknown command', () => {
      const registry = new CommandRegistry();
      expect(() => registry.execute('nonexistent')).toThrow('Unknown command');
    });

    it('throws on invalid params', () => {
      const registry = new CommandRegistry();
      registry.register('test', {
        description: '',
        validateParams: () => 'bad params',
        execute: () => {},
      });

      expect(() => registry.execute('test')).toThrow('Invalid params');
    });
  });
});

describe('createValidationRegistry', () => {
  const registry = createValidationRegistry();

  it('has all 10 commands', () => {
    const names = registry.getRegisteredNames();
    expect(names).toHaveLength(10);
    expect(names).toContain('trigger_threat');
    expect(names).toContain('resolve_threat');
    expect(names).toContain('spawn_patients');
    expect(names).toContain('disable_device');
    expect(names).toContain('repair_device');
    expect(names).toContain('compromise_device');
    expect(names).toContain('set_staff_state');
    expect(names).toContain('set_patient_state');
    expect(names).toContain('set_speed');
    expect(names).toContain('show_message');
  });

  describe('trigger_threat validation', () => {
    it('accepts valid scenarioId', () => {
      expect(registry.validate('trigger_threat', { scenarioId: 'ransomware' })).toBeNull();
    });

    it('rejects missing scenarioId', () => {
      expect(registry.validate('trigger_threat', {})).toContain('scenarioId');
    });

    it('rejects unknown scenarioId', () => {
      expect(registry.validate('trigger_threat', { scenarioId: 'nonexistent' })).toContain('unknown scenario');
    });
  });

  describe('resolve_threat validation', () => {
    it('accepts valid scenarioId', () => {
      expect(registry.validate('resolve_threat', { scenarioId: 'pump_attack' })).toBeNull();
    });

    it('rejects missing scenarioId', () => {
      expect(registry.validate('resolve_threat')).toContain('scenarioId');
    });
  });

  describe('spawn_patients validation', () => {
    it('accepts no params (defaults)', () => {
      expect(registry.validate('spawn_patients')).toBeNull();
    });

    it('accepts valid count and severity', () => {
      expect(registry.validate('spawn_patients', { count: 3, severity: 'severe' })).toBeNull();
    });

    it('rejects invalid count', () => {
      expect(registry.validate('spawn_patients', { count: -1 })).toContain('count');
    });

    it('rejects invalid severity', () => {
      expect(registry.validate('spawn_patients', { severity: 'extreme' })).toContain('severity');
    });
  });

  describe('device commands validation', () => {
    it('disable_device accepts deviceId', () => {
      expect(registry.validate('disable_device', { deviceId: 'ct-1' })).toBeNull();
    });

    it('repair_device accepts deviceId', () => {
      expect(registry.validate('repair_device', { deviceId: 'pump-1' })).toBeNull();
    });

    it('compromise_device accepts deviceId', () => {
      expect(registry.validate('compromise_device', { deviceId: 'monitor-1' })).toBeNull();
    });

    it('device commands reject missing deviceId', () => {
      expect(registry.validate('disable_device', {})).toContain('deviceId');
      expect(registry.validate('repair_device')).toContain('deviceId');
      expect(registry.validate('compromise_device', {})).toContain('deviceId');
    });
  });

  describe('set_staff_state validation', () => {
    it('accepts staffId and state', () => {
      expect(registry.validate('set_staff_state', { staffId: 'doctor-1', state: 'OffShift' })).toBeNull();
    });

    it('rejects missing staffId', () => {
      expect(registry.validate('set_staff_state', { state: 'Idle' })).toContain('staffId');
    });

    it('rejects missing state', () => {
      expect(registry.validate('set_staff_state', { staffId: 'doctor-1' })).toContain('state');
    });
  });

  describe('set_patient_state validation', () => {
    it('accepts patientId and state', () => {
      expect(registry.validate('set_patient_state', { patientId: 'patient-1', state: 'InTriage' })).toBeNull();
    });

    it('rejects missing patientId', () => {
      expect(registry.validate('set_patient_state', { state: 'InTriage' })).toContain('patientId');
    });

    it('rejects missing state', () => {
      expect(registry.validate('set_patient_state', { patientId: 'patient-1' })).toContain('state');
    });
  });

  describe('set_speed validation', () => {
    it('accepts valid speeds', () => {
      for (const speed of [0, 1, 10, 60]) {
        expect(registry.validate('set_speed', { speed })).toBeNull();
      }
    });

    it('rejects invalid speed', () => {
      expect(registry.validate('set_speed', { speed: 5 })).toContain('speed');
    });

    it('rejects missing speed', () => {
      expect(registry.validate('set_speed', {})).toContain('speed');
    });
  });

  describe('show_message validation', () => {
    it('accepts text', () => {
      expect(registry.validate('show_message', { text: 'Hello' })).toBeNull();
    });

    it('rejects missing text', () => {
      expect(registry.validate('show_message', {})).toContain('text');
    });
  });
});
