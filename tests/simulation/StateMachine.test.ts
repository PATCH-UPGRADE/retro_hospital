import { describe, it, expect, vi } from 'vitest';
import { StateMachine } from '../../src/simulation/state/StateMachine';

type TestState = 'idle' | 'walking' | 'running';

describe('StateMachine', () => {
  it('starts in the initial state', () => {
    const sm = new StateMachine<TestState, {}>('idle', {});
    expect(sm.currentState).toBe('idle');
  });

  it('calls onEnter when started', () => {
    const onEnter = vi.fn();
    const sm = new StateMachine<TestState, {}>('idle', {});
    sm.addState('idle', { onEnter });
    sm.start();
    expect(onEnter).toHaveBeenCalledOnce();
  });

  it('transitions between states calling exit and enter', () => {
    const exitIdle = vi.fn();
    const enterWalking = vi.fn();

    const sm = new StateMachine<TestState, {}>('idle', {});
    sm.addState('idle', { onExit: exitIdle });
    sm.addState('walking', { onEnter: enterWalking });
    sm.start();

    sm.transition('walking');
    expect(exitIdle).toHaveBeenCalledOnce();
    expect(enterWalking).toHaveBeenCalledOnce();
    expect(sm.currentState).toBe('walking');
  });

  it('does not transition to the same state', () => {
    const onExit = vi.fn();
    const sm = new StateMachine<TestState, {}>('idle', {});
    sm.addState('idle', { onExit });

    sm.transition('idle');
    expect(onExit).not.toHaveBeenCalled();
  });

  it('calls onUpdate with delta time', () => {
    const onUpdate = vi.fn();
    const sm = new StateMachine<TestState, {}>('idle', {});
    sm.addState('idle', { onUpdate });
    sm.start();

    sm.update(16);
    expect(onUpdate).toHaveBeenCalledWith({}, 16);
  });

  it('passes context to state callbacks', () => {
    const ctx = { count: 0 };
    const sm = new StateMachine<TestState, typeof ctx>('idle', ctx);
    sm.addState('idle', {
      onEnter: (c) => { c.count += 1; },
      onUpdate: (c) => { c.count += 10; },
      onExit: (c) => { c.count += 100; },
    });
    sm.start();
    expect(ctx.count).toBe(1);
    sm.update(0);
    expect(ctx.count).toBe(11);
    sm.transition('walking');
    expect(ctx.count).toBe(111);
  });
});
