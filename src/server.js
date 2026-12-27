const http = require('http');
const os = require('os');
const app = require('./app');
const { PORT, DATA_DIR } = require('./config/constants');
const { ensureDataFiles } = require('./utils/fileStore');
const { registerEventListeners } = require('./events/listeners');

async function startServer() {
  try {
    await ensureDataFiles();
    registerEventListeners();

    const server = http.createServer(app);

    server.listen(PORT, () => {
      console.log('====================================================');
      console.log(' E-Commerce Order & Inventory Management API');
      console.log(` Server   : http://localhost:${PORT}`);
      console.log(` Health   : http://localhost:${PORT}/api/health`);
      console.log(` Data Dir : ${DATA_DIR}`);
      console.log(` Node.js  : ${process.version} (${os.platform()}/${os.arch()})`);
      console.log('====================================================');
    });

    const shutdown = (signal) => {
      console.log(`\nReceived ${signal}. Shutting down gracefully...`);
      server.close(() => {
        console.log('HTTP server closed.');
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
