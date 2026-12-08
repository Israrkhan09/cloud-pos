const { app, BrowserWindow, Menu, ipcMain } = require('electron');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');

// Windows Taskbar & Shortcut Identity: sets consistent green V icon on taskbar
if (process.platform === 'win32') {
    app.setAppUserModelId('com.vegetablepos.desktop');
}

let mainWindow = null;
let splashWindow = null;
let phpProcess = null;
let PORT = 8000;
const HOST = '127.0.0.1';
let START_URL = `http://${HOST}:${PORT}/amroza`;

// Locate application icon reliably across packaged and development modes
function getAppIconPath() {
    const isWindows = process.platform === 'win32';
    const iconFile = isWindows ? 'icon-256.ico' : 'icon-512.png';
    const candidates = [
        path.join(__dirname, '..', 'public', iconFile),
        path.join(process.resourcesPath, 'app', 'public', iconFile),
        path.join(process.resourcesPath, 'public', iconFile),
    ];
    for (const cand of candidates) {
        if (fs.existsSync(cand)) return cand;
    }
    return undefined;
}

// Persistent Desktop Crash Logging
function logDesktopCrash(err, context = 'Fatal') {
    try {
        const userDataDir = app.getPath('userData');
        const logsDir = path.join(userDataDir, 'logs');
        if (!fs.existsSync(logsDir)) {
            fs.mkdirSync(logsDir, { recursive: true });
        }
        const crashLogFile = path.join(logsDir, 'desktop-crash.log');
        const timestamp = new Date().toISOString();
        const msg = err && err.stack ? err.stack : (err && err.message ? err.message : String(err));
        fs.appendFileSync(crashLogFile, `[${timestamp}] [${context}] ${msg}\n\n`, 'utf8');
        console.error(`[Vegetable POS Desktop Crash] [${context}]`, msg);
    } catch (e) {
        console.error('Failed to write crash log:', e);
    }
}

process.on('uncaughtException', (err) => {
    logDesktopCrash(err, 'uncaughtException');
});

process.on('unhandledRejection', (reason) => {
    logDesktopCrash(reason, 'unhandledRejection');
});

// Locate Mozilla CA certificate bundle
function getCaCertPath() {
    const isWindows = process.platform === 'win32';
    if (app.isPackaged) {
        if (isWindows) {
            const packagedWinCert = path.join(process.resourcesPath, 'php-win', 'cacert.pem');
            if (fs.existsSync(packagedWinCert)) return packagedWinCert;
        }
        const packagedRootCert = path.join(process.resourcesPath, 'cacert.pem');
        if (fs.existsSync(packagedRootCert)) return packagedRootCert;
    }

    if (isWindows) {
        const localWinCert = path.join(__dirname, '..', 'php-win', 'cacert.pem');
        if (fs.existsSync(localWinCert)) return localWinCert;
    }
    const localRootCert = path.join(__dirname, '..', 'cacert.pem');
    if (fs.existsSync(localRootCert)) return localRootCert;

    return null;
}

// Check if a specific TCP port is completely free to bind
function isPortAvailable(port, host = '127.0.0.1') {
    return new Promise((resolve) => {
        const srv = net.createServer();
        srv.once('error', () => resolve(false));
        srv.once('listening', () => {
            srv.close(() => resolve(true));
        });
        srv.listen(port, host);
    });
}

// Check if a running server on port responds to HTTP requests (uses zero-overhead /__pos_ping in server.php)
function checkServerOnPort(port, timeoutMs = 1500) {
    return new Promise((resolve) => {
        const req = http.get(`http://${HOST}:${port}/__pos_ping`, (res) => {
            res.resume();
            resolve(res.statusCode === 200);
        });
        req.on('error', () => resolve(false));
        req.setTimeout(timeoutMs, () => {
            req.destroy();
            resolve(false);
        });
    });
}

