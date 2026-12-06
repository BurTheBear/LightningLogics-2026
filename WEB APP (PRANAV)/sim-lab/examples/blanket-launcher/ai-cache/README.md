# Recorded AI responses (example project only)

These files let the example project run end to end with no API key, offline, and in presentation mode.
They are **hand-authored example responses** in exactly the JSON shape the server's structured-output
schemas produce — they are not transcripts of real Claude calls. The UI labels every value that comes
from here as **recorded example**, never as a live AI result.

Rules the app follows:

- A fixture is only used when its `match` field equals the request (e.g. the exact question asked, the
  example photo, or the synthetic test `rt-v1`). A different question with no key gets an error or a
  rule-based fallback — never somebody else's recorded answer.
- Numbers quoted in these responses come from the deterministic simulator on the example designs
  (`scripts/v1info.ts`, `scripts/v4info.ts`). Physics in the app is always run live; only the words are recorded.
- `agents.json` records the *proposals* of an agent run. When it is replayed, every `run_sim`,
  `run_monte_carlo` and `check_printability` call is executed live in the browser.
- Judge rankings are never recorded: offline, the Judge falls back to the deterministic scorer.

With a key (`ant auth login` or `ANTHROPIC_API_KEY`) every request goes to Claude instead.
