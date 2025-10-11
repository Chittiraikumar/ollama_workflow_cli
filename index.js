#!/usr/bin/env node
import path from 'path';
import { readFile, writeFile, mkdir } from 'fs/promises';
import inquirer from 'inquirer';
import ora from 'ora';
import { v4 as uuidv4 } from 'uuid';

import { fileExists } from './utils/fileUtils.js';
import { callOllama } from './utils/ollamaApi.js';

const DEFAULT_MODEL = 'llama3';
const FALLBACK_MODEL = 'llama3';

const TASKS = [
  { name: 'Create Test Case', value: 'TestCase' },
  { name: 'Test Scenario', value: 'TestScenario' },
  { name: 'Use Case', value: 'UseCase' },
  { name: 'QA Signoff', value: 'QASignoff' },
  { name: 'Test Plan', value: 'TestPlan' },
  { name: 'Bug Analysis', value: 'BugAnalysis' },
  { name: 'Automation Snippet', value: 'AutomationSnippet' }
];

// Map task to output extension
const EXT_MAP = {
  TestCase: '.txt',
  TestScenario: '.txt',
  UseCase: '.txt',
  QASignoff: '.doc',
  TestPlan: '.doc',
  BugAnalysis: '.doc',
  AutomationSnippet: '.json'
};

// Extract JSON loosely from response
function extractJson(text) {
  const jsonMatch = text.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  if (!jsonMatch) return null;
  const candidate = jsonMatch[0];
  try {
    return JSON.parse(candidate);
  } catch {
    const cleaned = candidate.replace(/,(\s*[}\]])/g, '$1');
    return JSON.parse(cleaned);
  }
}

// Pretty print typical test output from JSON for .txt files
function prettyTestOutput(obj) {
  let txt = '';
  if (obj.summary) txt += `Summary: ${obj.summary}\n\n`;
  if (Array.isArray(obj.bdd)) {
    for (const s of obj.bdd) {
      txt += `Scenario: ${s.title}\n`;
      if (s.tags) txt += `Tags: ${s.tags.join(', ')}\n`;
      txt += `  Given ${s.given}\n  When ${s.when}\n  Then ${s.then}\n\n`;
    }
  }
  if (obj.docs) txt += `Notes: ${obj.docs}\n`;
  return txt || JSON.stringify(obj, null, 2);
}

async function loadPrompt(taskType, inputText) {
  const promptPath = path.join('prompts', taskType, 'prompt.txt');
  let promptTemplate = await readFile(promptPath, 'utf8');
  return promptTemplate.replace('{{INPUT}}', inputText);
}

async function loadOutputFormatter(taskType) {
  try {
    const mod = await import(path.resolve('prompts', taskType, 'outputFormat.js'));
    return mod.formatOutput;
  } catch {
    // Default formatter returns raw or pretty text for JSON
    return (rawResponse, jsonWanted) => {
      if (jsonWanted) {
        try {
          const parsed = typeof rawResponse === 'string' ? JSON.parse(rawResponse) : rawResponse;
          return JSON.stringify(parsed, null, 2);
        } catch {
          return rawResponse;
        }
      } else {
        try {
          const maybeJson = extractJson(rawResponse);
          if (maybeJson && typeof maybeJson === 'object') {
            return prettyTestOutput(maybeJson);
          }
          return rawResponse;
        } catch {
          return rawResponse;
        }
      }
    };
  }
}

async function main() {
  console.log('\n--- Ollama QA Workflow CLI ---\n');

  // Select Task
  const { taskType } = await inquirer.prompt([
    {
      type: 'list',
      name: 'taskType',
      message: 'Select the QA task to perform:',
      choices: TASKS
    }
  ]);

  // Input file path
  const { inputPath } = await inquirer.prompt([
    {
      type: 'input',
      name: 'inputPath',
      message: 'Enter path to input file (txt or json):',
      default: 'input.txt'
    }
  ]);

  if (!await fileExists(inputPath)) {
    console.error(`\nERROR: input file not found: ${inputPath}\n`);
    process.exit(1);
  }

  // JSON output prompt (forced true if AutomationSnippet)
  let jsonWanted = false;
  if (taskType === 'AutomationSnippet') {
    jsonWanted = true;
  } else {
    const { asJson } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'asJson',
        message: 'Do you want JSON format output?',
        default: false
      }
    ]);
    jsonWanted = asJson;
  }

  // Model selection
  const { modelChoice } = await inquirer.prompt([
    {
      type: 'input',
      name: 'modelChoice',
      message: 'Model to use:',
      default: DEFAULT_MODEL
    }
  ]);

  // Read input file content
  const rawInput = await readFile(inputPath, 'utf8');

  // Load prompt based on task
  const promptBody = await loadPrompt(taskType, rawInput);

  // Spinner for UX
  const spinner = ora('Connecting to Ollama backend & generating...').start();

  // Call Ollama API with fallback logic
  let rawResponse;
  try {
    rawResponse = await callOllama(modelChoice, promptBody);
    spinner.succeed('Response received from Ollama.');
  } catch (err) {
    const body = (err.body || '').toLowerCase();
    if (body.includes('memory') || body.includes('layout') || err.message.includes('500')) {
      spinner.warn('Model error. Trying fallback model...');
      rawResponse = await callOllama(FALLBACK_MODEL, promptBody);
      spinner.succeed('Fallback response received.');
    } else {
      spinner.fail('Backend error: ' + (err.message || err));
      process.exit(1);
    }
  }

  // Load output formatter for task
  const formatOutput = await loadOutputFormatter(taskType);

  // Format output
  const toSave = formatOutput(rawResponse, jsonWanted);

  // Prepare output directory and file
  const outputExt = EXT_MAP[taskType] || '.txt';
  const inputDir = path.dirname(inputPath);
  const outputDir = path.join(inputDir, 'output');
  await mkdir(outputDir, { recursive: true });

  const uniqueId = uuidv4().slice(0, 8);
  const outputFilename = `${taskType.toLowerCase()}_${uniqueId}${outputExt}`;
  const outputPath = path.join(outputDir, outputFilename);

  // Save output file
  await writeFile(outputPath, toSave, 'utf8');

  console.log(`\nOutput saved to: ${outputPath}\n`);
}

main();