// Dynamically resolve working port to prevent "port 8000 already in use" crashes
async function resolveWorkingPort(preferredPort = 8000) {
    // 1. Is preferred port free?
    if (await isPortAvailable(preferredPort)) {
        return preferredPort;
    }

    // 2. Is preferred port already running our healthy POS server?
    const isLive = await checkServerOnPort(preferredPort, 800);
    if (isLive) {
        console.log(`[Vegetable POS Desktop] Reusing active server on port ${preferredPort}`);
        return preferredPort;
    }

    // 3. Port is occupied by another process; find next available free port between 8001 and 8080
    for (let p = 8001; p <= 8080; p++) {
        if (await isPortAvailable(p)) {
            console.log(`[Vegetable POS Desktop] Dynamically selected free port: ${p}`);
            return p;
        }
    }

    return preferredPort;
}

// Check if active server on PORT responds
function checkServer(timeoutMs = 1000) {
    return checkServerOnPort(PORT, timeoutMs);
}

// Find PHP executable (Windows portable PHP, macOS Homebrew/System PHP, local, etc.)
function getPhpBinaryInfo() {
    const isWindows = process.platform === 'win32';
    const isMac = process.platform === 'darwin';

    // 1. Packaged production location (process.resourcesPath)
    if (app.isPackaged) {
        if (isWindows) {
            const packagedPhp = path.join(process.resourcesPath, 'php-win', 'php.exe');
            const packagedIni = path.join(process.resourcesPath, 'php-win', 'php.ini');
            if (fs.existsSync(packagedPhp)) {
                return { binary: packagedPhp, ini: packagedIni };
            }
        } else if (isMac) {
            // Check bundled macOS PHP first (supports both bin/php and php)
            const macCandidates = [
                path.join(process.resourcesPath, 'php-mac', 'bin', 'php'),
                path.join(process.resourcesPath, 'php-mac', 'php'),
            ];
            for (const cand of macCandidates) {
                if (fs.existsSync(cand)) {
                    try {
                        fs.chmodSync(cand, 0o755);
                    } catch (e) {
                        // ignore
                    }
                    const ini = path.join(path.dirname(cand), '..', 'etc', 'php.ini');
                    return { binary: cand, ini: fs.existsSync(ini) ? ini : null };
                }
            }

            // Check standard macOS Homebrew / system paths
            const sysCandidates = [
                '/opt/homebrew/bin/php',          // Apple Silicon (M1/M2/M3/M4)
                '/usr/local/bin/php',             // Intel Mac Homebrew
                '/usr/bin/php',                   // macOS built-in PHP
                '/opt/local/bin/php',             // MacPorts
                '/Applications/MAMP/bin/php/php8.2.0/bin/php',
                '/Applications/XAMPP/xamppfiles/bin/php'
            ];
            for (const cand of sysCandidates) {
                if (fs.existsSync(cand)) {
                    return { binary: cand, ini: null };
                }
            }
        }
    }

    // 2. Local development portable PHP (Windows)
    if (isWindows) {
        const localPhp = path.join(__dirname, '..', 'php-win', 'php.exe');
        const localIni = path.join(__dirname, '..', 'php-win', 'php.ini');
        if (fs.existsSync(localPhp)) {
            return { binary: localPhp, ini: localIni };
        }

        // 3. XAMPP fallback (Windows)
        const xamppPhp = 'C:\\xampp\\php\\php.exe';
        if (fs.existsSync(xamppPhp)) {
            return { binary: xamppPhp, ini: null };
        }
    } else if (isMac) {
        const macCandidates = [
            path.join(__dirname, '..', 'php-mac', 'bin', 'php'),
            path.join(__dirname, '..', 'php-mac', 'php'),
            '/opt/homebrew/bin/php',
            '/usr/local/bin/php',
            '/usr/bin/php',
            '/Applications/XAMPP/xamppfiles/bin/php'
        ];
        for (const cand of macCandidates) {
            if (fs.existsSync(cand)) {
                return { binary: cand, ini: null };
            }
        }
    }

    // 4. System PATH
    return { binary: 'php', ini: null };
}

function getAppRoot() {
    if (app.isPackaged) {
        // In electron-builder, extraResources or unpacked app directory
        const unpackedApp = path.join(process.resourcesPath, 'app');
        if (fs.existsSync(unpackedApp)) {
            return unpackedApp;
        }
        return process.resourcesPath;
    }
    return path.join(__dirname, '..');
}

