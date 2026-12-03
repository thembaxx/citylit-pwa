import { domMax } from 'motion/react';

// Animation features are fetched after first paint: LazyMotion starts lean and
// upgrades once this module lands, keeping Motion's feature bundle out of the
// critical path while preserving layout and drag animations.
export default domMax;
