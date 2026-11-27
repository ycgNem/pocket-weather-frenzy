# Pocket Weather Frenzy

An incremental game about a sealed terrarium jar on a desk. You are the wind: sweep vapor into clouds, aim the
rain, grow storms, catch lightning, then seal the jar and start a bigger one.

**Status:** set up and ready to build. No gameplay yet.

## Documents

| File | What it is |
|---|---|
| [docs/GDD.md](docs/GDD.md) | The game design: core loop, math, every system through the endgame |
| [docs/MILESTONES.md](docs/MILESTONES.md) | The roadmap: first slice (M1) through endgame (M5) and ship (M6) |
| [docs/ART.md](docs/ART.md) | The PixelLab art plan: look, sizes, tools, pipeline, costs |
| [art/manifest.json](art/manifest.json) | Every M1 asset with its tool, size and prompt |
| [art/palette.json](art/palette.json) | The 24-colour palette |
| [CLAUDE.md](CLAUDE.md) | Project rules for anyone (or any AI) building it |

## Run

```
npm install
npm run dev
```

Other commands: `npm run typecheck`, `npm test`, `npm run build`.

## Stack

TypeScript (strict), Vite, Canvas 2D for the scene, HTML for the panels, Vitest for tests.

## Next steps

1. `git init` and make the first commit.
2. Generate and approve the two style anchors (batches `m1-01` and `m1-02` in the manifest).
3. Start M1 at step 1.1 in the milestones.
