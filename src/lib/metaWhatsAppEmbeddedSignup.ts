/**
 * Real Meta WhatsApp Business Cloud API Embedded Signup integration.
 *
 * Uses the official Facebook JavaScript SDK (`https://connect.facebook.net/en_US/sdk.js`)
 * with `FB.login` authorization-code response flow and a strictly origin-validated
 * `window.message` listener for `WA_EMBEDDED_SIGNUP` session events.
 *
 * Security notes:
 * - Only public Meta identifiers (App ID, Embedded Signup Config ID) live in frontend code.
 * - Never embeds META_APP_SECRET or exchanges OAuth codes in the browser.
 * - Never persists authorization codes or tokens in storage or browser logs.
 */

export const META_APP_ID: string =
  (import.meta.env.VITE_META_APP_ID as string | undefined)?.trim() ||
  '1907156357318106';

export const META_WHATSAPP_CONFIG_ID: string =
  (import.meta.env.VITE_META_WHATSAPP_CONFIG_ID as string | undefined)?.trim() ||
  '2998100700553246';

export const META_GRAPH_API_VERSION: string =
  (import.meta.env.VITE_META_GRAPH_API_VERSION as string | undefined)?.trim() ||
  'v22.0';

const META_SDK_SCRIPT_ID = 'facebook-jssdk';
const META_SDK_SRC = 'https://connect.facebook.net/en_US/sdk.js';

/**
 * Exact allowlist of official Meta origins that emit `WA_EMBEDDED_SIGNUP` window messages.
 */
const ALLOWED_META_ORIGINS = new Set<string>([
  'https://www.facebook.com',
  'https://web.facebook.com',
  'https://business.facebook.com',
]);

export interface MetaWhatsAppSessionInfo {
  waba_id: string;
  phone_number_id: string;
  business_id?: string;
  display_phone_number?: string;
  business_name?: string;
}

export interface WhatsAppEmbeddedSignupPayload extends MetaWhatsAppSessionInfo {
  code: string;
}

export type WhatsAppEmbeddedSignupErrorCode =
  | 'sdk_load_failed'
  | 'cancelled'
  | 'incomplete_session'
  | 'missing_code'
  | 'meta_error'
  | 'timeout';

export class WhatsAppEmbeddedSignupError extends Error {
  public readonly code: WhatsAppEmbeddedSignupErrorCode;

  constructor(code: WhatsAppEmbeddedSignupErrorCode, message: string) {
    super(message);
    this.name = 'WhatsAppEmbeddedSignupError';
    this.code = code;
  }
}

interface FacebookLoginAuthResponse {
  code?: string;
  accessToken?: string;
  userID?: string;
}

interface FacebookLoginResponse {
  status?: string;
  authResponse?: FacebookLoginAuthResponse | null;
}

interface FacebookLoginOptions {
  config_id: string;
  response_type: 'code';
  override_default_response_type: true;
  extras: Record<string, unknown>;
}

interface FacebookSdk {
  init: (params: {
    appId: string;
    autoLogAppEvents: boolean;
    xfbml: boolean;
    version: string;
  }) => void;
  login: (
    callback: (response: FacebookLoginResponse) => void,
    options: FacebookLoginOptions
  ) => void;
}

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

let sdkLoadPromise: Promise<FacebookSdk> | null = null;
let sdkInitialized = false;

function initFacebookSdkInstance(fb: FacebookSdk): FacebookSdk {
  if (!sdkInitialized) {
    fb.init({
      appId: META_APP_ID,
      autoLogAppEvents: true,
      xfbml: false,
      version: META_GRAPH_API_VERSION,
    });
    sdkInitialized = true;
  }
  return fb;
}

export function isMetaFacebookSdkReady(): boolean {
  return typeof window !== 'undefined' && Boolean(window.FB) && sdkInitialized;
}

/**
 * Loads and initializes the official Facebook JavaScript SDK once.
 * Safe to call repeatedly; concurrent callers share the same promise.
 */
