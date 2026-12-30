// src/billing/accountCredit.ts
var formatMinorAmount = (amount, currency, locale) => {
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.toUpperCase()
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / 10 ** digits);
};
var accountCreditDisplay = (accountCredit, locale) => {
  if (!accountCredit || typeof accountCredit.currency !== "string") {
    return { kind: "none" };
  }
  const { credit, due, currency } = accountCredit;
  const kind = Number.isFinite(credit) && credit > 0 ? "credit" : Number.isFinite(due) && due > 0 ? "due" : null;
  if (!kind)
    return { kind: "none" };
  const amount = kind === "credit" ? credit : due;
  try {
    return {
      kind,
      amount,
      currency,
      label: formatMinorAmount(amount, currency, locale)
    };
  } catch {
    return { kind: "none" };
  }
};

// src/react/AccountCreditNotice.tsx
import { jsx, jsxs } from "react/jsx-runtime";
var AccountCreditNotice = ({
  accountCredit,
  invoicesUrl,
  locale,
  className,
  linkClassName
}) => {
  const display = accountCreditDisplay(accountCredit, locale);
  if (display.kind === "none" && !invoicesUrl)
    return null;
  return /* @__PURE__ */ jsxs("p", {
    className,
    "data-account-credit": display.kind,
    children: [
      display.kind === "credit" && /* @__PURE__ */ jsxs("span", {
        children: [
          "Account credit: ",
          /* @__PURE__ */ jsx("strong", {
            children: display.label
          }),
          ", applied to your next invoice."
        ]
      }),
      display.kind === "due" && /* @__PURE__ */ jsxs("span", {
        children: [
          "Balance due: ",
          /* @__PURE__ */ jsx("strong", {
            children: display.label
          }),
          ", added to your next invoice."
        ]
      }),
      display.kind !== "none" && invoicesUrl && " ",
      invoicesUrl && /* @__PURE__ */ jsx("a", {
        href: invoicesUrl,
        className: linkClassName,
        children: "Invoices"
      })
    ]
  });
};
// src/react/accountUrl.ts
var withLoginHint = (url, loginHint) => {
  if (!url || !loginHint)
    return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}${new URLSearchParams({ login_hint: loginHint })}`;
};
var accountUrl = (accountBaseUrl, { loginHint } = {}) => withLoginHint(accountBaseUrl ? accountBaseUrl.replace(/\/+$/, "") : "", loginHint);
var workspacesUrl = (accountBaseUrl, { loginHint } = {}) => withLoginHint(accountBaseUrl ? `${accountBaseUrl.replace(/\/+$/, "")}/workspaces` : "", loginHint);
var hubPrivacyUrl = (accountBaseUrl, { loginHint } = {}) => withLoginHint(accountBaseUrl ? `${accountBaseUrl.replace(/\/+$/, "")}/settings/privacy` : "", loginHint);
var hubBillingUrl = (accountBaseUrl, params) => {
  const base = accountUrl(accountBaseUrl);
  if (!base)
    return "";
  const search = new URLSearchParams;
  for (const [key, value] of Object.entries(params)) {
    if (value)
      search.set(key, value);
  }
  return `${base}/billing?${search.toString()}`;
};
var hubPlanUrl = (accountBaseUrl, { product, plan, interval, workspace, returnUrl, loginHint }) => hubBillingUrl(accountBaseUrl, {
  product: product.toLowerCase(),
  plan: plan.toLowerCase(),
  interval,
  workspace: workspace?.toLowerCase(),
  return: returnUrl,
  login_hint: loginHint ?? undefined
});
var hubManageUrl = (accountBaseUrl, { product, workspace, returnUrl, loginHint }) => hubBillingUrl(accountBaseUrl, {
  product: product.toLowerCase(),
  workspace: workspace.toLowerCase(),
  manage: "1",
  return: returnUrl,
  login_hint: loginHint ?? undefined
});
var hubCreditsUrl = (accountBaseUrl, { product, workspace, pack, loginHint } = {}) => hubBillingUrl(accountBaseUrl, {
  product: product?.toLowerCase(),
  workspace: workspace?.toLowerCase(),
  pack: pack?.toLowerCase(),
  ...pack ? {} : { tab: "ai" },
  login_hint: loginHint ?? undefined
});
var hubInvoicesUrl = (accountBaseUrl, { workspace, loginHint } = {}) => hubBillingUrl(accountBaseUrl, {
  workspace: workspace?.toLowerCase(),
  tab: "invoices",
  login_hint: loginHint ?? undefined
});
// src/react/EmailSuggestion.tsx
import { useEffect, useState } from "react";

// src/email/suggestEmail.ts
var MISTYPED_COM = new Set([
  "cim",
  "cin",
  "cmo",
  "comm",
  "coml",
  "con",
  "conm",
  "cpm",
  "ocm",
  "vom",
  "xom"
]);
var MISTYPED_PROVIDER_COM = new Set(["cm", "co", "om"]);
var PROVIDERS = [
  "gmail",
  "yahoo",
  "hotmail",
  "outlook",
  "icloud",
  "protonmail"
];
var REAL_LOOKALIKES = new Set(["cloud", "email", "mail", "ymail"]);
var isOneSlipAway = (typed, meant) => {
  if (typed === meant || Math.abs(typed.length - meant.length) > 1) {
    return false;
  }
  let i = 0;
  while (i < typed.length && typed[i] === meant[i])
    i++;
  const typedRest = typed.slice(i);
  const meantRest = meant.slice(i);
  return typedRest.slice(1) === meantRest.slice(1) || typedRest.slice(1) === meantRest || typedRest === meantRest.slice(1) || typedRest.length > 1 && typedRest[0] === meantRest[1] && typedRest[1] === meantRest[0] && typedRest.slice(2) === meantRest.slice(2);
};
function suggestEmail(email) {
  const match = /^([^\s@]+)@([^\s@.]+)\.([^\s@]+)$/.exec(email.trim());
  if (!match)
    return null;
  const [, local, rawName, rawEnding] = match;
  if (!local || !rawName || !rawEnding)
    return null;
  const name = rawName.toLowerCase();
  const ending = rawEnding.toLowerCase();
  const provider = PROVIDERS.includes(name) ? name : REAL_LOOKALIKES.has(name) ? undefined : PROVIDERS.find((known) => isOneSlipAway(name, known));
  const endingIsSlip = MISTYPED_COM.has(ending) || provider !== undefined && MISTYPED_PROVIDER_COM.has(ending);
  if (ending !== "com" && !endingIsSlip)
    return null;
  const domain = `${provider ?? name}.com`;
  return domain === `${name}.${ending}` ? null : `${local}@${domain}`;
}

// src/react/EmailSuggestion.tsx
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
var SETTLE_MS = 600;
var EmailSuggestion = ({
  email,
  onUse,
  className,
  buttonClassName
}) => {
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(email), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [email]);
  const suggestion = settled === email ? suggestEmail(email) : null;
  if (!suggestion)
    return null;
  return /* @__PURE__ */ jsxs2("p", {
    role: "status",
    className,
    children: [
      "Did you mean",
      " ",
      /* @__PURE__ */ jsx2("button", {
        type: "button",
        className: buttonClassName,
        onClick: () => onUse(suggestion),
        children: suggestion
      }),
      "?"
    ]
  });
};
// src/react/EventsProvider.tsx
import { createContext, use } from "react";
import { jsx as jsx3 } from "react/jsx-runtime";
var EventsContext = createContext(null);
var EventsProvider = ({
  children,
  provider
}) => {
  return /* @__PURE__ */ jsx3(EventsContext, {
    value: provider,
    children
  });
};
var useEvents = () => {
  return use(EventsContext);
};
// src/react/ManageTeamLink.tsx
import { jsx as jsx4 } from "react/jsx-runtime";
var gatekeeperOrgManageUrl = (accountBaseUrl, orgSlug) => `${accountBaseUrl.replace(/\/+$/, "")}/@${orgSlug}`;
var ManageTeamLink = ({
  accountBaseUrl,
  orgSlug,
  className,
  children
}) => {
  if (!accountBaseUrl || !orgSlug)
    return null;
  return /* @__PURE__ */ jsx4("a", {
    href: gatekeeperOrgManageUrl(accountBaseUrl, orgSlug),
    target: "_blank",
    rel: "noopener noreferrer",
    className,
    children: children ?? "Manage team in Omni"
  });
};
// src/react/returnPath.ts
var RETURN_PATH_PARAM = "redirect";
var safeReturnPath = (value) => {
  if (typeof value !== "string" || value.length > 2048)
    return null;
  if (!value.startsWith("/"))
    return null;
  if (value.includes("//") || value.includes("\\"))
    return null;
  if (/[\u0000-\u001f\u007f]/.test(value))
    return null;
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(value))
    return null;
  return value;
};
var validateReturnSearch = (search) => {
  const redirect = safeReturnPath(search[RETURN_PATH_PARAM]);
  return redirect ? { redirect } : {};
};
// src/react/SessionRecoveryNotice.tsx
import { jsx as jsx5, jsxs as jsxs3 } from "react/jsx-runtime";
var SessionRecoveryNotice = ({
  recovery,
  onSignIn,
  className,
  titleClassName,
  textClassName,
  buttonClassName
}) => {
  if (recovery === "idle")
    return null;
  if (recovery === "restoring") {
    return /* @__PURE__ */ jsx5("div", {
      className,
      role: "status",
      "data-session-recovery": recovery,
      children: /* @__PURE__ */ jsx5("p", {
        className: textClassName,
        children: "Signing you back in..."
      })
    });
  }
  return /* @__PURE__ */ jsxs3("div", {
    className,
    "data-session-recovery": recovery,
    children: [
      /* @__PURE__ */ jsx5("h2", {
        className: titleClassName,
        children: "Your session ended"
      }),
      /* @__PURE__ */ jsx5("p", {
        className: textClassName,
        children: "Sign in again to pick up where you left off."
      }),
      /* @__PURE__ */ jsx5("button", {
        type: "button",
        className: buttonClassName,
        onClick: () => void onSignIn(),
        children: "Sign in again"
      })
    ]
  });
};
// src/react/sessionRecovery.ts
var NAME = "omni.auth.session-action";
var MARKER_KEY = `${NAME}.marker`;
var DONE_KEY = `${NAME}.done`;
var TAB_KEY = `${NAME}.tab`;
var ATTEMPT_KEY = `${NAME}.attempt`;
var MARKER_TTL_MS = 30000;
var safeGet = (storage, key) => {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
var safeSet = (storage, key, value) => {
  try {
    storage?.setItem(key, value);
  } catch {}
};
var safeRemove = (storage, key) => {
  try {
    storage?.removeItem(key);
  } catch {}
};
var parse = (raw) => {
  if (!raw)
    return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};
var browserEnv = () => {
  const hasWindow = typeof window !== "undefined";
  const storage = (pick) => {
    try {
      return hasWindow ? pick() : null;
    } catch {
      return null;
    }
  };
  const locks = typeof navigator !== "undefined" && navigator.locks ? {
    request: (name, callback) => navigator.locks.request(name, callback)
  } : null;
  return {
    local: storage(() => window.localStorage),
    session: storage(() => window.sessionStorage),
    locks,
    openChannel: typeof BroadcastChannel !== "undefined" ? () => new BroadcastChannel(NAME) : null,
    onStorage: hasWindow ? (listener) => {
      const handler = (event) => listener({ key: event.key, newValue: event.newValue });
      window.addEventListener("storage", handler);
      return () => window.removeEventListener("storage", handler);
    } : null,
    now: Date.now
  };
};
var tabId = (env) => {
  const existing = safeGet(env.session, TAB_KEY);
  if (existing)
    return existing;
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${env.now()}-${Math.random().toString(36).slice(2)}`;
  safeSet(env.session, TAB_KEY, id);
  return id;
};
var liveMarker = (env) => {
  const marker = parse(safeGet(env.local, MARKER_KEY));
  return marker && env.now() - marker.at < MARKER_TTL_MS ? marker : null;
};
var post = (env, message) => {
  const channel = env.openChannel?.();
  if (!channel)
    return;
  try {
    channel.postMessage(message);
  } finally {
    channel.close();
  }
};
var claimSessionAction = async (reason, env = browserEnv()) => {
  const tab = tabId(env);
  const claim = () => {
    const marker = liveMarker(env);
    if (marker && marker.tab !== tab)
      return false;
    safeSet(env.local, MARKER_KEY, JSON.stringify({
      at: env.now(),
      tab,
      reason
    }));
    return true;
  };
  let isLeader;
  try {
    isLeader = env.locks ? await env.locks.request(`${NAME}.lock`, claim) : claim();
  } catch {
    isLeader = claim();
  }
  if (isLeader)
    post(env, { type: "started", reason });
  return isLeader;
};
var completeSessionAction = (reason, env = browserEnv()) => {
  const marker = parse(safeGet(env.local, MARKER_KEY));
  if (!marker || marker.tab !== tabId(env))
    return false;
  safeSet(env.local, DONE_KEY, JSON.stringify({ at: env.now(), reason: marker.reason ?? reason }));
  safeRemove(env.local, MARKER_KEY);
  post(env, { type: "done", reason: marker.reason ?? reason });
  return true;
};
var failSessionAction = (env = browserEnv()) => {
  const marker = parse(safeGet(env.local, MARKER_KEY));
  if (!marker || marker.tab !== tabId(env))
    return;
  safeRemove(env.local, MARKER_KEY);
  post(env, { type: "failed" });
};
var sessionActionDoneSince = (since, env = browserEnv()) => {
  const done = parse(safeGet(env.local, DONE_KEY));
  return !!done && done.at > since;
};
var sessionActionWaitMs = (env = browserEnv()) => {
  const marker = liveMarker(env);
  return marker ? Math.max(0, MARKER_TTL_MS - (env.now() - marker.at)) : 0;
};
var recordSessionAttempt = (attempt, env = browserEnv()) => {
  safeSet(env.session, ATTEMPT_KEY, JSON.stringify({
    ...attempt,
    at: env.now()
  }));
};
var lastSessionAttempt = (env = browserEnv()) => parse(safeGet(env.session, ATTEMPT_KEY));
var resolveSessionAttempt = (env = browserEnv()) => {
  const attempt = lastSessionAttempt(env);
  if (!attempt || attempt.resolved)
    return;
  safeSet(env.session, ATTEMPT_KEY, JSON.stringify({
    ...attempt,
    resolved: true
  }));
};
var subscribeSessionActions = (listener, env = browserEnv()) => {
  const channel = env.openChannel?.() ?? null;
  if (channel) {
    channel.onmessage = (event) => {
      const data = event.data;
      if (data && typeof data === "object" && "type" in data)
        listener(data);
    };
  }
  const stopStorage = channel ? null : env.onStorage?.((event) => {
    if (event.key !== MARKER_KEY || event.newValue !== null)
      return;
    const done = parse(safeGet(env.local, DONE_KEY));
    listener({ type: "done", reason: done?.reason ?? "ended" });
  }) ?? null;
  return () => {
    if (channel) {
      channel.onmessage = null;
      channel.close();
    }
    stopStorage?.();
  };
};
var startSignInOnce = async (start, { onWaitExpired } = {}, env = browserEnv()) => {
  if (await claimSessionAction("sign-in", env)) {
    recordSessionAttempt({ reason: "sign-in" }, env);
    try {
      await start();
    } catch (err) {
      failSessionAction(env);
      throw err;
    }
    return "leading";
  }
  const stop = subscribeSessionActions((message) => {
    stop();
    clearTimeout(timer);
    if (message.type === "done")
      window.location.reload();
    else
      onWaitExpired?.();
  }, env);
  const timer = setTimeout(() => {
    stop();
    onWaitExpired?.();
  }, sessionActionWaitMs(env) || MARKER_TTL_MS);
  return "following";
};
// src/react/useCreateWorkspace.ts
import { useCallback, useState as useState2 } from "react";

