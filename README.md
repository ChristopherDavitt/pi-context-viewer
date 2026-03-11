# Pi Context View Extension

A visual context usage viewer for [pi](https://github.com/badlogic/pi-mono) that displays token consumption as a colored grid with per-category breakdown.

![Context Usage Screenshot](https://raw.githubusercontent.com/example/context-view.jpg)

## Features

- **Visual grid** — 10×10 grid of icons showing proportional context usage at a glance
- **Category breakdown** — Estimated token usage for: system prompt, system tools, custom agents, memory files, skills, messages
- **Free space & autocompact buffer** — See how much room you have left
- **Auto-updating** — Refreshes after every turn, compaction, model change, and session switch
- **Toggle** — `/context` command to show/hide the widget

## Installation

### Global (all projects)

Copy `index.ts` to your global extensions directory:

```bash
cp index.ts ~/.pi/agent/extensions/context-view.ts
```

### Project-local

Copy `index.ts` to your project's extensions directory:

```bash
mkdir -p .pi/extensions
cp index.ts .pi/extensions/context-view.ts
```

### Quick test

```bash
pi -e ./index.ts
```

## Usage

The widget appears automatically above the editor when pi starts. It shows:

- **Title**: "Context Usage"
- **Left**: A 10×10 colored grid where each cell represents ~1% of your context window
- **Right**: Model name, total token usage, and per-category breakdown with percentages

### Commands

| Command | Description |
|---------|-------------|
| `/context` | Toggle the context viewer on/off |

### Grid Legend

| Icon | Category |
|------|----------|
| 🧠 (yellow) | System prompt / System tools / Skills / Messages |
| 🧠 (blue) | Custom agents |
| 🧠 (red) | Memory files |
| ⬜ | Free space |
| ⊠ | Autocompact buffer (~16.5% reserved) |

## How It Works

The extension uses `ctx.getContextUsage()` for total token count and context window size, then parses `ctx.getSystemPrompt()` to estimate sub-category breakdowns by detecting section headers (tools, memory, skills, etc.). Message tokens are derived as the difference between total usage and system overhead.

**Note:** Category breakdowns are *estimates* based on heuristics. The total usage and context window values are accurate from the API.

## License

MIT
