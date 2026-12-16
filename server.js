'use strict';

const http = require('node:http');

const port = Number(process.env.PORT || 8780);
const hosted = process.env.PUBLIC_ORIGIN?.startsWith('https:');
const startupWaitMs = 8000;
const maxWaitingRequests = 64;
const waiting = new Set();
let application;

function unavailable(response) {
  response.writeHead(503, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'Retry-After': '5'
  });
  response.end('The website is temporarily unavailable. Please try again shortly.');
}

const server = http.createServer((request, response) => {
  if (application) return application(request, response);
  if (waiting.size >= maxWaitingRequests) return unavailable(response);

  // Keep the hosting launcher listening while the application and database start.
  function cleanup() {
    waiting.delete(resume);
    clearTimeout(timer);
    response.removeListener('close', cleanup);
  }
  function resume() {
    cleanup();
    if (response.destroyed) return;
    if (application) return application(request, response);
    unavailable(response);
  }
  const timer = setTimeout(resume, startupWaitMs);
  response.once('close', cleanup);
  waiting.add(resume);
});

server.listen(port, hosted ? '0.0.0.0' : '127.0.0.1');
import('./app.mjs').then(({ default: app }) => {
  application = app;
  for (const resume of waiting) resume();
  console.log('Website editor ready on port ' + port);
}).catch(error => {
  console.error('Website startup failed:', error.code || error.message);
  for (const resume of waiting) resume();
  server.close(() => process.exit(1));
});

module.exports = server;