export function loadMetaFacebookSdk(): Promise<FacebookSdk> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      new WhatsAppEmbeddedSignupError(
        'sdk_load_failed',
        'Meta Embedded Signup can only run in a browser environment.'
      )
    );
  }

  if (window.FB) {
    try {
      return Promise.resolve(initFacebookSdkInstance(window.FB));
    } catch (err: any) {
      return Promise.reject(
        new WhatsAppEmbeddedSignupError(
          'sdk_load_failed',
          err?.message || 'Failed to initialize the Meta JavaScript SDK.'
        )
      );
    }
  }

  if (sdkLoadPromise) {
    return sdkLoadPromise;
  }

  sdkLoadPromise = new Promise<FacebookSdk>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      sdkLoadPromise = null;
      reject(
        new WhatsAppEmbeddedSignupError(
          'sdk_load_failed',
          'Meta JavaScript SDK timed out while loading. Please disable strict ad/tracker blockers for facebook.net and try again.'
        )
      );
    }, 15000);

    const finishSuccess = (fb: FacebookSdk) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      try {
        resolve(initFacebookSdkInstance(fb));
      } catch (err: any) {
        sdkLoadPromise = null;
        reject(
          new WhatsAppEmbeddedSignupError(
            'sdk_load_failed',
            err?.message || 'Failed to initialize the Meta JavaScript SDK.'
          )
        );
      }
    };

    const finishError = (message: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      sdkLoadPromise = null;
      reject(new WhatsAppEmbeddedSignupError('sdk_load_failed', message));
    };

    const previousAsyncInit = window.fbAsyncInit;
    window.fbAsyncInit = () => {
      if (typeof previousAsyncInit === 'function') {
        try {
          previousAsyncInit();
        } catch {
          // Ignore errors from unrelated init hooks
        }
      }
      if (window.FB) {
        finishSuccess(window.FB);
      } else {
        finishError('Meta JavaScript SDK loaded but FB object was unavailable.');
      }
    };

    const existingScript = document.getElementById(
      META_SDK_SCRIPT_ID
    ) as HTMLScriptElement | null;

    if (existingScript) {
      if (window.FB) {
        finishSuccess(window.FB);
      }
      return;
    }

    const script = document.createElement('script');
    script.id = META_SDK_SCRIPT_ID;
    script.src = META_SDK_SRC;
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.onerror = () => {
      existingScript?.remove?.();
      script.remove();
      finishError(
        'Unable to load the Meta JavaScript SDK. Please check your internet connection or tracker blocker and try again.'
      );
    };

    const firstScript = document.getElementsByTagName('script')[0];
    if (firstScript?.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      document.head.appendChild(script);
    }
  });

  return sdkLoadPromise;
}

function readOptionalNonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

interface ParsedMetaSignupEvent {
  kind: 'finish' | 'cancel' | 'error';
  waba_id?: string;
  phone_number_id?: string;
  business_id?: string;
  display_phone_number?: string;
  business_name?: string;
  current_step?: string;
  error_message?: string;
  rawEventName?: string;
}

/**
 * Validates and parses an incoming `window.message` event from Meta's Embedded Signup popup.
 * Returns null if the message is not a valid `WA_EMBEDDED_SIGNUP` payload from an allowed Meta origin.
 */
