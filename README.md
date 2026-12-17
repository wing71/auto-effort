# auto-effort

[Português](README.pt-BR.md)

Stop picking a reasoning mode. Simple requests get little thinking, hard ones get more.

- **OpenCode V2:** a plugin that changes the reasoning effort on each request.
- **Claude Code, Codex, Antigravity, ChatGPT:** a short text rule. These apps do not let an add-on change the level, so the mode stays where you left it and the rule tells the model how much to think.

## Install

Download `auto-effort.zip` from [Releases](https://github.com/wing71/auto-effort/releases/latest) and extract it.

- **Windows:** open `install.cmd`. Windows may warn about a downloaded file; you can read it in Notepad first.
- **macOS / Linux:** run `sh install.sh`.

Then restart the programs and start a new conversation. In OpenCode, leave the model variant on `default`.

The installer adds the rule only for programs you have, and never edits a `CLAUDE.md` or `AGENTS.md` that already has your own text.

**By hand:** copy `index.ts` to `~/.config/opencode/plugins/auto-effort/index.ts`.
For the other apps, paste `rule.md` into `~/.claude/CLAUDE.md` or `~/.codex/AGENTS.md`.
For ChatGPT, paste `chatgpt.en.txt` into Custom instructions.

## Turn off

- **Everything:** open `disable.cmd` (Windows) or run `sh install.sh off`. To turn it back on, install again.
- **One task in OpenCode:** pick a variant yourself. The plugin never overrides your choice.

## How the plugin decides

| Level | When |
|---|---|
| `low` | greeting, simple command, question with a direct answer |
| `medium` | anything it is not sure about |
| `high` | reported defect, multi-part feature, refactor, performance, destructive action |
| `max` | several hard signals in a short request, repeated failures, or "think hard" |

- "ok" and "continue" keep the level of the task in progress, up to `high`.
- Three tool or command failures in a row, including commands killed by a signal, raise the level by one. A long task alone does not.
- Only what you typed counts. Automatic notices, conversation summaries and attached files are ignored.
- If the model does not offer the chosen level, it uses the nearest one.

It makes no extra model calls and sends nothing anywhere.

## How good is it?

It matches words; it does not understand the request. On 157 phrases written by other models that had not seen the code:

| | Result |
|---|---|
| Exact level | 64% |
| At most one level off | 98% |
| `max` when it was not needed | 1 phrase |

Those levels are also another model's opinion, so treat this as a rough measure. The phrases are in [`test/blind.json`](https://github.com/wing71/auto-effort/blob/main/test/blind.json).

## Limits

- Tested in OpenCode 2.5.1 on Windows 11. On macOS and Linux, only the installer and the unit tests are checked.
- It knows Portuguese and English. Requests in other languages mostly get `medium`.
- Models without adjustable effort are unchanged. Some models have no `medium`, so `medium` becomes `high`.
- Gemini CLI and other chat sites do not read the rule.

## Settings

Edit `DEFAULT_SETTINGS` near the top of `index.ts`. `maxLevel: "high"` stops the plugin from ever using `max`; `debug: true` logs each decision.

## Contributing

Wrong level? Open an issue with the phrase, the level you got and the level you expected.
The tests are in the repository, not in the release zip. With Node 22.18 or newer, clone it and run `npm test`. Code comments are in Portuguese.

MIT license. Not affiliated with OpenCode, Anthropic, OpenAI or Google.
