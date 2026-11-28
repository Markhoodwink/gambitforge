import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 3003;
const HOST = process.env.HOST || '127.0.0.1';

const { app, store } = createApp();

store
  .read()
  .then((db) => {
    app.listen(PORT, HOST, () => {
      console.log(
        `[gambitforge-server] Listening on http://${HOST}:${PORT} (users=${
          Object.keys(db.users).length
        })`
      );
    });
  })
  .catch((err) => {
    console.error('[gambitforge-server] Failed to initialize store:', err);
    process.exit(1);
  });
