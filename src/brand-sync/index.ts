/**
 * Pull a product's logo kit from the public catalog into its own repo.
 *
 * omni-api owns every product logo (masters in its repo, generated kits in the
 * catalog-assets bucket). Product apps and sites never author their own copy:
 * they run this at dev time (`bun brand:sync`) and commit the result, so
 * builds never depend on the network and every surface (favicon, app icons,
 * the header `LogoLockup`) shows the same, current logo.
 *
 * Writes a fixed layout into `outDir` (default `public/brand`):
 *   mark.svg            brand-color mark (wraps the 512px PNG for raster-only logos)
 *   mark-mono.svg       single-color mark, when the product has one
 *   mark-512.png        raster mark
 *   favicon.ico         16/32/48
 *   apple-touch-icon.png
 *   icon-192.png, icon-512.png   PWA manifest icons
 *   app-icon-1024.png   opaque native app icon on a solid tile (Tauri, Expo
 *                       `icon`, iOS)
 *   adaptive-foreground-1024.png  Android adaptive icon foreground layer
 *   adaptive-monochrome-1024.png  Android themed icon layer, when the product
 *                       has a single-color mark
 *   brand.json          product id, name, brand color, kit version, and the
 *                       app icon tile color (the adaptive icon background)
 *
 * The app icon files are written whenever the product's kit includes them.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { fetchPublicCatalog } from "../catalog";

import type { FetchPublicCatalogOptions } from "../catalog";

export interface SyncBrandKitOptions extends FetchPublicCatalogOptions {
  /** Directory to write the kit into. Defaults to `public/brand`. */
  outDir?: string;
}

export interface SyncBrandKitResult {
  /** Kit version now on disk. */
  version: string;
  /** Whether files were written (false when already up to date). */
  changed: boolean;
  /** Files present in `outDir` after the sync. */
  files: string[];
}

/** Metadata written alongside the kit, also used to skip no-op syncs. */
export interface BrandKitMeta {
  productId: string;
  name: string;
  version: string;
  /** Brand primary color (hex), when the product has one. */
  color?: string;
  /**
   * Tile color (hex) behind `app-icon-1024.png`, to use as the Android
   * adaptive icon background, when the kit has app icons.
   */
  appIconBackground?: string;
}

const download = async (url: string): Promise<Uint8Array> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`brand-sync: ${url} returned ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
};

/** An SVG that embeds a PNG, so `mark.svg` exists for raster-only logos too. */
const wrapPng = (png: Uint8Array, size = 512) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><image width="${size}" height="${size}" href="data:image/png;base64,${Buffer.from(png).toString("base64")}"/></svg>\n`;

/**
 * Sync one product's logo kit into `outDir`. Throws when the product is not in
 * the public catalog or has no logo yet, so a misconfigured script fails loudly
 * instead of shipping a stale or missing icon.
 */
export const syncBrandKit = async (
  productId: string,
  { outDir = "public/brand", ...fetchOptions }: SyncBrandKitOptions = {},
): Promise<SyncBrandKitResult> => {
  const catalog = await fetchPublicCatalog(fetchOptions);
  const product = catalog.products.find((p) => p.id === productId);
  if (!product) {
    throw new Error(
      `brand-sync: "${productId}" is not in the public catalog (check the id, or make the product public in omni-api)`,
    );
  }
  const logo = product.logo;
  if (!logo) {
    throw new Error(
      `brand-sync: "${productId}" has no logo yet (add one to omni-api's catalog logos)`,
    );
  }

  const metaPath = join(outDir, "brand.json");
  const previous = await readFile(metaPath, "utf8")
    .then((raw) => JSON.parse(raw) as BrandKitMeta)
    .catch(() => undefined);

  const files: Record<string, string> = {
    "mark-512.png": logo.png["512"],
    "favicon.ico": logo.favicon,
    "apple-touch-icon.png": logo.appleTouchIcon,
    "icon-192.png": logo.pwa["192"],
    "icon-512.png": logo.pwa["512"],
    ...(logo.svg ? { "mark.svg": logo.svg } : {}),
    ...(logo.mono ? { "mark-mono.svg": logo.mono } : {}),
    ...(logo.appIcon ? { "app-icon-1024.png": logo.appIcon } : {}),
    ...(logo.adaptive
      ? { "adaptive-foreground-1024.png": logo.adaptive.foreground }
      : {}),
    ...(logo.adaptive?.monochrome
      ? { "adaptive-monochrome-1024.png": logo.adaptive.monochrome }
      : {}),
  };
  const written = [...Object.keys(files), ...(logo.svg ? [] : ["mark.svg"])];

  if (previous?.version === logo.version) {
    return {
      version: logo.version,
      changed: false,
      files: [...written, "brand.json"],
    };
  }

  // Fetch everything before touching disk, so a failed download never leaves
  // a half-updated kit
  const bytes = Object.fromEntries(
    await Promise.all(
      Object.entries(files).map(
        async ([file, url]) => [file, await download(url)] as const,
      ),
    ),
  );
  if (!logo.svg) {
    bytes["mark.svg"] = new TextEncoder().encode(
      wrapPng(bytes["mark-512.png"] as Uint8Array),
    );
  }

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  for (const [file, data] of Object.entries(bytes)) {
    await writeFile(join(outDir, file), data);
  }
  const meta: BrandKitMeta = {
    productId,
    name: product.name,
    version: logo.version,
    ...(product.brand ? { color: product.brand.primary.$value } : {}),
    ...(logo.adaptive ? { appIconBackground: logo.adaptive.background } : {}),
  };
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`);

  return {
    version: logo.version,
    changed: true,
    files: [...written, "brand.json"],
  };
};
