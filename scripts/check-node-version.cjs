#!/usr/bin/env node

const requiredMajor = 18;
const current = process.versions.node || "0.0.0";
const major = Number(current.split(".")[0] || 0);

if (major < requiredMajor) {
  console.error("");
  console.error("ERROR: Unsupported Node.js version.");
  console.error(`Current: ${current}`);
  console.error(`Required: >= ${requiredMajor}.0.0`);
  console.error("");
  console.error("Please install Node.js 18+ (recommended: 20 LTS), then reinstall dependencies:");
  console.error("  1) Remove node_modules and package-lock.json");
  console.error("  2) npm install");
  console.error("  3) npm run build");
  console.error("");
  process.exit(1);
}
