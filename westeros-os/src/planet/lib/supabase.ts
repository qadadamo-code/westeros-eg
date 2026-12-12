import type { SupabaseClient } from '@supabase/supabase-js'
import { whenPlanetEnv } from './env'
/** the device's Supabase client (Westeros session) — resolved once the app shell set the environment */
export const supabaseReady = (): Promise<SupabaseClient> => whenPlanetEnv().then(e => e.client)
