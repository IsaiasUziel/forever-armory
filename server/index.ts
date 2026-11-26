import { createApp } from './app';

const port = Number(process.env.PORT || 3001);
createApp().listen(port, '127.0.0.1', () => {
  console.log(`Forever API ready at http://127.0.0.1:${port}`);
});
