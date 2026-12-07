import { defineConfig } from 'vite';

// Content Security Policy: only this site's own scripts, styles, fonts and images.
// The same policy is sent as a header by public/.htaccess on Hostinger; the copy below is
// written into the built index.html too, so the page stays locked down even if the host
// drops the header. (frame-ancestors only works as a header, so it lives in .htaccess.)
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  'upgrade-insecure-requests',
].join('; ');

// Build only: the dev server needs its own live-reload scripts.
const cspMeta = {
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: (html) => html.replace(/<meta charset="UTF-8" \/>/, `$&
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
};

export default defineConfig({
  // Relative URLs, so the build works from public_html or any sub-folder on Hostinger.
  base: './',
  plugins: [cspMeta],
  build: {
    sourcemap: false, // never ship source maps
    assetsInlineLimit: 0, // emit every font/image as a file, so the CSP needs no data: fonts
    chunkSizeWarningLimit: 900, // three.js is one ~680 kB chunk by design
  },
});
