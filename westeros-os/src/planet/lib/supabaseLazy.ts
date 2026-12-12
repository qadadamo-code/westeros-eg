import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseReady } from './supabase'
export function loadSupabase(): Promise<SupabaseClient> { return supabaseReady() }
