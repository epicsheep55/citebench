import { createServer } from 'node:http';
import { bundle } from './build.mjs';

const port = Number(process.env.PORT ?? '8314');
if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
const html = Buffer.from(bundle());
const server = createServer((req, res) => {
  if (!['127.0.0.1:'+port, 'localhost:'+port].includes(req.headers.host) ||
      !['GET','HEAD'].includes(req.method) || !['/','/index.html'].includes(req.url)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, {
    'Content-Type':'text/html; charset=utf-8', 'Content-Length':html.length,
    'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer', 'X-Frame-Options':'DENY',
  });
  res.end(req.method === 'GET' ? html : undefined);
});
server.listen(port,'127.0.0.1',()=>console.log('Citebench ready at http://127.0.0.1:'+port+'/'));
