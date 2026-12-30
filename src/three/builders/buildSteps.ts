import type * as THREE from 'three';

export type GroupSteps = Generator<void, THREE.Group>;
export type GroupBuilder = (() => THREE.Group) & { steps?: () => GroupSteps };

// One definition serves synchronous first mounts and time-sliced prewarms.
export function drainSteps<T>(steps: Generator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

export function stagedBuilder(steps: () => GroupSteps): GroupBuilder {
  return Object.assign(() => drainSteps(steps()), { steps });
}
