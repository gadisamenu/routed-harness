"""
Harbor agent adapter: Pi (stock Harbor adapter, unchanged) + the Routed Harness plugin.

What it adds to harbor.agents.installed.pi.Pi, and nothing else:
  1. install(): after Pi is installed, copy the plugin and policy into the container and write its config.
  2. Pi finds the plugin by its normal extension discovery (~/.pi/agent/extensions/routed-harness).
  3. The plugin writes loaded.json and decisions.jsonl to /logs/agent/routed, which Harbor keeps with the trial.

Run (see README):  harbor run --agent harbor_adapter.routed_pi:RoutedPi -m routed/auto ...
Credentials for the model pool go in with --ae (ANTHROPIC_API_KEY=..., OPENAI_API_KEY=...).
Written for Harbor 0.28.0 and Pi 1.10.0. Not run end to end by the author of this file; see KNOWN_GAPS.md.
"""
from __future__ import annotations

import json
import shlex
from pathlib import Path
from typing import override

from pydantic import Field

from harbor.agents.installed.pi import Pi, PiOptions
from harbor.environments.base import BaseEnvironment

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
REMOTE_SRC = "/tmp/routed-harness-src"
REMOTE_CFG_DIR = "/tmp/routed"
REMOTE_TRACE_DIR = "/logs/agent/routed"   # Harbor mounts /logs/agent next to the trial's other logs


class RoutedPiOptions(PiOptions):
    routed_engine: str = Field(default="rules", description="Decision engine: rules (no LLM) or jev (hosted).")
    routed_policy: str | None = Field(default=None, description="Local path of a policy.json to use instead of policy/policy.json.")


class RoutedPi(Pi):
    options_model = RoutedPiOptions
    options: RoutedPiOptions

    @staticmethod
    @override
    def name() -> str:
        # Harbor keys parsers and metrics on the agent name. This agent IS Pi with a plugin, so it keeps Pi's name.
        return Pi.name()

    @override
    async def install(self, environment: BaseEnvironment) -> None:
        await super().install(environment)

        policy_local = Path(self.options.routed_policy) if self.options.routed_policy else PLUGIN_ROOT / "policy" / "policy.json"
        await environment.upload_dir(PLUGIN_ROOT / "src", f"{REMOTE_SRC}/src")
        await environment.upload_file(PLUGIN_ROOT / "package.json", f"{REMOTE_SRC}/package.json")
        await environment.upload_file(policy_local, f"{REMOTE_SRC}/policy/policy.json")

        # Pi discovers extensions in <agent dir>/extensions. Harbor uses ~/.pi/agent normally and
        # /tmp/harbor-pi-agent when it writes a custom models.json or MCP config, so install into both.
        install = f"""
set -euo pipefail
for EXT in "$HOME/.pi/agent/extensions/routed-harness" "/tmp/harbor-pi-agent/extensions/routed-harness"; do
  rm -rf "$EXT"; mkdir -p "$(dirname "$EXT")"; cp -r {REMOTE_SRC} "$EXT"
done
mkdir -p {REMOTE_CFG_DIR} {REMOTE_TRACE_DIR}
"""
        await self.exec_as_agent(environment, command=f"bash -c {shlex.quote(install)}")
        config = {
            "policyPath": f"{REMOTE_SRC}/policy/policy.json",
            "engine": self.options.routed_engine,
            "traceDir": REMOTE_TRACE_DIR,
        }
        await self._upload_config_text(
            environment, content=json.dumps(config, indent=2), remote_path=f"{REMOTE_CFG_DIR}/config.json", filename="config.json"
        )
