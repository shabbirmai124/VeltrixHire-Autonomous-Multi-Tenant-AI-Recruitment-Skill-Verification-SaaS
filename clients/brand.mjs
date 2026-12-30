import sharp from "sharp";
import { readFile, writeFile, readdir } from "node:fs/promises";
const resize = (name, size) =>
  sharp("icon.png").resize(size, size).png().toFile(name);
if (process.argv[2] === "android") {
  const base = "android/app/src/main/";
  for (const [density, scale] of Object.entries({
    mdpi: 1,
    hdpi: 1.5,
    xhdpi: 2,
    xxhdpi: 3,
    xxxhdpi: 4,
  })) {
    const dir = base + "res/mipmap-" + density + "/";
    for (const suffix of ["", "_round", "_foreground"]) {
      await resize(
        dir + "ic_launcher" + suffix + ".png",
        (suffix === "_foreground" ? 108 : 48) * scale,
      );
    }
  }
  const file = base + "AndroidManifest.xml";
  const xml = await readFile(file, "utf8");
  await writeFile(
    file,
    xml
      .replace('android:allowBackup="true"', 'android:allowBackup="false"')
      .replace(
        '<uses-permission android:name="android.permission.INTERNET" />',
        "",
      ),
  );
  const gradle = "android/app/build.gradle";
  await writeFile(
    gradle,
    (await readFile(gradle, "utf8"))
      .replace(/versionCode 1\b/, "versionCode 4")
      .replace(/versionName "1.0"/, 'versionName "0.4.0"'),
  );
} else {
  const dir = "ios/App/App/Assets.xcassets/AppIcon.appiconset/";
  for (const f of await readdir(dir))
    if (f.endsWith(".png")) await resize(dir + f, 1024);
}

// Replace platform template artwork with a centered mark and dark launch screen.
async function splash(file) {
  const { width, height } = await sharp(file).metadata();
  const size = Math.round(Math.min(width, height) * 0.24);
  const mark = await sharp("icon.png").resize(size, size).png().toBuffer();
  await sharp({ create: { width, height, channels: 3, background: "#0c1421" } })
    .composite([{ input: mark }])
    .png()
    .toFile(file);
}
if (process.argv[2] === "android") {
  const res = "android/app/src/main/res/";
  for (const dir of await readdir(res)) {
    if (dir === "drawable" || /^drawable-(land|port)-/.test(dir))
      await splash(res + dir + "/splash.png");
  }
  await writeFile(
    res + "values/ic_launcher_background.xml",
    '<resources><color name="ic_launcher_background">#0c1421</color></resources>',
  );
} else {
  const dir = "ios/App/App/Assets.xcassets/Splash.imageset/";
  for (const name of await readdir(dir))
    if (name.endsWith(".png")) await splash(dir + name);
}