function parseWhatsAppEmbeddedSignupMessage(
  event: MessageEvent
): ParsedMetaSignupEvent | null {
  if (!event.origin || !ALLOWED_META_ORIGINS.has(event.origin)) {
    return null;
  }

  let parsed: unknown = event.data;
  if (typeof parsed === 'string') {
    const trimmed = parsed.trim();
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
      return null;
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  if (record.type !== 'WA_EMBEDDED_SIGNUP') {
    return null;
  }

  const eventName =
    typeof record.event === 'string' ? record.event.trim().toUpperCase() : '';
  const dataObj =
    record.data && typeof record.data === 'object'
      ? (record.data as Record<string, unknown>)
      : record;

  if (
    eventName === 'FINISH' ||
    eventName === 'FINISH_ONLY_WABA' ||
    eventName === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'
  ) {
    return {
      kind: 'finish',
      rawEventName: eventName,
      waba_id: readOptionalNonEmptyString(dataObj.waba_id ?? record.waba_id),
      phone_number_id: readOptionalNonEmptyString(
        dataObj.phone_number_id ?? record.phone_number_id
      ),
      business_id: readOptionalNonEmptyString(
        dataObj.business_id ?? record.business_id
      ),
      display_phone_number:
        readOptionalNonEmptyString(dataObj.display_phone_number) ||
        readOptionalNonEmptyString(dataObj.phone_number) ||
        readOptionalNonEmptyString(record.display_phone_number),
      business_name:
        readOptionalNonEmptyString(dataObj.business_name) ||
        readOptionalNonEmptyString(dataObj.display_name) ||
        readOptionalNonEmptyString(dataObj.verified_name) ||
        readOptionalNonEmptyString(record.business_name),
    };
  }

  if (eventName === 'CANCEL') {
    return {
      kind: 'cancel',
      rawEventName: eventName,
      current_step: readOptionalNonEmptyString(dataObj.current_step),
    };
  }

  if (eventName === 'ERROR') {
    return {
      kind: 'error',
      rawEventName: eventName,
      error_message:
        readOptionalNonEmptyString(dataObj.error_message) ||
        readOptionalNonEmptyString(dataObj.message),
    };
  }

  return null;
}

export interface ActiveWhatsAppSignupHandle {
  promise: Promise<WhatsAppEmbeddedSignupPayload>;
  cancel: () => void;
}

/**
 * Launches Meta's official WhatsApp Embedded Signup flow via `FB.login` and coordinates:
 * 1. The `FB.login` callback returning `response.authResponse.code`
 * 2. The `WA_EMBEDDED_SIGNUP` `window.message` event returning `waba_id` and `phone_number_id`
 *
 * Arrival order is not assumed: whichever arrives first is held until the other completes.
 * Must be invoked directly from a user click handler once the SDK is loaded to avoid popup blocking.
 */
export function startWhatsAppEmbeddedSignup(): ActiveWhatsAppSignupHandle {
  let cleanupFn: (() => void) | null = null;
  let rejectFn: ((reason?: unknown) => void) | null = null;
  let settled = false;

  const promise = new Promise<WhatsAppEmbeddedSignupPayload>((resolve, reject) => {
    rejectFn = reject;

    if (typeof window === 'undefined' || !window.FB) {
      settled = true;
      reject(
        new WhatsAppEmbeddedSignupError(
          'sdk_load_failed',
          'Meta JavaScript SDK is not ready yet. Please wait a moment and click Connect again.'
        )
      );
      return;
    }

    initFacebookSdkInstance(window.FB);

    let authCode: string | null = null;
    let loginCompleted = false;
    let loginFailedReason: {
      code: WhatsAppEmbeddedSignupErrorCode;
      message: string;
    } | null = null;

    let sessionInfo: MetaWhatsAppSessionInfo | null = null;
    let sessionEventOutcome: {
      code: WhatsAppEmbeddedSignupErrorCode;
      message: string;
    } | null = null;

    let sessionGraceTimer: number | null = null;
    let cancelGraceTimer: number | null = null;

    const cleanup = () => {
      window.removeEventListener('message', handleWindowMessage);
      if (sessionGraceTimer !== null) {
        window.clearTimeout(sessionGraceTimer);
        sessionGraceTimer = null;
      }
      if (cancelGraceTimer !== null) {
        window.clearTimeout(cancelGraceTimer);
        cancelGraceTimer = null;
      }
    };
    cleanupFn = cleanup;

    const settleResolve = (payload: WhatsAppEmbeddedSignupPayload) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(payload);
    };

    const settleReject = (
      code: WhatsAppEmbeddedSignupErrorCode,
      message: string
    ) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new WhatsAppEmbeddedSignupError(code, message));
    };

    const evaluateState = () => {
      if (settled) return;

      // Both required pieces arrived -> proceed to backend exchange
      if (authCode && sessionInfo) {
        settleResolve({
          code: authCode,
          waba_id: sessionInfo.waba_id,
          phone_number_id: sessionInfo.phone_number_id,
          business_id: sessionInfo.business_id,
          display_phone_number: sessionInfo.display_phone_number,
          business_name: sessionInfo.business_name,
        });
        return;
      }

      // If Meta reported an explicit signup error or cancellation in the session event
      if (sessionEventOutcome && loginCompleted) {
        settleReject(sessionEventOutcome.code, sessionEventOutcome.message);
        return;
      }

      // If FB.login finished without an authorization code
      if (loginCompleted && !authCode && loginFailedReason) {
        if (cancelGraceTimer === null) {
          cancelGraceTimer = window.setTimeout(() => {
            if (settled) return;
            if (sessionEventOutcome) {
              settleReject(sessionEventOutcome.code, sessionEventOutcome.message);
            } else if (loginFailedReason) {
              settleReject(loginFailedReason.code, loginFailedReason.message);
            }
          }, 500);
        }
        return;
      }

      // If FB.login succeeded with a code, wait briefly for WA_EMBEDDED_SIGNUP session info
      if (loginCompleted && authCode && !sessionInfo && sessionGraceTimer === null) {
        sessionGraceTimer = window.setTimeout(() => {
          if (settled) return;
          if (sessionEventOutcome) {
            settleReject(sessionEventOutcome.code, sessionEventOutcome.message);
            return;
          }
          settleReject(
            'incomplete_session',
            'Meta authorization completed, but WhatsApp Business Account and phone number details were not received. Please retry and complete phone number selection in the Meta window.'
          );
        }, 15000);
      }
    };

    const handleWindowMessage = (event: MessageEvent) => {
      const parsed = parseWhatsAppEmbeddedSignupMessage(event);
      if (!parsed) return;

      if (parsed.kind === 'finish') {
        console.info('[WhatsApp Embedded Signup] Session event received:', {
          event: parsed.rawEventName,
          hasWabaId: Boolean(parsed.waba_id),
          hasPhoneNumberId: Boolean(parsed.phone_number_id),
          hasBusinessId: Boolean(parsed.business_id),
          hasDisplayPhoneNumber: Boolean(parsed.display_phone_number),
          hasBusinessName: Boolean(parsed.business_name),
        });

        if (parsed.waba_id && parsed.phone_number_id) {
          sessionInfo = {
            waba_id: parsed.waba_id,
            phone_number_id: parsed.phone_number_id,
            business_id: parsed.business_id,
            display_phone_number: parsed.display_phone_number,
            business_name: parsed.business_name,
          };
          sessionEventOutcome = null;
        } else if (parsed.waba_id && !parsed.phone_number_id) {
          sessionEventOutcome = {
            code: 'incomplete_session',
            message:
              'A WhatsApp Business Account was selected, but no WhatsApp phone number was completed during Meta signup. Please retry and select or add a phone number.',
          };
        } else {
          sessionEventOutcome = {
            code: 'incomplete_session',
            message:
              'Meta did not return a WhatsApp Business Account ID and phone number ID. Please complete all steps in the Meta signup window.',
          };
        }
        evaluateState();
        return;
      }

      if (parsed.kind === 'cancel') {
        console.info('[WhatsApp Embedded Signup] Session event received:', {
          event: parsed.rawEventName,
          currentStep: parsed.current_step ?? null,
        });

        const stepNote = parsed.current_step
          ? ` (closed at step: ${parsed.current_step})`
          : '';
        sessionEventOutcome = {
          code: 'cancelled',
          message: `WhatsApp Embedded Signup was cancelled before completion${stepNote}. You can try again whenever you are ready.`,
        };
        if (loginCompleted) {
          evaluateState();
        }
        return;
      }

      if (parsed.kind === 'error') {
        console.warn('[WhatsApp Embedded Signup] Session error event received:', {
          event: parsed.rawEventName,
          errorMessage: parsed.error_message ?? null,
        });

        sessionEventOutcome = {
          code: 'meta_error',
          message:
            parsed.error_message ||
            'Meta reported an error during WhatsApp Embedded Signup. Please try again.',
        };
        if (loginCompleted) {
          evaluateState();
        }
      }
    };

    window.addEventListener('message', handleWindowMessage);

    // Note: Facebook SDK requires a synchronous (non-async) callback passed to FB.login.
    const fbLoginCallback = (response: FacebookLoginResponse) => {
      loginCompleted = true;
      const code = readOptionalNonEmptyString(response?.authResponse?.code);
      const hasAuthResponse = Boolean(response?.authResponse);
      const hasCode = Boolean(code);

      console.info('[WhatsApp Embedded Signup] FB.login callback:', {
        status: response?.status ?? 'missing',
        hasAuthResponse,
        hasCode,
      });

      if (code) {
        authCode = code;
        loginFailedReason = null;
      } else if (response?.status === 'unknown' || !hasAuthResponse) {
        loginFailedReason = {
          code: 'cancelled',
          message:
            'The Meta signup window was closed before authorization completed. Click Connect with Meta to try again.',
        };
      } else {
        loginFailedReason = {
          code: 'missing_code',
          message:
            'Meta did not return an authorization code. Please ensure you approve WhatsApp Business permissions and try again.',
        };
      }

      evaluateState();
    };

    try {
      const loginOptions: FacebookLoginOptions = {
        config_id: META_WHATSAPP_CONFIG_ID,
        response_type: 'code',
        override_default_response_type: true,
        extras: {},
      };

      console.info('[WhatsApp Embedded Signup] Launching FB.login:', {
        configId: loginOptions.config_id,
        responseType: loginOptions.response_type,
        overrideDefaultResponseType: loginOptions.override_default_response_type,
        graphApiVersion: META_GRAPH_API_VERSION,
      });

      window.FB.login(fbLoginCallback, loginOptions);
    } catch (err: any) {
      settleReject(
        'meta_error',
        err?.message ||
          'Could not launch the Meta WhatsApp Embedded Signup window. Please allow popups for this site and try again.'
      );
    }
  });

  return {
    promise,
    cancel: () => {
      if (settled) return;
      settled = true;
      cleanupFn?.();
      rejectFn?.(
        new WhatsAppEmbeddedSignupError(
          'cancelled',
          'WhatsApp Embedded Signup was cancelled.'
        )
      );
    },
  };
}
