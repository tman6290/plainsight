# AI-assistance log

The hackathon code of conduct asks each team to disclose AI-tool assistance: which parts, and how the team verified them. This log records it from day 1. Prompt 08 turns it into the disclosure section of the README.

## How to use it

- Claude Code adds an entry at the end of each task.
- Tofa reviews the diff, runs the hand checks, then fills in the sign-off line. An entry without a sign-off counts as unverified.
- Keep entries short and factual.

## Entry format

```
### YYYY-MM-DD: <prompt file or task>
- Tool: <tool and model>
- AI wrote: <files or areas>
- Human wrote or changed: <files or areas>
- Checks run by the tool: <command> -> <result>
- Checks for Tofa by hand: <steps>
- Sign-off: <name, date, what you checked> or PENDING
```

## Entries

### 2026-11-28: Repo scaffold, docs and task prompts
- Tool: Claude (Fable 5.2) in the Claude app, working from the team's sprint plan and project brief.
- AI wrote: `CLAUDE.md`, the first drafts under `docs/`, the task prompts under `prompts/`, the root config files (`.gitignore`, `.gitattributes`, `.editorconfig`, `.env.example`, `docker-compose.yml`), the folder READMEs, and `packages/shared/data/*.json`. No application code yet.
- Copied from the organisers' repo at commit `47ea94a` (CC BY 4.0): the three starter CSV files and the data dictionary in `data/starter/`, and the template headings in `docs/MODEL_CARD.md`, `docs/SAFETY_AND_LIMITATIONS.md`, `docs/DATASHEET.md`, `docs/EVALUATION_REPORT.md` and `docs/API_REFERENCE.md`.
- Human wrote or changed: the decisions the documents record (track, users, scope, stack, name) came from Tofa and Bunmi.
- Checks run by the tool: `docker-compose.yml` and the JSON files parse; SHA-256 of each starter CSV matches the organisers' copy.
- Checks for Tofa by hand: read `CLAUDE.md`, `docs/ARCHITECTURE.md` and `docs/RED_LINES.md` and correct anything that misstates the plan; run `docker compose up -d db` once Docker Desktop is open.
- Sign-off: PENDING

### 2026-11-30: UI design, design references and security baseline
- Tool: Claude (Fable 5.2) in the Claude app, using Claude Design for the screens.
- AI wrote: the 13 screens on the Claude Design canvas "Plain Sight: app screens"; their exports under `design/screens` (HTML and PNG); `design/DESIGN.md`, `design/tokens.css`, `design/README.md`; `docs/SECURITY.md`; the "Design and security" sections in `CLAUDE.md` and in each prompt; two rows in the decisions log.
- Third-party files added: Andika and Bricolage Grotesque font files in `design/fonts` (SIL Open Font License 1.1), from the Fontsource npm packages.
- Human wrote or changed: the brief (user friendly, proudly Nigerian, modern, calm, good on phone and desktop, strong security) came from Tofa.
- Checks run by the tool: each colour pair in `design/DESIGN.md` measured for contrast; font coverage of Hausa, Yoruba and Igbo letters checked with fontTools; each exported screen rendered in headless Chrome, with 7 of the 13 images inspected by eye.
- Checks for Tofa by hand: open `design/screens/index.html` and look at each screen; read `docs/SECURITY.md` and strike any requirement the team will not meet; have a native speaker review the language labels.
- Sign-off: PENDING
