import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ResEdit from 'resedit';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const exePath = path.join(root, 'release', 'win-unpacked', 'Sextant.exe');
const icoPath = path.join(root, 'assets', 'icon.ico');
const pkgPath = path.join(root, 'package.json');

if (!fs.existsSync(exePath)) {
  throw new Error(`Executable not found: ${exePath}`);
}
if (!fs.existsSync(icoPath)) {
  throw new Error(`Icon not found: ${icoPath}`);
}

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const versionStr = String(pkg.version || '1.0.0');
const [major = 1, minor = 0, patch = 0] = versionStr
  .split('.')
  .map((n) => Number.parseInt(n, 10) || 0);

const exeBuffer = fs.readFileSync(exePath);
const exe = ResEdit.NtExecutable.from(exeBuffer, { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);

const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
const iconDatas = iconFile.icons.map((item) => item.data);

const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
if (existingGroups.length > 0) {
  for (const group of existingGroups) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      group.id,
      group.lang,
      iconDatas
    );
  }
} else {
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, iconDatas);
}

const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
if (viList.length > 0) {
  const vi = viList[0];
  const langs = vi.getAllLanguagesForStringValues();
  const targetLang = langs[0] || { lang: 1033, codepage: 1200 };
  vi.setFileVersion(major, minor, patch, 0, targetLang.lang);
  vi.setProductVersion(major, minor, patch, 0, targetLang.lang);
  vi.setStringValues(targetLang, {
    ProductName: 'Sextant',
    FileDescription: 'Sextant — Multi-AI Cooperative Desktop Platform',
    CompanyName: 'Sextant Contributors',
    InternalName: 'Sextant',
    OriginalFilename: 'Sextant.exe',
    FileVersion: versionStr,
    ProductVersion: versionStr,
    LegalCopyright: 'MIT License'
  });
  vi.outputToResourceEntries(res.entries);
}

res.outputResource(exe);
const newBinary = Buffer.from(exe.generate());
const tmpPath = `${exePath}.stamped.tmp`;
fs.writeFileSync(tmpPath, newBinary);
fs.renameSync(tmpPath, exePath);

console.log(
  `[stamp-win-exe] Embedded ${iconDatas.length} icon resolutions and metadata into ${exePath}`
);