function getMigrationsFingerprint(appRoot) {
    try {
        const migDir = path.join(appRoot, 'database', 'migrations');
        if (!fs.existsSync(migDir)) return '';
        const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.php')).sort();
        return crypto.createHash('md5').update(files.join('|')).digest('hex');
    } catch {
        return '';
    }
}

function getPhpExtDir(phpInfo) {
    try {
        if (!phpInfo || !phpInfo.binary) return null;
        const extDir = path.join(path.dirname(phpInfo.binary), 'ext');
        return fs.existsSync(extDir) ? extDir : null;
    } catch {
        return null;
    }
}

async function runStartupMigrations(phpInfo, appRoot, sharedEnv, caCertPath, dbPath, storagePath) {
    try {
        const fingerprint = getMigrationsFingerprint(appRoot);
        const stampFile = path.join(storagePath, 'app', 'migrations_stamp.json');

        // Fast-path: Skip expensive PHP CLI migration boot when DB exists and migration set is unchanged
        if (fingerprint && fs.existsSync(dbPath) && fs.statSync(dbPath).size > 0 && fs.existsSync(stampFile)) {
            try {
                const stamp = JSON.parse(fs.readFileSync(stampFile, 'utf8'));
                if (stamp && stamp.fingerprint === fingerprint && stamp.dbPath === dbPath) {
                    console.log('[Vegetable POS Desktop] Migrations already up to date (fast startup).');
                    return;
                }
            } catch {}
        }

        const migrateArgs = [];
        if (phpInfo.ini && fs.existsSync(phpInfo.ini)) {
            migrateArgs.push('-c', phpInfo.ini);
        }
        const extDir = getPhpExtDir(phpInfo);
        if (extDir) {
            migrateArgs.push('-d', `extension_dir=${extDir}`);
        }
        if (caCertPath) {
            migrateArgs.push('-d', `curl.cainfo=${caCertPath}`, '-d', `openssl.cafile=${caCertPath}`);
        }
        migrateArgs.push('artisan', 'migrate', '--force');
        console.log('[Vegetable POS Desktop] Running startup database migrations (async)...');

        await new Promise((resolve) => {
            let stderrBuf = '';
            const child = spawn(phpInfo.binary, migrateArgs, {
                cwd: appRoot,
                windowsHide: true,
                shell: false,
                env: sharedEnv,
                stdio: ['ignore', 'ignore', 'pipe'],
            });
            const killTimer = setTimeout(() => {
                try { child.kill(); } catch {}
                resolve();
            }, 20000);

            if (child.stderr) {
                child.stderr.on('data', (d) => { stderrBuf += d.toString(); });
            }
            child.on('error', (err) => {
                clearTimeout(killTimer);
                console.error('[Vegetable POS Desktop] Startup migration process error:', err);
                resolve();
            });
            child.on('close', (code) => {
                clearTimeout(killTimer);
                if (code !== 0) {
                    console.error('[Vegetable POS Desktop] Startup migration failed with exit code ' + code + ':', stderrBuf);
                } else {
                    console.log('[Vegetable POS Desktop] Startup database migrations completed successfully (code 0).');
                    if (fingerprint) {
                        try {
                            const dir = path.dirname(stampFile);
                            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                            fs.writeFileSync(stampFile, JSON.stringify({ fingerprint, dbPath, updatedAt: new Date().toISOString() }), 'utf8');
                        } catch {}
                    }
                }
                resolve();
            });
        });
    } catch (migErr) {
        console.warn('[Vegetable POS Desktop] Startup migration warning:', migErr);
    }
}

