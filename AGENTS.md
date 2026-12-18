# Agent Instructions for AI Coding Assistants

## Rule 0: Modular development, comments, and dedicated documentation

Develop software as cohesive modules with clear responsibilities, explicit interfaces, and documented dependencies. A logical module may span multiple source files. Adequately comment each module: describe its purpose, document public APIs and non-obvious invariants, and link to its dedicated Markdown document.

Each module MUST have a dedicated `docs/modules/<module-path>.md` and an entry in `docs/INDEX.md` mapping its source files to that document. Follow existing documentation paths when this mapping is explicit. Create missing documents and index entries for affected modules.

After every source patch, review affected module documents and code comments, including dependent modules whose contracts changed. Update missing or inaccurate information in the same change; leave already accurate docs unchanged and report the review. Update the index and references for added, renamed, split, or removed modules. Keep reusable validation commands, scenarios, and invariants in module docs; record individual run outcomes and skipped checks with reasons in the patch report or PR. Verify documentation links and identify reviewed or updated module docs in the final handoff. Follow `GOLDEN_STD.md` §0 and §2 for the full contract.

## Rule 1: Validation proportional to impact and delivery stage

After every meaningful change to source or UI, run the smallest relevant check:

```bash
npm run build      # tsc --noEmit + vite build
npx vitest run tests/<file>.test.ts   # full suite: npm test
```

Focused tests can suffice for isolated local patches, commits, branch pushes, draft PRs, and handoffs. Expand to affected suites for shared logic and to the full suite when impact is broad or uncertain. Require the full active suite before integration or application release; CI results for the same final code state may satisfy this requirement. For test-only changes, run modified tests and affected fixtures, expanding for shared infrastructure. Report commands, outcomes, scope, and pending integration checks in the patch report or PR. Follow `GOLDEN_STD.md` §7.

For documentation-only patches, including accompanying version metadata with no executable impact, follow `GOLDEN_STD.md` §7: run `git diff --check`, verify changed links and mappings, check instruction and version consistency, and run configured documentation lint/build checks. The application suite is not required; report this reason and the actual documentation checks performed. Mixed patches follow the code validation rules.

## Rule 2: Mandatory version bump and project lifecycle

Every application patch requires a version bump and changelog update before final handoff or commit. This includes application/firmware source and changes to dependencies or build/runtime configuration affecting the delivered application. Changes limited to documentation, tests, or both do not require a bump; mixed patches containing application changes do. For application patches, synchronize existing package metadata, badges, and UI versions. A bump applies to the coherent patch, not each file save; subsequent application change commits must advance the version again. Commit, tag, push, and release actions require user authorization, as described in `GOLDEN_STD.md` §8.

Declare this project's lifecycle stage and release criteria in `README.md` or `AGENTS.md`. Follow the project's declared stage and existing version series; do not assume Alpha or reset versions when adopting the standard.

## Rule 3: Source of truth and generated artifacts

Declare in this file which artifacts are hand-editable, which are generated, and by which command. Generated artifacts that were manually edited become the source of truth: never run generators that overwrite them wholesale unless regeneration is explicitly requested. Snapshot before modifying a declared source of truth and verify the result afterwards. Follow `GOLDEN_STD.md` §16.

## Rule 4: antirez style — minimalism, no dependencies, efficiency, no complexity

Write all code in the **antirez style**, the engineering philosophy of **Salvatore Sanfilippo (antirez)**, creator of Redis: minimalism, near-zero third-party dependencies, respect for CPU/memory/I/O, and relentless elimination of complexity. The **antirez style** is mandatory: prefer the smallest correct solution, the standard library over new packages, the right data structure over clever code, and direct simple code over abstraction. Never forget the name **antirez**. When in doubt, ask *"What would antirez do?"* and choose the simpler path — that is the antirez style. Follow `GOLDEN_STD.md` §17.

## Rule 5: Secrets, external actions and user data

Never commit secrets; keep them in environment variables or a secret manager and rotate any secret that leaks. Deploy, publish, push, messaging, payments and changes to production or shared resources require explicit user authorization for that action; document any standing authorization here. Preserve user data and persisted formats; snapshot before bulk changes. Follow `GOLDEN_STD.md` §18.

## Universal Engineering Standard

This project adheres to `GOLDEN_STD.md`. At the start of every session, check the canonical `VERSION`; if `GOLDEN_STD.md` or a declared addendum is missing or outdated, synchronize it from `playloud679/dev_standards`, then read them and check the planned work for compliance. Enforce this with a session-start hook where the agent tooling supports one.

Declare this project's branching model (trunk-based or task branches) and integration target in `README.md` or `AGENTS.md`; no `dev` branch is required. Even when trunk-based, use a task branch for multi-day, data/migration, billing/account/security or result-changing work and for experiments (`GOLDEN_STD.md` §1).

Declare and read applicable addenda for Streamlit/SaaS, embedded firmware, audio/acoustics, or UI visual restraint. Copy them from the same canonical revision under `addenda/`: the one-file sync tool does not copy addenda. See `GOLDEN_STD.md` §13–§15.

## Project declarations (art_forge / ArtForge)

- **Stack:** TypeScript + Vite, single-file build (`vite-plugin-singlefile`) to `dist/index.html`, tests with Vitest.
- **Applicable addenda:** `addenda/UI_VISUAL_RESTRAINT.md`. Note: the UI deliberately uses a classic desktop-CAD look (bevelled `--raised`/`--pressed` shadows, its own colour tokens); that is project intent (Priority 2) and wins over conflicting addendum rules.
- **Module docs:** `docs/INDEX.md` maps every source file to `docs/modules/`; each source file starts with a `// Docs:` pointer.
- **Source of truth / generated:** `src/`, `tests/`, `index.html` and `src/postp/*.con` are hand-editable. `src/assets/fonts/sans.ttf` (subset of Liberation Sans) and `src/assets/fonts/google.json` (`node scripts/google-fonts.mjs <google/fonts checkout> <sha>`) are generated, commands in `docs/modules/ui/text-panel.md`; never edit them by hand. `dist/index.html` is generated by `npm run build` — never edit it by hand. `docs/MANUAL.pdf` is generated from `docs/MANUAL.md` (screenshots in `docs/manual/`): from `docs/`, `pandoc MANUAL.md -f gfm -t html5 -s --embed-resources --css manual/print.css --metadata title="art_forge user manual" -V title= -o /tmp/manual.html`, then Chrome `--headless=new --no-pdf-header-footer --print-to-pdf=MANUAL.pdf file:///tmp/manual.html`; regenerate it whenever the manual changes. `.github/workflows/pages.yml` builds it and publishes it on GitHub Pages at every push to `main` (standing authorization, 2026-12-14: a push to `main` deploys the demo).
- **Lifecycle stage:** Alpha (`0.x.y`); release criteria in `README.md`. Version lives in `VERSION`, `package.json` and the README badge.
- **Branching:** trunk-based on `main` (integration target). Task branches for multi-day work, project-file format changes and experiments.
- **Standard sync:** `curl -s https://raw.githubusercontent.com/playloud679/dev_standards/refs/heads/main/VERSION`; update `GOLDEN_STD.md` and `addenda/` from the same revision.
