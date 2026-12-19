import { startServer } from './server';
const server = startServer({
  port: Number(process.env.PORT || 8523),
  host: process.env.HOST || '127.0.0.1',
});
server.ready.then((port) =>
  console.log('七王五二三 http://' + (process.env.HOST || '127.0.0.1') + ':' + port),
);