// Start PHP artisan serve silently
async function ensureServerRunning() {
    console.log('[Vegetable POS Desktop] Initializing local environment and database...');
    const phpInfo = getPhpBinaryInfo();
    const appRoot = getAppRoot();
    const isMac = process.platform === 'darwin';

    console.log('[Vegetable POS Desktop] Using PHP binary:', phpInfo.binary);
    console.log('[Vegetable POS Desktop] App root directory:', appRoot);

    // Ensure database path & writable storage permissions (AppData / userData)
    let dbPath = path.join(appRoot, 'database', 'database.sqlite');
    let storagePath = path.join(appRoot, 'storage');
    let seededFreshDb = false;

    if (app.isPackaged) {
        const userDataDir = app.getPath('userData');
        if (!fs.existsSync(userDataDir)) {
            fs.mkdirSync(userDataDir, { recursive: true });
        }

        // 1. Database in writable AppData / userData (or custom realtime path via db-path.json)
        let customDbPath = null;
        try {
            const dbPathConfig = path.join(userDataDir, 'db-path.json');
            if (fs.existsSync(dbPathConfig)) {
                const parsed = JSON.parse(fs.readFileSync(dbPathConfig, 'utf8'));
                if (parsed && typeof parsed.dbPath === 'string' && fs.existsSync(parsed.dbPath)) {
                    customDbPath = parsed.dbPath;
                }
            }
        } catch (e) {}

        if (customDbPath) {
            dbPath = customDbPath;
            console.log('[Vegetable POS Desktop] Using configured realtime database path:', dbPath);
        } else {
            const userDbPath = path.join(userDataDir, 'database.sqlite');
            if (!fs.existsSync(userDbPath) && fs.existsSync(dbPath)) {
                try {
                    fs.copyFileSync(dbPath, userDbPath);
                    seededFreshDb = true;
                    console.log('[Vegetable POS Desktop] Seeded SQLite database to userData:', userDbPath);
                } catch (e) {
                    console.error('[Vegetable POS Desktop] Failed to copy database to userData:', e);
                }
            }
            if (fs.existsSync(userDbPath)) {
                dbPath = userDbPath;
            }
        }

        // 2. Storage in writable AppData / userData
        storagePath = path.join(userDataDir, 'storage');
    }

    // Ensure storage folders exist in writable path
    const storageDirs = [
        storagePath,
        path.join(storagePath, 'framework'),
        path.join(storagePath, 'framework', 'views'),
        path.join(storagePath, 'framework', 'cache'),
        path.join(storagePath, 'framework', 'cache', 'data'),
        path.join(storagePath, 'framework', 'sessions'),
        path.join(storagePath, 'logs'),
        path.join(storagePath, 'app'),
    ];
    for (const dir of storageDirs) {
        if (!fs.existsSync(dir)) {
            try {
                fs.mkdirSync(dir, { recursive: true });
            } catch (e) {}
        }
    }

    // Freshly seeded DB is already 100% migrated at build time: stamp immediately to skip slow cold CLI migrate on first launch
    if (seededFreshDb) {
        try {
            const fingerprint = getMigrationsFingerprint(appRoot);
            if (fingerprint) {
                const stampFile = path.join(storagePath, 'app', 'migrations_stamp.json');
                fs.writeFileSync(stampFile, JSON.stringify({
                    fingerprint,
                    dbPath,
                    seededAtBuild: true,
                    updatedAt: new Date().toISOString(),
                }), 'utf8');
            }
        } catch {}
    }

    // Resolve or generate persistent Device ID
    let deviceIdFile = path.join(storagePath, 'app', 'device_id.json');
    if (app.isPackaged) {
        const userDataDir = app.getPath('userData');
        deviceIdFile = path.join(userDataDir, 'device_id.json');
    }

    let deviceId = null;
    try {
        if (fs.existsSync(deviceIdFile)) {
            const fileData = JSON.parse(fs.readFileSync(deviceIdFile, 'utf8'));
            if (fileData && fileData.device_id) {
                deviceId = fileData.device_id;
            }
        }
    } catch (e) {
        console.error('[Vegetable POS Desktop] Could not read device_id file:', e);
    }

    if (!deviceId) {
        const randomUuid = crypto.randomUUID ? crypto.randomUUID().toUpperCase() : Math.random().toString(36).substring(2, 10).toUpperCase();
        deviceId = 'POS-' + randomUuid;
        try {
            const dir = path.dirname(deviceIdFile);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(deviceIdFile, JSON.stringify({
                device_id: deviceId,
                hostname: os.hostname(),
                created_at: new Date().toISOString()
            }, null, 2), 'utf8');
            console.log('[Vegetable POS Desktop] Generated persistent Device ID:', deviceId);
        } catch (e) {
            console.error('[Vegetable POS Desktop] Could not save device_id file:', e);
        }
    } else {
        console.log('[Vegetable POS Desktop] Loaded existing Device ID:', deviceId);
    }

    const caCertPath = getCaCertPath();
    console.log('[Vegetable POS Desktop] CA certificate path:', caCertPath);

    // Safety guard: remove stale machine-specific route/config cache files if present
    for (const staleCache of ['routes-v7.php', 'config.php']) {
        const stalePath = path.join(appRoot, 'bootstrap', 'cache', staleCache);
        if (fs.existsSync(stalePath)) {
            try {
                fs.unlinkSync(stalePath);
                console.log('[Vegetable POS Desktop] Removed stale cache file:', staleCache);
            } catch {}
        }
    }

    // Ensure bootstrap/cache exists inside appRoot (packages.php and services.php are pre-bundled at build time)
    try {
        const appBootstrapCache = path.join(appRoot, 'bootstrap', 'cache');
        if (!fs.existsSync(appBootstrapCache)) {
            fs.mkdirSync(appBootstrapCache, { recursive: true });
        }
    } catch {}

    const macExtraPath = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
    const sharedEnv = {
        ...process.env,
        PHPRC: '',
        PHP_INI_SCAN_DIR: '',
        APP_DEBUG: 'false',
        LOG_LEVEL: 'error',
        SESSION_DRIVER: 'file',
        CACHE_STORE: 'file',
        DB_DATABASE: dbPath,
        LARAVEL_STORAGE_PATH: storagePath,
        DEVICE_ID: deviceId,
        SSL_CERT_FILE: caCertPath || '',
        CURL_CA_BUNDLE: caCertPath || '',
        PATH: isMac
            ? `${macExtraPath}:${process.env.PATH || ''}`
            : process.env.PATH,
    };

    // Auto-run pending database migrations asynchronously (never blocks splash screen)
    await runStartupMigrations(phpInfo, appRoot, sharedEnv, caCertPath, dbPath, storagePath);

    // Dynamically resolve free or active port to eliminate port conflict errors
    PORT = await resolveWorkingPort(8000);
    START_URL = `http://${HOST}:${PORT}/amroza`;
    console.log(`[Vegetable POS Desktop] Selected host port: ${HOST}:${PORT}`);

    const isRunning = await checkServer();
    if (isRunning) {
        console.log('[Vegetable POS Desktop] Reusing healthy POS server on port ' + PORT);
        return true;
    }

    console.log(`[Vegetable POS Desktop] Starting local PHP server on ${HOST}:${PORT}...`);

    const args = [];
    if (phpInfo.ini && fs.existsSync(phpInfo.ini)) {
        args.push('-c', phpInfo.ini);
    }
    const extDir = getPhpExtDir(phpInfo);
    if (extDir) {
        args.push('-d', `extension_dir=${extDir}`);
    }
    if (caCertPath) {
        args.push('-d', `curl.cainfo=${caCertPath}`, '-d', `openssl.cafile=${caCertPath}`);
    }
    const serverPhp = path.join(appRoot, 'server.php');
    if (fs.existsSync(serverPhp)) {
        args.push('-S', `${HOST}:${PORT}`, 'server.php');
    } else {
        args.push('artisan', 'serve', `--host=${HOST}`, `--port=${PORT}`);
    }

    let phpExited = false;
    phpProcess = spawn(phpInfo.binary, args, {
        cwd: appRoot,
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true,
        shell: false,
        env: sharedEnv
    });

    if (phpProcess.stderr) {
        phpProcess.stderr.on('data', (d) => {
            const errStr = d.toString();
            // Ignore routine PHP built-in server access log lines (Accepted/Closing/[200]/[302]/[304])
            // to prevent synchronous disk I/O overhead on every HTTP request.
            if (/(Fatal error|Parse error|Uncaught |Exception|PHP Warning:|PHP Error:)/i.test(errStr)) {
                console.error('[Vegetable POS PHP Error]', errStr);
                logDesktopCrash(new Error(errStr), 'PhpProcessError');
            }
        });
    }

    phpProcess.on('error', (err) => {
        phpExited = true;
        console.error('[Vegetable POS Desktop] Failed to start PHP server:', err);
        logDesktopCrash(err, 'PhpSpawnError');
    });

    phpProcess.on('exit', (code) => {
        phpExited = true;
        if (code !== 0 && code !== null) {
            console.error('[Vegetable POS Desktop] PHP server exited prematurely with code:', code);
        }
    });

    // Ultra-fast poll zero-overhead /__pos_ping until server responds (50ms interval, up to 25 seconds)
    for (let i = 0; i < 400; i++) {
        if (phpExited) {
            return false;
        }
        await new Promise((r) => setTimeout(r, 50));
        const up = await checkServer(1000);
        if (up) {
            console.log(`[Vegetable POS Desktop] PHP server is ready on port ${PORT}!`);
            return true;
        }
    }

    return false;
}

