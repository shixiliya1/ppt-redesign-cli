import fs from 'node:fs/promises';
import path from 'node:path';
import { FileBlob, PresentationFile } from '@oai/artifact-tool';

const INSPECT_OPTIONS = {
  kind: 'slide,textbox,shape,image,table,chart,notes',
  include: 'id,slide,name,title,text,textPreview,textChars,bbox,bboxUnit,rows,cols,preview,chartType,alt',
  maxChars: 500000,
};

const DEFAULT_THEME = {
  typeface: 'MiSans',
  colors: {
    ink: '#163B34',
    ink2: '#31584F',
    deep: '#0B352E',
    deep2: '#145047',
    accent: '#20846D',
    mint: '#DDEEE7',
    mint2: '#EAF4EF',
    mint3: '#F1F6F3',
    border: '#BFD8CE',
    paper: '#F7F8F4',
    white: '#FFFFFF',
    code: '#0E2824',
    codeText: '#D9EEE6',
    mutedOnDark: '#C8E3DA',
  },
};

function absolute(value) {
  return path.resolve(value);
}

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function requireInput(filePath, label) {
  const resolved = absolute(filePath);
  if (!(await exists(resolved))) throw new Error((label || '输入文件') + '不存在：' + resolved);
  return resolved;
}

async function prepareOutput(filePath, force) {
  const resolved = absolute(filePath);
  if (await exists(resolved)) {
    if (!force) throw new Error('输出已存在；如需覆盖，请显式使用 --force：' + resolved);
  } else {
    await fs.mkdir(path.dirname(resolved), { recursive: true });
  }
  return resolved;
}

async function prepareReportDirectory(directory, force) {
  const resolved = absolute(directory);
  if (await exists(resolved)) {
    const entries = await fs.readdir(resolved);
    if (entries.length > 0 && !force) {
      throw new Error('报告目录非空；如需复用，请显式使用 --force：' + resolved);
    }
  } else {
    await fs.mkdir(resolved, { recursive: true });
  }
  return resolved;
}

function parseNdjson(text) {
  return text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function recordsBySlide(records) {
  const grouped = new Map();
  for (const record of records) {
    if (!Number.isInteger(record.slide)) continue;
    if (!grouped.has(record.slide)) grouped.set(record.slide, []);
    grouped.get(record.slide).push(record);
  }
  return grouped;
}

function recordText(record) {
  return String(record.text ?? record.textPreview ?? '');
}

function normalizeText(value) {
  return String(value ?? '').replace(/\r\n/g, '\n').trim();
}

function visibleTextDigest(records) {
  return records
    .filter((record) => ['textbox', 'table', 'chart'].includes(record.kind))
    .filter((record) => Number.isInteger(record.slide))
    .map((record) => ({
      slide: record.slide,
      kind: record.kind,
      text: normalizeText(record.text ?? record.textPreview ?? record.title),
    }))
    .filter((record) => record.text.length > 0);
}

function findTitle(records, slideNumber) {
  const textboxes = records.filter((record) => record.kind === 'textbox' && Array.isArray(record.bbox));
  if (slideNumber === 1) return textboxes[0];
  return textboxes
    .filter((record) => record.bbox[1] < 125)
    .sort((left, right) => left.bbox[1] - right.bbox[1] || right.bbox[2] - left.bbox[2])[0] ?? textboxes[0];
}

function visualRecord(record) {
  return ['textbox', 'shape', 'image', 'table', 'chart'].includes(record.kind);
}

function unionBox(records) {
  const boxes = records
    .map((record) => record.bbox)
    .filter((bbox) => Array.isArray(bbox) && bbox.length >= 4);
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((bbox) => bbox[0]));
  const top = Math.min(...boxes.map((bbox) => bbox[1]));
  const right = Math.max(...boxes.map((bbox) => bbox[0] + bbox[2]));
  const bottom = Math.max(...boxes.map((bbox) => bbox[1] + bbox[3]));
  return { left, top, width: right - left, height: bottom - top };
}

function transformFor(source, target) {
  return {
    source,
    target,
    horizontal: target.width / Math.max(source.width, 1),
    vertical: target.height / Math.max(source.height, 1),
  };
}