// src/auth/gatekeeperOrg.ts
var slugify = (name) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);

// src/react/useCreateWorkspace.ts
var createWorkspaceFlow = async ({
  name,
  slug,
  checkAvailability,
  createWorkspace,
  refreshSession
}) => {
  const resolvedSlug = slug?.trim() || slugify(name);
  if (checkAvailability) {
    const { available } = await checkAvailability(resolvedSlug);
    if (!available) {
      throw new Error(`The handle "${resolvedSlug}" is not available. Please choose a different one.`);
    }
  }
  const org = await createWorkspace({ name, slug: resolvedSlug });
  if (refreshSession) {
    try {
      await refreshSession();
    } catch {}
  }
  return org;
};
var useCreateWorkspace = ({
  checkAvailability,
  createWorkspace,
  refreshSession
}) => {
  const [status, setStatus] = useState2("idle");
  const [error, setError] = useState2(null);
  const create = useCallback(async ({ name, slug }) => {
    setStatus("creating");
    setError(null);
    try {
      const org = await createWorkspaceFlow({
        name,
        slug,
        checkAvailability,
        createWorkspace,
        refreshSession
      });
      setStatus("done");
      return org;
    } catch (err) {
      const normalized = err instanceof Error ? err : new Error("Failed to create workspace");
      setError(normalized);
      setStatus("error");
      throw normalized;
    }
  }, [checkAvailability, createWorkspace, refreshSession]);
  const reset = useCallback(() => {
    setStatus("idle");
    setError(null);
  }, []);
  return {
    create,
    status,
    error,
    isCreating: status === "creating",
    reset
  };
};
// src/react/useIdentitySync.ts
import { useCallback as useCallback2, useEffect as useEffect2, useRef, useState as useState3 } from "react";

