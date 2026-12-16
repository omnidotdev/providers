import { HeraldNotificationProvider } from "./herald";
import { NoopNotificationProvider } from "./noop";

import type { HeraldNotificationProviderConfig } from "./herald";
import type { NotificationProvider } from "./interface";
import type { NoopNotificationProviderConfig } from "./noop";

/**
 * Discriminated union config for `createNotificationProvider`.
 * Defaults to noop when `provider` is omitted.
 */
type NotificationProviderConfig =
  | ({ provider: "herald" } & HeraldNotificationProviderConfig)
  | ({ provider: "noop" } & NoopNotificationProviderConfig)
  | NoopNotificationProviderConfig;

/**
 * Create a notification provider.
 * @param config - Provider configuration (discriminated by `provider` field)
 * @returns Configured notification provider instance. When the Herald variant
 *   is missing `apiKey`, `apiUrl`, or `defaultFrom`, logs a warning and returns
 *   the noop provider
 */
const createNotificationProvider = (
  config: NotificationProviderConfig,
): NotificationProvider => {
  if (!("provider" in config) || config.provider === "noop") {
    return new NoopNotificationProvider();
  }

  if (config.provider === "herald") {
    const { apiKey, apiUrl, defaultFrom } = config;
    if (!apiUrl || !apiKey || !defaultFrom) {
      const missing = !apiUrl ? "apiUrl" : !apiKey ? "apiKey" : "defaultFrom";
      console.warn(`Herald ${missing} not set, email notifications disabled`);
      return new NoopNotificationProvider();
    }
    return new HeraldNotificationProvider({
      ...config,
      apiKey,
      apiUrl,
      defaultFrom,
    });
  }

  // Exhaustive check
  const _exhaustive: never = config;
  throw new Error(`Unknown notification provider: ${_exhaustive}`);
};

export { HeraldNotificationProvider } from "./herald";
export { NoopNotificationProvider } from "./noop";

export type { HeraldNotificationProviderConfig } from "./herald";
export type {
  EmailAttachment,
  EmailParams,
  EmailRecipientResult,
  EmailResult,
  NotificationProvider,
} from "./interface";
export type { NoopNotificationProviderConfig } from "./noop";
export type { NotificationProviderConfig };
export { createNotificationProvider };