function mappedPosition(bbox, transform) {
  const left = bbox[0];
  const top = bbox[1];
  const width = bbox[2];
  const height = bbox[3];
  return {
    left: transform.target.left + (left - transform.source.left) * transform.horizontal,
    top: transform.target.top + (top - transform.source.top) * transform.vertical,
    width: width * transform.horizontal,
    height: height * transform.vertical,
  };
}

function setPosition(target, position, kind) {
  try {
    if (kind === 'image') target.frame = position;
    else target.position = position;
  } catch {
    try {
      target.frame = position;
    } catch {
      return;
    }
  }
}

function styleText(shape, options) {
  if (!shape || !shape.text) return;
  try {
    shape.text.style = {
      typeface: options.typeface,
      fontSize: options.fontSize,
      bold: options.bold,
      color: options.color,
      alignment: options.alignment || 'left',
      verticalAlignment: options.verticalAlignment || 'top',
      autoFit: 'shrinkText',
      wrap: options.wrap || 'square',
      insets: options.insets || { top: 8, right: 10, bottom: 8, left: 10 },
    };
  } catch {
    if (options.fontSize !== undefined) shape.text.fontSize = options.fontSize;
    if (options.color !== undefined) shape.text.color = options.color;
    if (options.bold !== undefined) shape.text.bold = options.bold;
    if (options.typeface !== undefined) shape.text.typeface = options.typeface;
  }
}

function titleSize(text) {
  const length = text.replace(/\s/g, '').length;
  if (length > 42) return 24;
  if (length > 30) return 27;
  return 31;
}

function bodySize(text, bbox, code) {
  if (code) {
    if (text.length > 900) return 12.5;
    if (text.length > 650) return 13.5;
    return 14.5;
  }
  const area = Math.max((bbox?.[2] || 300) * (bbox?.[3] || 100), 1);
  const density = text.length / area;
  if (text.length > 650 || density > 0.01) return 13.5;
  if (text.length > 400 || density > 0.007) return 14.5;
  if (text.length > 240 || density > 0.0048) return 15.5;
  if (text.length > 120) return 16.5;
  return 18;
}

function bodyHeader(record, text) {
  const bbox = record.bbox || [0, 0, 0, 0];
  return text.length > 0 && text.length <= 34 && bbox[3] <= 88;
}

function stylePanel(shape, record, index, code, theme) {
  const colors = theme.colors;
  const bbox = record.bbox || [0, 0, 0, 0];
  const large = bbox[2] > 720 || bbox[3] > 330;
  const fill = code
    ? colors.code
    : large
      ? colors.mint2
      : index % 2
        ? colors.mint3
        : colors.mint;
  try {
    shape.fill = fill;
    shape.line = {
      style: 'solid',
      fill: code ? '#28584E' : colors.border,
      width: 1,
    };
    if (bbox[2] > 180 && bbox[3] > 90) shape.borderRadius = 14;
    if (bbox[2] > 340 && bbox[3] > 150) shape.shadow = 'shadow-sm';
  } catch {
    return;
  }
}

function toSlideNumber(value, name, fallback) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('配置项 ' + name + ' 必须是大于零的页码。');
  }
  return value;
}

function toSlideSet(value, name) {
  if (value === undefined) return new Set();
  if (!Array.isArray(value) || value.some((item) => !Number.isInteger(item) || item < 1)) {
    throw new Error('配置项 ' + name + ' 必须是正整数页码数组。');
  }
  return new Set(value);
}

async function readConfig(configPath) {
  if (!configPath) {
    return {
      theme: { ...DEFAULT_THEME, colors: { ...DEFAULT_THEME.colors } },
      slides: { cover: 1, section: new Set(), code: new Set() },
    };
  }

  const resolved = await requireInput(configPath, '配置文件');
  let raw;
  try {
    raw = JSON.parse(await fs.readFile(resolved, 'utf8'));
  } catch (error) {
    throw new Error('无法解析配置文件 ' + resolved + '：' + error.message);
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('配置文件必须是 JSON 对象：' + resolved);
  }

  const inputTheme = raw.theme || {};
  const inputSlides = raw.slides || {};
  if (typeof inputTheme !== 'object' || Array.isArray(inputTheme)) {
    throw new Error('配置项 theme 必须是对象。');
  }
  if (typeof inputSlides !== 'object' || Array.isArray(inputSlides)) {
    throw new Error('配置项 slides 必须是对象。');
  }
  if (inputTheme.typeface !== undefined && (typeof inputTheme.typeface !== 'string' || inputTheme.typeface.trim() === '')) {
    throw new Error('配置项 theme.typeface 必须是非空字符串。');
  }
  if (inputTheme.colors !== undefined && (typeof inputTheme.colors !== 'object' || Array.isArray(inputTheme.colors))) {
    throw new Error('配置项 theme.colors 必须是对象。');
  }

  return {
    theme: {
      ...DEFAULT_THEME,
      ...inputTheme,
      colors: { ...DEFAULT_THEME.colors, ...(inputTheme.colors || {}) },
    },
    slides: {
      cover: toSlideNumber(inputSlides.cover, 'slides.cover', 1),
      section: toSlideSet(inputSlides.section, 'slides.section'),
      code: toSlideSet(inputSlides.code, 'slides.code'),
    },
  };
}

