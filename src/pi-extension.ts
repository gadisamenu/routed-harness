/**
 * Pi extension registration file.
 *
 * When installed into Pi, this module is loaded and registers:
 * - the before_provider_request hook
 * - the /route slash command
 *
 * The exact registration API may evolve with Pi versions; this file
 * isolates the Pi-specific surface so the core router stays clean.
 *
 * Tested mental model (see DESIGN.md):
 * A model change made during a run takes effect at the *next* LLM call.
 */

import { onBeforeProviderRequest, commands } from "./index.js";

// Placeholder shape matching current Pi extension conventions.
// Adjust the export names to match the pinned Pi version you use.
export function activate(api: {
  onBeforeProviderRequest?: (handler: typeof onBeforeProviderRequest) => void;
  registerCommand?: (name: string, handler: (args: string[]) => Promise<string>) => void;
  log?: (msg: string) => void;
}) {
  if (api.onBeforeProviderRequest) {
    api.onBeforeProviderRequest(onBeforeProviderRequest);
  }

  if (api.registerCommand) {
    api.registerCommand("route", commands.route);
  }

  api.log?.("Routed Harness plugin activated");
}

export default { activate };
