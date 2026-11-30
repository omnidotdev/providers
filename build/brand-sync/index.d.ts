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
/**
 * Sync one product's logo kit into `outDir`. Throws when the product is not in
 * the public catalog or has no logo yet, so a misconfigured script fails loudly
 * instead of shipping a stale or missing icon.
 */
export declare const syncBrandKit: (productId: string, { outDir, ...fetchOptions }?: SyncBrandKitOptions) => Promise<SyncBrandKitResult>;
