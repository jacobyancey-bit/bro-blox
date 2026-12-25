# Agent instructions

Any task that makes, changes or fixes a game object (models, parts, vehicles, materials, factories, audits) follows
**[docs/FACTORY_RULES.md](docs/FACTORY_RULES.md)**: run its section 2 runlist in order and obey its rules.

- **Owner standing orders: [docs/AGENT_DIRECTIVES.md](docs/AGENT_DIRECTIVES.md)**. Read it at the start of every build and conversation, obey its `[IN FORCE]` items, prove its `[PROPOSAL]` items, and leave its `[POST-DEMO]` items until the demo is approved.
- Rule text lives in `assets/factory/rules.json` and is changed only by the 3-proof override protocol
  (`python scripts/p12.py rules ...`). Found a better way? File a proposal; don't silently deviate.
- Locked rules (L1-L5, K1-K4) are never overridden.
- Verify with commands, not troubleshooting: `python scripts/p12.py status | build <id> | line | check [--full]`.