let hasTransitioned = false;
let fallbackRevealTimer = null;

function revealMainWindow() {
    if (hasTransitioned) return;
    hasTransitioned = true;
    if (fallbackRevealTimer) {
        clearTimeout(fallbackRevealTimer);
        fallbackRevealTimer = null;
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.maximize();
        mainWindow.show();
        mainWindow.focus();
    }
    setTimeout(() => {
        if (splashWindow && !splashWindow.isDestroyed()) {
            splashWindow.close();
            splashWindow = null;
        }
    }, 120);
}

// React renderer notifies main process as soon as Login/App UI is painted in the hidden mainWindow
ipcMain.on('pos:app-ready', () => {
    revealMainWindow();
});

// 1. Create Centered Small Opening Splash Screen Window
function createSplashWindow() {
    const iconPath = getAppIconPath();
    splashWindow = new BrowserWindow({
        width: 480,
        height: 320,
        frame: false,
        transparent: true,
        resizable: false,
        center: true,
        alwaysOnTop: true,
        skipTaskbar: false,
        show: false,
        icon: iconPath,
        backgroundColor: '#00000000',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
        },
    });

    splashWindow.once('ready-to-show', () => {
        if (splashWindow && !splashWindow.isDestroyed()) {
            splashWindow.show();
            splashWindow.focus();
        }
    });

    splashWindow.loadFile(path.join(__dirname, 'splash.html'));

    splashWindow.on('closed', () => {
        splashWindow = null;
    });
}

