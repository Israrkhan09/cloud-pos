const fs = require('fs');
const path = require('path');

const exePath = path.join(__dirname, '..', 'dist', 'win-unpacked', 'Vegetable POS.exe');
const icoPath = path.join(__dirname, '..', 'public', 'icon-256.ico');

if (!fs.existsSync(exePath)) {
    console.log('[inject-icon] win-unpacked/Vegetable POS.exe not found, skipping icon injection.');
    process.exit(0);
}

if (!fs.existsSync(icoPath)) {
    console.error('[inject-icon] icon-256.ico not found at:', icoPath);
    process.exit(1);
}

try {
    const resedit = require('resedit');
    console.log('[inject-icon] Injecting green V icon into:', exePath);
    const exeData = fs.readFileSync(exePath);
    const exe = resedit.NtExecutable.from(exeData);
    const res = resedit.NtExecutableResource.from(exe);

    const iconFile = resedit.Data.IconFile.from(fs.readFileSync(icoPath));
    resedit.Resource.IconGroupEntry.replaceIconsForResource(
        res.entries,
        1,
        1033,
        iconFile.icons.map((item) => item.data)
    );

    res.outputResource(exe);
    const newExe = exe.generate();
    fs.writeFileSync(exePath, Buffer.from(newExe));
    console.log('[inject-icon] SUCCESS: Green V icon successfully embedded in Vegetable POS.exe!');
} catch (e) {
    console.error('[inject-icon] Icon injection error:', e);
}
