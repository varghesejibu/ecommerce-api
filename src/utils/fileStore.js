const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { DATA_DIR, DATA_FILES } = require('../config/constants');

let storeLockQueue = Promise.resolve();

function getFilePath(fileName) {
  return path.join(DATA_DIR, fileName);
}

/**
 * Ensures the data directory and all required JSON collection files exist.
 */
async function ensureDataFiles() {
  await fsp.mkdir(DATA_DIR, { recursive: true });

  await Promise.all(
    Object.values(DATA_FILES).map(async (fileName) => {
      const filePath = getFilePath(fileName);
      try {
        await fsp.access(filePath, fs.constants.F_OK);
      } catch {
        await fsp.writeFile(filePath, JSON.stringify([], null, 2), 'utf8');
      }
    })
  );
}

/**
 * Reads and parses a JSON collection file asynchronously.
 */
async function readCollection(fileName) {
  await ensureDataFiles();
  const filePath = getFilePath(fileName);
  const raw = await fsp.readFile(filePath, 'utf8');
  if (!raw.trim()) {
    return [];
  }
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`Invalid JSON store format in ${fileName}: expected an array`);
  }
  return parsed;
}

/**
 * Writes a JSON collection atomically using a temporary file and rename.
 */
async function writeCollection(fileName, records) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const filePath = getFilePath(fileName);
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  const payload = JSON.stringify(records, null, 2);

  try {
    await fsp.writeFile(tempPath, payload, 'utf8');
    await fsp.rename(tempPath, filePath);
  } catch (err) {
    try {
      await fsp.unlink(tempPath);
    } catch {
      // Ignore cleanup failure when temp file was never created.
    }
    throw err;
  }
}

/**
 * Serializes mutating operations across JSON files to prevent lost updates
 * and inconsistent stock deductions under concurrent requests.
 */
function withStoreLock(operation) {
  const result = storeLockQueue.then(() => operation());
  // Keep queue chain alive even if an individual operation rejects.
  storeLockQueue = result.catch(() => {});
  return result;
}

module.exports = {
  ensureDataFiles,
  readCollection,
  writeCollection,
  withStoreLock
};