// src/auth/sessionStatus.ts
var needsSignIn = (status) => status === "degraded" || status === "ended";

// src/react/useIdentitySync.ts
var readIdentity = async (authBaseUrl, subject, fetchImpl, idpSessionHash) => {
  try {
    const res = await fetchImpl(`${authBaseUrl.replace(/\/+$/, "")}/api/session/current`, { credentials: "include", cache: "no-store" });
    if (res.status === 401)
      return { result: "signed-out" };
    if (!res.ok)
      return { result: "unknown" };
    const body = await res.json();
    const sub = body.data?.sub;
    if (typeof sub !== "string" || !sub)
      return { result: "unknown" };
    if (sub !== subject)
      return { result: "switched" };
    const sessionHash = body.data?.sessionHash;
    if (typeof sessionHash === "string" && sessionHash && idpSessionHash && sessionHash !== idpSessionHash) {
      return { result: "session-changed", sessionHash };
    }
    return { result: "same" };
  } catch {
    return { result: "unknown" };
  }
};
var checkIdentity = async (authBaseUrl, subject, fetchImpl = fetch, idpSessionHash) => (await readIdentity(authBaseUrl, subject, fetchImpl, idpSessionHash)).result;
var FOLLOW_COOLDOWN_MS = 60 * 1000;
var RESTORE_WINDOW_MS = 2 * 60 * 1000;
function useIdentitySync({
  authBaseUrl,
  subject,
  authStatus,
  idpSessionHash,
  onSignedOut,
  onSwitched,
  onRestore,
  recheck,
  intervalMs = 5 * 60 * 1000
}) {
  const [recovery, setRecovery] = useState3(() => subject && needsSignIn(authStatus) ? "restoring" : "idle");
  const [hasRechecked, setHasRechecked] = useState3(false);
  const latest = useRef({
    onSignedOut,
    onSwitched,
    onRestore,
    recheck
  });
  latest.current = { onSignedOut, onSwitched, onRestore, recheck };
  const isActing = useRef(false);
  const recoveryRef = useRef(recovery);
  recoveryRef.current = recovery;
  const loadedAt = useRef(Date.now());
  const recheckedSessionHash = useRef(undefined);
  const waitTimer = useRef(undefined);
  const follow = useCallback2((waitMs) => {
    setRecovery("restoring");
    clearTimeout(waitTimer.current);
    waitTimer.current = setTimeout(() => {
      setRecovery("failed");
      isActing.current = false;
    }, waitMs || MARKER_TTL_MS);
  }, []);
  const act = useCallback2(async (reason, { key, force = false } = {}) => {
    if (isActing.current && !force)
      return;
    isActing.current = true;
    if (!force && reason !== "signed-out" && sessionActionDoneSince(loadedAt.current)) {
      window.location.reload();
      return;
    }
    if (!await claimSessionAction(reason)) {
      follow(sessionActionWaitMs());
      return;
    }
    recordSessionAttempt({ reason, key });
    if (reason !== "signed-out")
      setRecovery("restoring");
    const { onSignedOut, onSwitched, onRestore } = latest.current;
    try {
      if (reason === "signed-out") {
        await onSignedOut();
        completeSessionAction(reason);
      } else if (reason === "switched") {
        await onSwitched();
      } else {
        await (onRestore ?? onSwitched)();
      }
    } catch {
      failSessionAction();
      setRecovery("failed");
      isActing.current = false;
    }
  }, [follow]);
  useEffect2(() => {
    if (!subject)
      return;
    return subscribeSessionActions((message) => {
      if (message.type === "started")
        return;
      if (!isActing.current && recoveryRef.current === "idle")
        return;
      clearTimeout(waitTimer.current);
      if (message.type === "failed") {
        setRecovery("failed");
        isActing.current = false;
      } else if (message.reason === "signed-out") {
        latest.current.onSignedOut();
      } else {
        window.location.reload();
      }
    });
  }, [subject]);
  useEffect2(() => {
    if (!subject || needsSignIn(authStatus))
      return;
    completeSessionAction("ended");
    resolveSessionAttempt();
    if (!isActing.current)
      setRecovery("idle");
  }, [subject, authStatus]);
  useEffect2(() => {
    if (!subject || !needsSignIn(authStatus))
      return;
    setRecovery((current) => current === "idle" ? "restoring" : current);
    const { recheck: recheckSession } = latest.current;
    if (authStatus === "degraded" && recheckSession && !hasRechecked) {
      recheckSession().catch(() => {
        return;
      }).finally(() => setHasRechecked(true));
      return;
    }
    const attempt = lastSessionAttempt();
    if (attempt && !attempt.resolved && attempt.reason !== "signed-out" && Date.now() - attempt.at < RESTORE_WINDOW_MS) {
      failSessionAction();
      setRecovery("failed");
      return;
    }
    act("ended");
  }, [subject, authStatus, hasRechecked, act]);
  useEffect2(() => {
    if (!authBaseUrl || !subject || needsSignIn(authStatus))
      return;
    let lastCheck = 0;
    const check = async () => {
      if (isActing.current || document.visibilityState !== "visible")
        return;
      if (Date.now() - lastCheck < 30 * 1000)
        return;
      lastCheck = Date.now();
      const { result, sessionHash } = await readIdentity(authBaseUrl, subject, fetch, idpSessionHash);
      if (result === "same" || result === "unknown")
        return;
      if (result === "session-changed") {
        const { recheck: recheckSession } = latest.current;
        if (!recheckSession || recheckedSessionHash.current === sessionHash)
          return;
        recheckedSessionHash.current = sessionHash;
        await recheckSession().catch(() => {
          return;
        });
        return;
      }
      const attempt = lastSessionAttempt();
      if (attempt?.reason === result && Date.now() - attempt.at < FOLLOW_COOLDOWN_MS) {
        return;
      }
      act(result);
    };
    check();
    const id = setInterval(check, intervalMs);
    const onVisibilityChange = () => void check();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [authBaseUrl, subject, authStatus, idpSessionHash, intervalMs, act]);
  useEffect2(() => () => clearTimeout(waitTimer.current), []);
  const signInAgain = useCallback2(() => act("ended", { force: true }), [act]);
  return { recovery, signInAgain };
}
// src/react/useRememberedAccounts.ts
import { useEffect as useEffect3, useState as useState4 } from "react";
var isRememberedAccount = (value) => {
  const account = value;
  return typeof account?.handle === "string" && account.handle.length > 0;
};
var fetchRememberedAccounts = async (authBaseUrl, fetchImpl = fetch) => {
  try {
    const res = await fetchImpl(`${authBaseUrl.replace(/\/+$/, "")}/api/session/accounts`, { credentials: "include", cache: "no-store" });
    if (!res.ok)
      return [];
    const body = await res.json();
    const accounts = body.data?.accounts;
    if (!Array.isArray(accounts))
      return [];
    return accounts.filter(isRememberedAccount).map((account) => ({
      handle: account.handle,
      name: account.name ?? null,
      email: account.email ?? null,
      image: account.image ?? null
    }));
  } catch {
    return [];
  }
};
var otherRememberedAccounts = (accounts, currentEmail) => {
  const current = currentEmail?.trim().toLowerCase();
  return accounts.filter((account) => !current || account.email?.trim().toLowerCase() !== current);
};
function useRememberedAccounts({
  authBaseUrl,
  enabled = true
}) {
  const [accounts, setAccounts] = useState4([]);
  useEffect3(() => {
    if (!authBaseUrl || !enabled) {
      setAccounts([]);
      return;
    }
    let isCurrent = true;
    let lastLookup = 0;
    const lookUp = async () => {
      if (document.visibilityState !== "visible")
        return;
      if (Date.now() - lastLookup < 30 * 1000)
        return;
      lastLookup = Date.now();
      const next = await fetchRememberedAccounts(authBaseUrl);
      if (isCurrent)
        setAccounts(next);
    };
    lookUp();
    const onVisibilityChange = () => void lookUp();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      isCurrent = false;
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [authBaseUrl, enabled]);
  return accounts;
}
// src/react/useSessionRefresh.ts
import { useEffect as useEffect4, useRef as useRef2 } from "react";
function useSessionRefresh(refreshFn, intervalMs = 4 * 60 * 1000) {
  const lastRefresh = useRef2(Date.now());
  useEffect4(() => {
    const refresh = () => {
      lastRefresh.current = Date.now();
      refreshFn();
    };
    const id = setInterval(refresh, intervalMs);
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible")
        return;
      const elapsed = Date.now() - lastRefresh.current;
      if (elapsed > intervalMs / 2) {
        refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refreshFn, intervalMs]);
}
// src/react/WorkspaceProvider.tsx
import { createContext as createContext2, use as use2, useMemo, useState as useState5 } from "react";
import { jsx as jsx6 } from "react/jsx-runtime";
var WorkspaceContext = createContext2(null);
function getDefaultWorkspace(workspaces) {
  const personalWorkspace = workspaces.find((w) => w.type === "personal");
  if (personalWorkspace)
    return personalWorkspace;
  return workspaces[0];
}
var WorkspaceProvider = ({
  children,
  workspaces
}) => {
  const isDegradedMode = workspaces.length === 0;
  const defaultWorkspace = useMemo(() => getDefaultWorkspace(workspaces), [workspaces]);
  const [currentWorkspace, setCurrentWorkspaceState] = useState5(defaultWorkspace);
  const setCurrentWorkspace = (workspaceId) => {
    const workspace = workspaces.find((w) => w.id === workspaceId);
    if (workspace)
      setCurrentWorkspaceState(workspace);
  };
  const getWorkspaceById = (workspaceId) => {
    return workspaces.find((w) => w.id === workspaceId);
  };
  const hasMultipleWorkspaces = workspaces.length > 1;
  return /* @__PURE__ */ jsx6(WorkspaceContext, {
    value: {
      workspaces,
      currentWorkspace,
      setCurrentWorkspace,
      hasMultipleWorkspaces,
      getWorkspaceById,
      isDegradedMode
    },
    children
  });
};
var useWorkspace = () => {
  return use2(WorkspaceContext);
};
export {
  AccountCreditNotice,
  EmailSuggestion,
  EventsProvider,
  ManageTeamLink,
  WorkspaceProvider as OrganizationProvider,
  RETURN_PATH_PARAM,
  SessionRecoveryNotice,
  WorkspaceProvider,
  accountUrl,
  checkIdentity,
  createWorkspaceFlow,
  fetchRememberedAccounts,
  gatekeeperOrgManageUrl,
  hubCreditsUrl,
  hubInvoicesUrl,
  hubManageUrl,
  hubPlanUrl,
  hubPrivacyUrl,
  otherRememberedAccounts,
  safeReturnPath,
  startSignInOnce,
  useCreateWorkspace,
  useEvents,
  useIdentitySync,
  useWorkspace as useOrganization,
  useRememberedAccounts,
  useSessionRefresh,
  useWorkspace,
  validateReturnSearch,
  workspacesUrl
};
