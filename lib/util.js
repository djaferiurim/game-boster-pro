'use strict';

const { exec } = require('child_process');

/**
 * Run a PowerShell command and resolve with stdout (trimmed).
 * All commands are static/whitelisted from our own code — never built from
 * untrusted user input — to avoid command injection.
 */
function ps(command) {
  return new Promise((resolve, reject) => {
    exec(
      command,
      { shell: 'powershell.exe', windowsHide: true, maxBuffer: 1024 * 1024 * 10 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr || error.message));
          return;
        }
        resolve((stdout || '').trim());
      }
    );
  });
}

/** Safely parse JSON returned by PowerShell, tolerating empty output. */
function parseJson(text, fallback) {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

/** Normalize PowerShell ConvertTo-Json output (single object vs array). */
function asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

module.exports = { ps, parseJson, asArray };
