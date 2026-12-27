const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { LOGS_DIR } = require('../config/constants');

const ACCESS_LOG_FILE = path.join(LOGS_DIR, 'requests.log');

function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  const parsedUrl = new URL(req.originalUrl, `http://${req.headers.host || 'localhost'}`);
  const queryParams = Object.fromEntries(parsedUrl.searchParams.entries());

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const timestamp = new Date().toISOString();
    const queryNote =
      Object.keys(queryParams).length > 0 ? ` query=${JSON.stringify(queryParams)}` : '';
    const logLine = `[${timestamp}] ${req.method} ${parsedUrl.pathname} ${res.statusCode} ${durationMs.toFixed(2)}ms${queryNote}`;

    console.log(logLine);

    fs.mkdir(LOGS_DIR, { recursive: true }, (dirErr) => {
      if (dirErr) return;
      fs.appendFile(ACCESS_LOG_FILE, `${logLine}\n`, 'utf8', () => {});
    });
  });

  next();
}

module.exports = requestLogger;
