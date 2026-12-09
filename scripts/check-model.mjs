import fs from "node:fs";
import path from "node:path";

const modelConfigPath = path.resolve(process.cwd(), "src", "lib", "tasmee3", "model-config.ts");
const modelConfig = fs.readFileSync(modelConfigPath, "utf8");
const defaultModelMatch = modelConfig.match(/process\.env\.NEXT_PUBLIC_TASMEE3_MODEL_ID\?\.trim\(\)\s*\|\|\s*"([^"]+)"/);
if (!defaultModelMatch) {
  console.error(`Could not read the default MODEL_ID from ${modelConfigPath}`);
  process.exit(1);
}

const modelId = process.env.NEXT_PUBLIC_TASMEE3_MODEL_ID?.trim()
  || readModelId()
  || defaultModelMatch[1];

const requiredFiles = [
  "tokenizer.json",
  "config.json",
  "preprocessor_config.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
];

function readModelId() {
  for (const filename of [".env.local", ".env", ".env.production.local", ".env.production"]) {
    const filepath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filepath)) continue;
    const contents = fs.readFileSync(filepath, "utf8");
    const match = contents.match(/^\s*(?:export\s+)?NEXT_PUBLIC_TASMEE3_MODEL_ID\s*=\s*(.*?)\s*$/m);
    if (match) return match[1].replace(/^(["'])(.*)\1$/, "$2").trim();
  }
  return "";
}

const missing = [];
for (const filename of requiredFiles) {
  const url = `https://huggingface.co/${modelId}/resolve/main/${filename}`;
  let response;
  try {
    response = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(30000) });
  } catch (error) {
    console.error(`Model check could not reach ${url}: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
    continue;
  }
  if (!response.ok) {
    missing.push(`${filename} (HTTP ${response.status})`);
  } else {
    console.log(`Model file found: ${filename}`);
  }
}

if (missing.length) {
  console.error(`\nModel "${modelId}" is not a complete Transformers.js quantized Whisper export.`);
  for (const filename of missing) console.error(`  Missing: ${filename}`);
  console.error("Set NEXT_PUBLIC_TASMEE3_MODEL_ID to a repository containing all required files.");
  process.exitCode = 1;
} else {
  console.log(`\nModel "${modelId}" passed the required-file check.`);
}
