/* Reads a file of the built site as it was before the move to Cloudflare, for the tests that play the Google script. */
const fs = require('fs');
module.exports = f => f.endsWith('config.js') ? fs.readFileSync(f, 'utf8').replace(/const CLOUD = '[^']*'/, "const CLOUD = ''") : fs.readFileSync(f);
