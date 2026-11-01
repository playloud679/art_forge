# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-11-01

### Added
- **Baseline**: first versioned state of ArtForge (formerly ArtCraft) — 2D vector editor (ArtCAM-style), parametric shapes, fillet/chamfer/offset, boolean ops, arrays, DXF import/export, `.afg` project files (old `.acf`/`artcraft` files still open), profile/pocket/drill toolpaths and 247 ArtCAM `.con` post-processors.
- **Standards**: adopted `dev_standards` GOLDEN_STD 1.7.0 with the UI Visual Restraint addendum; added `AGENTS.md`, `CLAUDE.md`, `docs/INDEX.md` and one doc per module under `docs/modules/`; source files link to their doc.
- **Docs/Test**: `VERSION` and `package.json` set to 0.1.0. Validation: `npm test` and `npm run build` (results in the adoption report).
