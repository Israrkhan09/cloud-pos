const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');

let mainWindow = null;
let splashWindow = null;
let phpProcess = null;
const PORT = 8000;
const HOST = '127.0.0.1';
const START_URL = `http://${HOST}:${PORT}/amroza`;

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

// Check if port 8000 is already active
function checkServer(timeoutMs = 1000) {
    return new Promise((resolve) => {
        const req = http.get(`http://${HOST}:${PORT}`, (res) => {
            resolve(true);
        });
        req.on('error', () => resolve(false));
        req.setTimeout(timeoutMs, () => {
            req.destroy();
            resolve(false);
        });
    });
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

function runStartupMigrations(phpInfo, appRoot, sharedEnv, caCertPath) {
    try {
        const migrateArgs = [];
        if (phpInfo.ini && fs.existsSync(phpInfo.ini)) {
            migrateArgs.push('-c', phpInfo.ini);
        }
        if (caCertPath) {
            migrateArgs.push('-d', `curl.cainfo=${caCertPath}`, '-d', `openssl.cafile=${caCertPath}`);
        }
        migrateArgs.push('artisan', 'migrate', '--force');
        console.log('[Vegetable POS Desktop] Running startup database migrations...');
        const migResult = spawnSync(phpInfo.binary, migrateArgs, {
            cwd: appRoot,
            windowsHide: true,
            shell: false,
            env: sharedEnv,
        });
        if (migResult.error) {
            console.error('[Vegetable POS Desktop] Startup migration process error:', migResult.error);
        } else if (migResult.status !== 0) {
            console.error('[Vegetable POS Desktop] Startup migration failed with exit code ' + migResult.status + ':', migResult.stderr?.toString());
        } else {
            console.log('[Vegetable POS Desktop] Startup database migrations completed successfully (code 0).');
        }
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

    if (app.isPackaged) {
        const userDataDir = app.getPath('userData');
        if (!fs.existsSync(userDataDir)) {
            fs.mkdirSync(userDataDir, { recursive: true });
        }

        // 1. Database in writable AppData / userData
        const userDbPath = path.join(userDataDir, 'database.sqlite');
        if (!fs.existsSync(userDbPath) && fs.existsSync(dbPath)) {
            try {
                fs.copyFileSync(dbPath, userDbPath);
                console.log('[Vegetable POS Desktop] Seeded SQLite database to userData:', userDbPath);
            } catch (e) {
                console.error('[Vegetable POS Desktop] Failed to copy database to userData:', e);
            }
        }
        if (fs.existsSync(userDbPath)) {
            dbPath = userDbPath;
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

    const macExtraPath = '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
    const sharedEnv = {
        ...process.env,
        DB_DATABASE: dbPath,
        LARAVEL_STORAGE_PATH: storagePath,
        DEVICE_ID: deviceId,
        SSL_CERT_FILE: caCertPath || '',
        CURL_CA_BUNDLE: caCertPath || '',
        PATH: isMac
            ? `${macExtraPath}:${process.env.PATH || ''}`
            : process.env.PATH,
    };

    // Always auto-run pending database migrations safely before launching or attaching
    runStartupMigrations(phpInfo, appRoot, sharedEnv, caCertPath);

    const isRunning = await checkServer();
    if (isRunning) {
        console.log('[Vegetable POS Desktop] PHP server is already running on port ' + PORT);
        return true;
    }

    console.log('[Vegetable POS Desktop] Starting local PHP server process...');

    const args = [];
    if (phpInfo.ini && fs.existsSync(phpInfo.ini)) {
        args.push('-c', phpInfo.ini);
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

    phpProcess = spawn(phpInfo.binary, args, {
        cwd: appRoot,
        stdio: 'ignore',
        windowsHide: true,
        shell: false,
        env: sharedEnv
    });

    phpProcess.on('error', (err) => {
        console.error('[Vegetable POS Desktop] Failed to start PHP server:', err);
    });

    // Poll until server responds (up to 20 seconds)
    for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 500));
        const up = await checkServer();
        if (up) {
            console.log('[Vegetable POS Desktop] PHP server is ready!');
            return true;
        }
    }

    return false;
}

// 1. Create Splash Screen Window
function createSplashWindow() {
    splashWindow = new BrowserWindow({
        width: 480,
        height: 320,
        frame: false,
        transparent: true,
        resizable: false,
        center: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        backgroundColor: '#00000000',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
        },
    });

    splashWindow.loadFile(path.join(__dirname, 'splash.html'));

    splashWindow.on('closed', () => {
        splashWindow = null;
    });
}

// 2. Create Main Application Window
function createMainWindow() {
    const isWindows = process.platform === 'win32';
    const isMac = process.platform === 'darwin';
    const iconFile = isWindows ? 'icon-256.ico' : 'icon-512.png';
    const iconPath = path.join(__dirname, '..', 'public', iconFile);

    mainWindow = new BrowserWindow({
        width: 1366,
        height: 850,
        minWidth: 1024,
        minHeight: 700,
        title: 'Vegetable POS',
        icon: fs.existsSync(iconPath) ? iconPath : undefined,
        autoHideMenuBar: !isMac,
        backgroundColor: '#ffffff',
        show: false, // Hidden until splash finishes
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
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

    const startTime = Date.now();
    let hasTransitioned = false;

    const transitionToMain = () => {
        if (hasTransitioned) return;
        hasTransitioned = true;
        if (splashWindow && !splashWindow.isDestroyed()) {
            splashWindow.close();
            splashWindow = null;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.show();
            mainWindow.maximize();
            mainWindow.focus();
        }
    };

    mainWindow.once('ready-to-show', () => {
        setTimeout(transitionToMain, 100);
    });

    mainWindow.webContents.on('did-finish-load', () => {
        const currentUrl = mainWindow.webContents.getURL();
        if (currentUrl.startsWith('http://127.0.0.1') || currentUrl.startsWith('http://localhost')) {
            console.log('[Vegetable POS Desktop] Main page loaded, transitioning...');
            transitionToMain();
        } else {
            console.log('[Vegetable POS Desktop] Main page non-HTTP load:', currentUrl);
        }
    });

    // Fallback: If page didn't fire did-finish-load within 5s, force show window
    setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
            console.log('[Vegetable POS Desktop] Force-showing window after timeout fallback');
            transitionToMain();
        }
    }, 5000);

    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
        console.log('[Vegetable POS Desktop] Main load retry...', errorCode, errorDescription);
        setTimeout(() => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.loadURL(START_URL);
            }
        }, 1200);
    });

    mainWindow.loadURL(START_URL);

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// App lifecycle
app.whenReady().then(async () => {
    // Show splash screen immediately
    createSplashWindow();

    // Ensure server is running in background
    const serverReady = await ensureServerRunning();

    if (!serverReady) {
        console.error('[Vegetable POS Desktop] PHP server failed to start!');
        // Show error window instead of white blank screen
        if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
        const errWin = new BrowserWindow({ width: 700, height: 400, title: 'Vegetable POS - Error', backgroundColor: '#fff' });
        errWin.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`
            <html><body style="font-family:sans-serif;padding:40px;background:#fff;color:#333">
            <h2 style="color:#dc2626">Vegetable POS - Startup Error</h2>
            <p>PHP server failed to start. Please contact support.</p>
            <p style="color:#666;font-size:13px">Make sure no other app is using port 8000.</p>
            <button onclick="window.close()" style="margin-top:20px;padding:10px 24px;background:#166534;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:15px">Close</button>
            </body></html>`));
        return;
    }

    // Create main window (hidden in background)
    createMainWindow();

    app.on('activate', async () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            await ensureServerRunning();
            createMainWindow();
        }
    });
});

// Clean shutdown: terminate spawned PHP process
function cleanup() {
    if (phpProcess) {
        try {
            console.log('[Vegetable POS Desktop] Stopping local PHP process...');
            phpProcess.kill();
            phpProcess = null;
        } catch (e) {
            // ignore
        }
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
