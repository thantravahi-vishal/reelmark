const CLOUD = ''; // the address of the Cloudflare server, such as https://reelmark.name.workers.dev/ . Empty: everything still runs on the Google script below.
const HOME = 'https://script.google.com/macros/s/AKfycbzXmyoLJVF5zstCdJE3tad_yR6LWRJEGPlELGMAIRJVQG1lr5qukfmWS8rJha3PBgCr/exec'; // the Google script that kept accounts and shared lists first. Neither address is a secret: they open no library without a password.
const SERVER = CLOUD || HOME;
