import React, { useLayoutEffect, useRef } from 'react';
import { holdStill } from './matrixWalk.js';

/**
 * A group for scenery nothing moves: its matrices are built once per render of this component, not once per frame.
 * A child that mounts later through its own state (a lazy model) needs its own <Static>, because this one only sees its
 * own renders. Materials, `visible` and lights inside it stay live.
 */
export function Static(props) {
  const ref = useRef(null);
  // A child's effects run first, so an outline's hull is already in the tree.
  useLayoutEffect(() => holdStill(ref.current));
  return <group ref={ref} {...props} />;
}
