#!/usr/bin/env node

import { inspectPresentation, redesignPresentation, verifyPresentation } from '../src/tool.mjs';

const HELP = [
  'ppt-redesign <command> [options]',
  '',
  'Commands:',
  '  inspect   Export an artifact-tool inspection as NDJSON.',
  '  redesign  Restyle a deck without changing visible text.',
  '  verify    Compare visible text in a source and output deck.',
  '',
  'Examples:',
  '  ppt-redesign inspect --input source.pptx --output inspect.ndjson',
  '  ppt-redesign redesign --input source.pptx --output redesigned.pptx --config theme.json --report-dir report',
  '  ppt-redesign verify --source source.pptx --output redesigned.pptx --report verify.json',
  '',
  'Use --force only when replacing an existing output or report file.',
].join('\n');

function fail(message) {
  throw new Error(message + '\n\n' + HELP);
}

function parseArguments(values) {
  const flags = { force: false, help: false };
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (value === '--force') {
      flags.force = true;
      continue;
    }
    if (value === '--help' || value === '-h') {
      flags.help = true;
      continue;
    }
    if (!value.startsWith('--')) fail('Unknown argument: ' + value);
    const name = value.slice(2);
    const next = values[index + 1];
    if (!next || next.startsWith('--')) fail('Missing value for --' + name);
    flags[name] = next;
    index += 1;
  }
  return flags;
}

function requireValue(flags, name) {
  if (!flags[name]) fail('Missing --' + name);
  return flags[name];
}

async function main(argv) {
  const [command, ...values] = argv;
  if (!command || command === '--help' || command === '-h') {
    console.log(HELP);
    return;
  }

  const flags = parseArguments(values);
  if (flags.help) {
    console.log(HELP);
    return;
  }

  if (command === 'inspect') {
    const result = await inspectPresentation({
      input: requireValue(flags, 'input'),
      output: requireValue(flags, 'output'),
      force: flags.force,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === 'redesign') {
    const result = await redesignPresentation({
      input: requireValue(flags, 'input'),
      output: requireValue(flags, 'output'),
      configPath: flags.config,
      reportDir: flags['report-dir'],
      force: flags.force,
    });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === 'verify') {
    const result = await verifyPresentation({
      source: requireValue(flags, 'source'),
      output: requireValue(flags, 'output'),
      report: flags.report,
      force: flags.force,
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.allSlidesExactTextMatch) process.exitCode = 1;
    return;
  }

  fail('Unknown command: ' + command);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
