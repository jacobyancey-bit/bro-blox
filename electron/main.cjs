const { app, BrowserWindow, Menu } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// Force full GPU hardware acceleration & uncapped frame pacing (great for RX 6700 XT + 1440p/240Hz!)
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('disable-gpu-driver-bug-workarounds');
app.commandLine.appendSwitch('enable-webgl');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.obj': 'text/plain; charset=utf-8',
  '.mtl': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
};

/**
 * Serves the built `dist/` folder on a fixed local loopback origin (`127.0.0.1:41731` fallback random)
 * so all `/packs/*`, `/terrain/*`, localStorage, and IndexedDB saves persist reliably across launches!
 */
function startStaticDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      let relPath = decodeURIComponent(reqUrl.pathname);

      // Dynamic backend MP3 discovery endpoint (scans dist/music/ for .mp3/.wav/.ogg/.m4a)
      if (relPath === '/api/music/list') {
        const musicDir = path.join(distDir, 'music');
        const audioExts = new Set(['.mp3', '.wav', '.ogg', '.m4a']);
        let files = [];
        try {
          if (fs.existsSync(musicDir)) {
            files = fs
              .readdirSync(musicDir)
              .filter((f) => audioExts.has(path.extname(f).toLowerCase()))
              .map((filename) => {
                const stat = fs.statSync(path.join(musicDir, filename));
                return {
                  filename,
                  url: `/music/${encodeURIComponent(filename)}`,
                  sizeBytes: stat.size,
                };
              });
          }
        } catch {
          files = [];
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
        res.end(JSON.stringify({ files }));
        return;
      }

      if (relPath === '/' || !relPath) relPath = '/index.html';

      // Prevent path traversal outside distDir
      const safePath = path.normalize(path.join(distDir, relPath));
      if (!safePath.startsWith(distDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      fs.stat(safePath, (err, stat) => {
        const target = !err && stat.isFile() ? safePath : path.join(distDir, 'index.html');
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
        });
        fs.createReadStream(target).pipe(res);
      });
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        server.listen(0, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ server, url: `http://127.0.0.1:${addr.port}` });
        });
      } else {
        reject(err);
      }
    });

    // Prefer a stable port so localStorage & IndexedDB stay on the exact same origin every launch!
    server.listen(41731, '127.0.0.1', () => {
      resolve({ server, url: 'http://127.0.0.1:41731' });
    });
  });
}

let mainWindow = null;
let staticServer = null;

async function createWindow() {
  Menu.setApplicationMenu(null);

  const devUrl = process.env.HB_DESKTOP_DEV_URL;
  let startUrl = devUrl;

  if (!startUrl) {
    const distDir = path.join(__dirname, '..', 'dist');
    const started = await startStaticDistServer(distDir);
    staticServer = started.server;
    startUrl = started.url;
  }

  mainWindow = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1024,
    minHeight: 680,
    title: 'Hearth & Beam',
    backgroundColor: '#141d30',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.maximize();
  await mainWindow.loadURL(startUrl);

  // F11 fullscreen toggle & Ctrl+Shift+I DevTools shortcut
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    } else if (input.control && input.shift && input.key.toLowerCase() === 'i') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (staticServer) {
    try {
      staticServer.close();
    } catch {
      // ignore
    }
  }
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});
