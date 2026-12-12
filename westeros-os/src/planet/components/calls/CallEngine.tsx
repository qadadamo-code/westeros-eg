// Westeros: Planet's call engine is not part of this port (calls are not in Westeros). Calling from the chat opens the walkie-talkie DM instead.
import { planetHref } from '@planet/lib/env'
export function startCall(_opts?: unknown): void {
  try { window.history.pushState({}, '', planetHref('/walkie')); window.dispatchEvent(new PopStateEvent('popstate')) } catch { /* */ }
}
