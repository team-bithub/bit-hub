// Vercel Function for every /api/* request (vercel.json rewrites them here).
// The code lives in server/src/serverless.ts; `npm run build` compiles it to server/dist first.
export { default } from '../server/dist/serverless.js';