async function loadPresentation(filePath) {
  return PresentationFile.importPptx(await FileBlob.load(filePath));
}

async function inspectRecords(presentation) {
  const result = await presentation.inspect(INSPECT_OPTIONS);
  return parseNdjson(result.ndjson);
}

async function saveBlob(filePath, blob) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, new Uint8Array(await blob.arrayBuffer()));
}

async function writeJson(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

function applyCover(presentation, slide, records, titleRecord, theme) {
  const colors = theme.colors;
  slide.background.fill = 'linear(135deg, ' + colors.deep + ' 0%, ' + colors.deep2 + ' 100%)';
  if (!titleRecord) return;

  const title = presentation.resolve(titleRecord.id);
  setPosition(title, { left: 86, top: 214, width: 1035, height: 170 }, 'textbox');
  styleText(title, {
    typeface: theme.typeface,
    fontSize: 56,
    bold: true,
    color: colors.white,
    alignment: 'left',
    verticalAlignment: 'middle',
    wrap: 'none',
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  });

  const subtitleRecord = records
    .filter((record) => record.kind === 'textbox' && record.id !== titleRecord.id)
    .sort((left, right) => (left.bbox?.[1] || 0) - (right.bbox?.[1] || 0))[0];
  if (!subtitleRecord) return;
  const subtitle = presentation.resolve(subtitleRecord.id);
  setPosition(subtitle, { left: 90, top: 410, width: 780, height: 120 }, 'textbox');
  styleText(subtitle, {
    typeface: theme.typeface,
    fontSize: 23,
    bold: false,
    color: colors.mutedOnDark,
    alignment: 'left',
    verticalAlignment: 'top',
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  });
}

function applySection(presentation, slide, records, titleRecord, theme) {
  const colors = theme.colors;
  slide.background.fill = 'linear(135deg, ' + colors.deep + ' 0%, ' + colors.deep2 + ' 100%)';
  if (titleRecord) {
    const title = presentation.resolve(titleRecord.id);
    setPosition(title, { left: 82, top: 196, width: 890, height: 112 }, 'textbox');
    styleText(title, {
      typeface: theme.typeface,
      fontSize: 54,
      bold: true,
      color: colors.white,
      alignment: 'left',
      verticalAlignment: 'middle',
      wrap: 'none',
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
    });
  }

  const bodyRecord = records.find((record) => record.kind === 'textbox' && record.id !== titleRecord?.id);
  if (!bodyRecord) return;
  const body = presentation.resolve(bodyRecord.id);
  setPosition(body, { left: 86, top: 330, width: 780, height: 230 }, 'textbox');
  styleText(body, {
    typeface: theme.typeface,
    fontSize: 23,
    bold: false,
    color: colors.mutedOnDark,
    alignment: 'left',
    verticalAlignment: 'top',
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  });
}

function applyContent(presentation, slide, records, titleRecord, slideNumber, config) {
  const colors = config.theme.colors;
  const titleId = titleRecord?.id;
  slide.background.fill = colors.paper;
  if (titleRecord) {
    const title = presentation.resolve(titleRecord.id);
    setPosition(title, { left: 62, top: 28, width: 1156, height: 58 }, 'textbox');
    styleText(title, {
      typeface: config.theme.typeface,
      fontSize: titleSize(recordText(titleRecord)),
      bold: true,
      color: colors.ink,
      alignment: 'left',
      verticalAlignment: 'middle',
      wrap: 'none',
      insets: { top: 0, right: 0, bottom: 0, left: 0 },
    });
  }

  const content = records.filter((record) => visualRecord(record) && record.id !== titleId && Array.isArray(record.bbox));
  const contentBox = unionBox(content);
  const transform = contentBox
    ? transformFor(contentBox, { left: 64, top: 112, width: 1152, height: 542 })
    : null;
  let panelIndex = 0;
  const code = config.slides.code.has(slideNumber);

  for (const record of content) {
    const element = presentation.resolve(record.id);
    if (transform) setPosition(element, mappedPosition(record.bbox, transform), record.kind);

    if (record.kind === 'shape') {
      stylePanel(element, record, panelIndex, code, config.theme);
      panelIndex += 1;
      continue;
    }
    if (record.kind === 'image') {
      try {
        element.fit = 'contain';
        element.geometry = 'roundRect';
        element.borderRadius = 12;
      } catch {
        continue;
      }
      continue;
    }
    if (record.kind !== 'textbox') continue;

    const value = recordText(record);
    const name = String(record.name || '');
    const smallOrdinal = (record.bbox?.[2] || 100) < 90 && (record.bbox?.[3] || 100) < 90 && value.length <= 3;
    if (smallOrdinal || name.includes('椭圆')) {
      try {
        element.fill = colors.white;
        element.line = { style: 'solid', fill: colors.accent, width: 2 };
      } catch {
        continue;
      }
      styleText(element, {
        typeface: config.theme.typeface,
        fontSize: 19,
        bold: true,
        color: colors.accent,
        alignment: 'center',
        verticalAlignment: 'middle',
        wrap: 'none',
        insets: { top: 0, right: 0, bottom: 0, left: 0 },
      });
      continue;
    }

    const isCode = code && value.length > 70;
    const header = bodyHeader(record, value) && !isCode;
    styleText(element, {
      typeface: isCode ? 'Consolas' : config.theme.typeface,
      fontSize: header ? (value.length > 20 ? 19 : 21) : bodySize(value, record.bbox, isCode),
      bold: header,
      color: isCode ? colors.codeText : (header ? colors.deep2 : colors.ink2),
      alignment: record.bbox?.[2] < 220 && value.length < 40 ? 'center' : 'left',
      verticalAlignment: header ? 'middle' : 'top',
      wrap: 'square',
      insets: isCode
        ? { top: 14, right: 18, bottom: 14, left: 18 }
        : { top: 7, right: 9, bottom: 7, left: 9 },
    });
  }
}

async function renderReport(presentation, reportDir) {
  const slidesDir = path.join(reportDir, 'slides');
  const layoutsDir = path.join(reportDir, 'layouts');
  for (let index = 0; index < presentation.slides.count; index += 1) {
    const slide = presentation.slides.getItem(index);
    const stem = 'slide-' + String(index + 1).padStart(2, '0');
    await saveBlob(path.join(slidesDir, stem + '.png'), await presentation.export({
      slide,
      format: 'png',
      scale: 1,
    }));
    await fs.mkdir(layoutsDir, { recursive: true });
    await fs.writeFile(path.join(layoutsDir, stem + '.layout.json'), await slide.export({ format: 'layout' }), 'utf8');
  }
  await saveBlob(path.join(reportDir, 'montage.webp'), await presentation.export({
    format: 'webp',
    montage: {
      format: 'webp',
      columns: 5,
      slideWidth: 360,
      padding: 10,
      gap: 10,
      background: '#E8ECE8',
    },
    scale: 1,
  }));
}

async function visibleText(filePath) {
  const presentation = await loadPresentation(filePath);
  const records = await inspectRecords(presentation);
  return visibleTextDigest(records);
}

function perSlideMultiset(records) {
  const bySlide = new Map();
  for (const record of records) {
    if (!bySlide.has(record.slide)) bySlide.set(record.slide, []);
    bySlide.get(record.slide).push(record.text);
  }
  for (const values of bySlide.values()) values.sort((left, right) => left.localeCompare(right, 'zh-Hans'));
  return bySlide;
}

export async function inspectPresentation({ input, output, force = false }) {
  const source = await requireInput(input);
  const target = await prepareOutput(output, force);
  if (source === target) throw new Error('检查输出不能覆盖输入文件。');

  const presentation = await loadPresentation(source);
  const result = await presentation.inspect(INSPECT_OPTIONS);
  await fs.writeFile(target, result.ndjson, 'utf8');
  return {
    input: source,
    output: target,
    slides: presentation.slides.count,
  };
}

export async function redesignPresentation({ input, output, configPath, reportDir, force = false }) {
  const source = await requireInput(input);
  const target = await prepareOutput(output, force);
  if (source === target) throw new Error('重设计输出不能覆盖输入文件。');
  const config = await readConfig(configPath);
  const reports = reportDir ? await prepareReportDirectory(reportDir, force) : null;

  const presentation = await loadPresentation(source);
  try {
    presentation.theme.colorScheme = {
      name: 'Reusable Clinical Green',
      themeColors: {
        accent1: config.theme.colors.accent,
        accent2: config.theme.colors.mint,
        accent3: '#C7A45A',
        accent4: '#B85555',
        accent5: '#547A8A',
        accent6: '#729C78',
        bg1: config.theme.colors.paper,
        bg2: config.theme.colors.mint3,
        tx1: config.theme.colors.ink,
        tx2: config.theme.colors.ink2,
        dk1: '#000000',
        dk2: config.theme.colors.deep,
        lt1: config.theme.colors.white,
        lt2: config.theme.colors.mint,
        hlink: config.theme.colors.accent,
        folHlink: '#7E5687',
      },
    };
  } catch {
    // Imported themes may be immutable. The slide-level styling remains usable.
  }

  const beforeRecords = await inspectRecords(presentation);
  const beforeText = visibleTextDigest(beforeRecords);
  const bySlide = recordsBySlide(beforeRecords);

  for (let number = 1; number <= presentation.slides.count; number += 1) {
    const records = bySlide.get(number) || [];
    const slideRecord = records.find((record) => record.kind === 'slide');
    if (!slideRecord) continue;
    const slide = presentation.resolve(slideRecord.id);
    const titleRecord = findTitle(records, number);

    if (number === config.slides.cover) {
      applyCover(presentation, slide, records, titleRecord, config.theme);
    } else if (config.slides.section.has(number)) {
      applySection(presentation, slide, records, titleRecord, config.theme);
    } else {
      applyContent(presentation, slide, records, titleRecord, number, config);
    }
  }

  const afterRecords = await inspectRecords(presentation);
  const afterText = visibleTextDigest(afterRecords);
  const contentCheck = {
    beforeCount: beforeText.length,
    afterCount: afterText.length,
    exactVisibleTextMatch: JSON.stringify(beforeText) === JSON.stringify(afterText),
  };
  const result = {
    input: source,
    output: target,
    reportDir: reports,
    slides: presentation.slides.count,
    contentCheck,
  };

  if (reports) {
    await writeJson(path.join(reports, 'redesign-report.json'), result);
    await renderReport(presentation, reports);
  }
  if (!contentCheck.exactVisibleTextMatch) {
    throw new Error('重设计改变了可见文字；未写出 PPTX。请检查报告并修复后重试。');
  }

  const pptx = await PresentationFile.exportPptx(presentation);
  await pptx.save(target);
  return result;
}

export async function verifyPresentation({ source, output, report, force = false }) {
  const original = await requireInput(source, '源 PPTX');
  const redesigned = await requireInput(output, '输出 PPTX');
  const reportPath = report ? await prepareOutput(report, force) : null;

  const before = await visibleText(original);
  const after = await visibleText(redesigned);
  const left = perSlideMultiset(before);
  const right = perSlideMultiset(after);
  const slideCount = Math.max(
    0,
    ...left.keys(),
    ...right.keys(),
  );
  const slides = [];
  for (let number = 1; number <= slideCount; number += 1) {
    const sourceText = left.get(number) || [];
    const outputText = right.get(number) || [];
    slides.push({
      slide: number,
      exactTextMultisetMatch: JSON.stringify(sourceText) === JSON.stringify(outputText),
      sourceCount: sourceText.length,
      outputCount: outputText.length,
    });
  }
  const result = {
    source: original,
    output: redesigned,
    beforeCount: before.length,
    afterCount: after.length,
    allSlidesExactTextMatch: slides.every((item) => item.exactTextMultisetMatch),
    mismatches: slides.filter((item) => !item.exactTextMultisetMatch),
  };
  if (reportPath) await writeJson(reportPath, result);
  return result;
}
