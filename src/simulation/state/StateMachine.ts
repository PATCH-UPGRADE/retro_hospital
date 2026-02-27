export interface StateConfig<S extends string, C> {
  onEnter?: (context: C) => void;
  onUpdate?: (context: C, dt: number) => void;
  onExit?: (context: C) => void;
}

export class StateMachine<S extends string, C> {
  private current: S;
  private states: Map<S, StateConfig<S, C>> = new Map();
  private context: C;

  constructor(initialState: S, context: C) {
    this.current = initialState;
    this.context = context;
  }

  addState(name: S, config: StateConfig<S, C>): this {
    this.states.set(name, config);
    return this;
  }

  start(): void {
    const state = this.states.get(this.current);
    state?.onEnter?.(this.context);
  }

  get currentState(): S {
    return this.current;
  }

  transition(to: S): void {
    if (to === this.current) return;
    const oldState = this.states.get(this.current);
    oldState?.onExit?.(this.context);
    this.current = to;
    const newState = this.states.get(this.current);
    newState?.onEnter?.(this.context);
  }

  update(dt: number): void {
    const state = this.states.get(this.current);
    state?.onUpdate?.(this.context, dt);
  }

  /** Set current state directly without triggering callbacks (for save/load). */
  forceState(to: S): void {
    this.current = to;
  }
}
