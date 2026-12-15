// Build for the public website (e.g. Vercel): shared marks via Supabase.
import { start } from './main.js';
import { createSupabaseAdapter } from './storage/supabase.js';
start([createSupabaseAdapter]);
