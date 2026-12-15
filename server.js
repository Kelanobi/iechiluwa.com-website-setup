'use strict';

const http = require('node:http');

const port = Number(process.env.PORT || 8780);
const hosted = process.env.PUBLIC_ORIGIN?.startsWith('https://');
let application;

const server = http.createServer((request, response) => {
  if (application) {
    application(request, response);
    return;
  }
  response.writeHead(503, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'Retry-After': '5'
  });
  response.end('The website is starting. Please try again shortly.');
});

server.listen(port, hosted ? '0.0.0.0' : '127.0.0.1');
import('./app.mjs').then(({ default: app }) => {
  application = app;
  console.log('Website editor ready on port ' + port);
}).catch(error => {
  console.error('Website startup failed:', error.code || error.message);
  server.close(() => process.exit(1));
});

module.exports = server;