// 2. Pre-create Hidden Main Application Window (stays hidden until Login/App UI is fully rendered)
function createMainWindow() {
    const isMac = process.platform === 'darwin';
    const iconPath = getAppIconPath();
    hasTransitioned = false;

    mainWindow = new BrowserWindow({
        width: 1366,
        height: 850,
        minWidth: 1024,
        minHeight: 700,
        title: 'Vegetable POS',
        icon: iconPath,
        autoHideMenuBar: !isMac,
        backgroundColor: '#0b1410',
        show: false,
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            backgroundThrottling: false,
        },
    });

    // On macOS provide native Edit menu for Cmd+C, Cmd+V, Cmd+A, Cmd+Q
    if (isMac) {
        const template = [
            {
                label: 'Vegetable POS',
                submenu: [
                    { role: 'about' },
                    { type: 'separator' },
                    { role: 'hide' },
                    { role: 'hideOthers' },
                    { role: 'unhide' },
                    { type: 'separator' },
                    { role: 'quit' },
                ],
            },
            {
                label: 'Edit',
                submenu: [
                    { role: 'undo' },
                    { role: 'redo' },
                    { type: 'separator' },
                    { role: 'cut' },
                    { role: 'copy' },
                    { role: 'paste' },
                    { role: 'selectAll' },
                ],
            },
            {
                label: 'View',
                submenu: [
                    { role: 'reload' },
                    { role: 'forceReload' },
                    { type: 'separator' },
                    { role: 'resetZoom' },
                    { role: 'zoomIn' },
                    { role: 'zoomOut' },
                    { type: 'separator' },
                    { role: 'togglefullscreen' },
                ],
            },
            {
                label: 'Window',
                submenu: [
                    { role: 'minimize' },
                    { role: 'zoom' },
                    { role: 'close' },
                ],
            },
        ];
        Menu.setApplicationMenu(Menu.buildFromTemplate(template));
    } else {
        Menu.setApplicationMenu(null);
    }

    // Safety fallback: if a non-React page loads and never sends pos:app-ready, reveal after 4.5s
    mainWindow.webContents.on('did-finish-load', () => {
        const currentUrl = mainWindow ? mainWindow.webContents.getURL() : '';
        if (!hasTransitioned && (currentUrl.startsWith('http://127.0.0.1') || currentUrl.startsWith('http://localhost'))) {
            if (fallbackRevealTimer) clearTimeout(fallbackRevealTimer);
            fallbackRevealTimer = setTimeout(() => {
                revealMainWindow();
            }, 4500);
        }
    });

    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
        if (validatedURL && (validatedURL.startsWith('http://127.0.0.1') || validatedURL.startsWith('http://localhost'))) {
            console.log('[Vegetable POS Desktop] Main load retry...', errorCode, errorDescription);
            setTimeout(() => {
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.loadURL(START_URL);
                }
            }, 600);
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// App lifecycle
app.whenReady().then(async () => {
    // 1. Show centered small Opening splash screen immediately
    createSplashWindow();

    // 2. Pre-create hidden mainWindow in parallel while PHP server boots (saves ~500-800ms)
    createMainWindow();

    // 3. Start local database & PHP server in background
    const serverReady = await ensureServerRunning();

    if (!serverReady) {
        console.error('[Vegetable POS Desktop] PHP server failed to start!');
        if (splashWindow && !splashWindow.isDestroyed()) {
            splashWindow.close();
            splashWindow = null;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`
                <html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1410;color:#e5e7eb;font-family:-apple-system,Segoe UI,sans-serif">
                <div style="max-width:440px;padding:36px;border-radius:20px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);text-align:center">
                <h2 style="color:#f87171;margin:0 0 12px">Vegetable POS - Startup Error</h2>
                <p style="font-size:14px;color:#d1d5db;margin:0 0 8px">Local POS server could not start. Please close and reopen Vegetable POS.</p>
                <p style="font-size:12px;color:#9ca3af;margin:0 0 24px">Make sure antivirus is not blocking the app folder.</p>
                <button onclick="window.close()" style="padding:10px 28px;background:linear-gradient(135deg,#22c55e,#16a34a);color:#052e16;border:none;border-radius:10px;cursor:pointer;font-size:14px;font-weight:700">Close</button>
                </div></body></html>`));
            mainWindow.maximize();
            mainWindow.show();
            mainWindow.focus();
        }
        return;
    }

    // 4. Load Login/App inside hidden mainWindow; it will reveal seamlessly the instant React paints
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(START_URL);
    }

    app.on('activate', async () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createSplashWindow();
            createMainWindow();
            const ready = await ensureServerRunning();
            if (ready && mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.loadURL(START_URL);
            }
        }
    });
});

// Clean shutdown: terminate spawned PHP process and all child processes
function cleanup() {
    if (phpProcess && phpProcess.pid) {
        try {
            console.log('[Vegetable POS Desktop] Terminating local PHP process PID:', phpProcess.pid);
            if (process.platform === 'win32') {
                spawnSync('taskkill', ['/F', '/T', '/PID', String(phpProcess.pid)], { windowsHide: true });
            } else {
                phpProcess.kill('SIGTERM');
            }
        } catch (e) {
            console.error('[Vegetable POS Desktop] Process cleanup error:', e);
        }
        phpProcess = null;
    }
}

app.on('window-all-closed', () => {
    cleanup();
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('will-quit', () => {
    cleanup();
});
