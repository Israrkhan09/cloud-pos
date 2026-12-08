const fs = require('fs');
const path = require('path');

/**
 * Electron-builder afterPack hook:
 * Prunes dangling classmap/files references in the PACKAGED copy of
 * vendor/composer/autoload_classmap.php and autoload_static.php for
 * dev-only packages excluded from the production Windows bundle.
 * Never modifies the developer's source vendor/ directory.
 */
function pruneComposerAutoload(appRoot) {
    const composerDir = path.join(appRoot, 'vendor', 'composer');
    const vendorDir = path.join(appRoot, 'vendor');
    if (!fs.existsSync(composerDir)) return;

    const pruneFile = (filePath) => {
        if (!fs.existsSync(filePath)) return 0;
        const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
        let removed = 0;
        const kept = [];

        for (const line of lines) {
            // Match entries referencing vendorDir or __DIR__ . '/..' . '/pkg/file.php'
            const mVendorStatic = line.match(/=>\s*__DIR__\s*\.\s*'\/\.\.'\s*\.\s*'(\/[^']+\.php)'/);
            const mBaseStatic = line.match(/=>\s*__DIR__\s*\.\s*'\/\.\.\/\.\.'\s*\.\s*'(\/[^']+\.php)'/);
            const mVendorMap = line.match(/=>\s*\$vendorDir\s*\.\s*'(\/[^']+\.php)'/);
            const mBaseMap = line.match(/=>\s*\$baseDir\s*\.\s*'(\/[^']+\.php)'/);

            let target = null;
            if (mVendorStatic) {
                target = path.join(vendorDir, mVendorStatic[1]);
            } else if (mBaseStatic) {
                target = path.join(appRoot, mBaseStatic[1]);
            } else if (mVendorMap) {
                target = path.join(vendorDir, mVendorMap[1]);
            } else if (mBaseMap) {
                target = path.join(appRoot, mBaseMap[1]);
            }

            if (target && !fs.existsSync(target)) {
                removed++;
                continue;
            }
            kept.push(line);
        }

        if (removed > 0) {
            fs.writeFileSync(filePath, kept.join('\n'), 'utf8');
        }
        return removed;
    };

    const r1 = pruneFile(path.join(composerDir, 'autoload_classmap.php'));
    const r2 = pruneFile(path.join(composerDir, 'autoload_static.php'));
    const r3 = pruneFile(path.join(composerDir, 'autoload_files.php'));
    console.log(`[afterPack] Pruned dangling Composer autoload entries: classmap=${r1}, static=${r2}, files=${r3}`);
}

exports.default = async function afterPack(context) {
    const appRoot = path.join(context.appOutDir, 'resources', 'app');
    if (fs.existsSync(appRoot)) {
        pruneComposerAutoload(appRoot);
    }
};

// Allow standalone test execution: node electron/afterPack.cjs <appOutDir>
if (require.main === module && process.argv[2]) {
    const appRoot = path.join(process.argv[2], 'resources', 'app');
    pruneComposerAutoload(appRoot);
}
