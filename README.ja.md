# PPT Redesign CLI

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)

一度きりの PowerPoint 再デザインスクリプトを、再利用可能なローカル CLI ツールにします。固定パスに依存せず、既存の出力を既定で上書きしません。

## 前提条件

このツールは PPTX の読み書きに `@oai/artifact-tool` を使用します。現在の構成では、親プロジェクトの `node_modules` から実行時を解決します。別の環境へ移す場合は、互換性のある `@oai/artifact-tool` 実行時を用意してください。

Node.js 22 以降が必要です。

## 使い方

このディレクトリで次を実行します。

```powershell
node .\bin\ppt-redesign.mjs inspect --input C:\work\source.pptx --output C:\work\inspect.ndjson
node .\bin\ppt-redesign.mjs redesign --input C:\work\source.pptx --output C:\work\redesigned.pptx --config .\examples\theme.json --report-dir C:\work\redesign-report
node .\bin\ppt-redesign.mjs verify --source C:\work\source.pptx --output C:\work\redesigned.pptx --report C:\work\verify.json
```

`redesign` は表示されている文字を保持し、テーマ、タイトル、本文、パネル、画像のスタイルだけを調整します。書き出し前にメモリ内で文字の要約を比較し、文字が一致しない場合は新しい PPTX を書き出しません。

`verify` は入力と出力の各スライドにある表示文字の多重集合を比較します。不一致の場合はレポートを書き出し、非ゼロの終了コードで終了します。

## 設定

`theme.json` は任意です。省略すると、組み込みの緑色の臨床スタイルを使用します。設定にはプロジェクト固有の項目だけを記述します。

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

- `cover`: 表紙スライド番号。既定値は 1。
- `section`: 濃色のセクションページスタイルを使うスライド番号。
- `code`: コードパネルの配色を使うスライド番号。
- `typeface`: グローバルな既定フォント。

既存の PPTX、レポートファイル、または空ではないレポートディレクトリを上書きする場合は、明示的に `--force` を追加してください。

## GitHub から取得する

```powershell
git clone <repository URL>
cd ppt-redesign-cli
node .\bin\ppt-redesign.mjs --help
```

リポジトリには CLI のソースコード、設定例、ドキュメントだけが含まれます。PPTX ファイル、検査結果、レンダリング画像、一時レポートはバージョン管理されません。

## ライセンス

[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)
