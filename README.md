# PPT Redesign CLI

[中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)

把一次性的重设计脚本变成可重复使用的本地命令行工具。它不依赖固定路径，也不会默认覆盖已有输出。

## 前提

工具通过 @oai/artifact-tool 读取和写入 PPTX。当前目录会从父项目的 node_modules 解析该运行时；移动到其他环境时，需要提供兼容的 @oai/artifact-tool 运行时。

Node.js 版本要求：22 或更高。

## 使用

在本目录运行：

~~~powershell
node .\bin\ppt-redesign.mjs inspect --input C:\work\source.pptx --output C:\work\inspect.ndjson
node .\bin\ppt-redesign.mjs redesign --input C:\work\source.pptx --output C:\work\redesigned.pptx --config .\examples\theme.json --report-dir C:\work\redesign-report
node .\bin\ppt-redesign.mjs verify --source C:\work\source.pptx --output C:\work\redesigned.pptx --report C:\work\verify.json
~~~

redesign 会保留可见文字，只调整主题、标题、文本、面板和图片样式。完成后会在内存中做一次文字摘要对比；文字不一致时不会写出新的 PPTX。

verify 会比较源文件和输出文件每一页的可见文字多重集；不匹配时写出报告并以非零状态结束。

## 配置

theme.json 是可选的。省略时使用内置的绿色临床风格。配置只描述真正需要按项目指定的内容：

~~~json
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
~~~

- cover：封面页编号，默认 1。
- section：需要套用深色章节页样式的页码。
- code：需要套用代码面板配色的页码。
- typeface：全局默认字体。

要覆盖已有 PPTX、报告文件或非空报告目录，显式加 --force。

## 从 GitHub 获取

~~~powershell
git clone <仓库地址>
cd ppt-redesign-cli
node .\bin\ppt-redesign.mjs --help
~~~

仓库只包含 CLI 源码、配置示例和文档。用户的 PPTX 文件、检查结果、渲染图片和临时报告均不会纳入版本控制。

## 许可证

[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)
