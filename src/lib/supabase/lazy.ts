/**
 * The browser Supabase client, loaded only when it is used (an upload, a push setting), so pages
 * that merely show such a button do not download the whole client (~60 KB compressed) up front.
 */
export async function loadClient() {
  const { createClient } = await import("./client");
  return createClient();
}
