// Westeros: our useStore applies the selector outside the subscription, so shallow comparison is not needed.
export function useShallow<S, U>(sel: (s: S) => U): (s: S) => U { return sel }
