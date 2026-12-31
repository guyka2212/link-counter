import { createApp } from './app.js';
import { openStore } from './store.js';

const port = Number(process.env.PORT ?? 3000);
const store = openStore(process.env.DB_PATH ?? 'data/links.db');
const server = createApp(store).listen(port, () => console.log(`http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => { store.close(); process.exit(0); });
    server.closeAllConnections();
  });
}
