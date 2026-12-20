# PPT Redesign CLI

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)

Turn a one-off PowerPoint redesign script into a reusable local command-line tool. It does not rely on fixed paths and never overwrites existing output by default.

## Requirements

The tool uses `@oai/artifact-tool` to read and write PPTX files. In the current layout, it resolves that runtime from a parent project's `node_modules`. When moving it to another environment, provide a compatible `@oai/artifact-tool` runtime.

Node.js 22 or later is required.

## Usage

Run these commands in this directory:

```powershell
node .\bin\ppt-redesign.mjs inspect --input C:\work\source.pptx --output C:\work\inspect.ndjson
node .\bin\ppt-redesign.mjs redesign --input C:\work\source.pptx --output C:\work\redesigned.pptx --config .\examples\theme.json --report-dir C:\work\redesign-report
node .\bin\ppt-redesign.mjs verify --source C:\work\source.pptx --output C:\work\redesigned.pptx --report C:\work\verify.json
```

`redesign` preserves visible text and changes only the theme, titles, text, panels, and image styling. It compares text summaries in memory before writing. When text differs, no new PPTX is written.

`verify` compares the multiset of visible text on every source and output slide. On a mismatch, it writes a report and exits with a nonzero status.

## Configuration

`theme.json` is optional. If omitted, the built-in green clinical style is used. The configuration describes only project-specific values:

```json
{
  "slides": {
    "cover": 1,
    "section": [3, 11],
    "code": [12, 13]
  },
  "theme": {
    "typeface": "MiSans"
  }
}
```

- `cover`: cover-slide number; defaults to 1.
- `section`: slide numbers that use the dark section-page style.
- `code`: slide numbers that use the code-panel palette.
- `typeface`: global default typeface.

To overwrite an existing PPTX, report file, or non-empty report directory, explicitly add `--force`.

## Get it from GitHub

```powershell
git clone <repository URL>
cd ppt-redesign-cli
node .\bin\ppt-redesign.mjs --help
```

The repository contains only CLI source code, configuration examples, and documentation. Your PPTX files, inspection output, rendered images, and temporary reports are not version-controlled.

## License

[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)
