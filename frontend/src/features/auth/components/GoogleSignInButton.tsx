import React, { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: "standard" | "icon";
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with" | "signin";
              shape?: "rectangular" | "pill" | "circle" | "square";
              logo_alignment?: "left" | "center";
              width?: number;
            }
          ) => void;
          prompt: (momentListener?: (notification: {
            isNotDisplayed?: () => boolean;
            isSkippedMoment?: () => boolean;
            isDismissedMoment?: () => boolean;
            getDismissedReason?: () => string;
          }) => void) => void;
        };
      };
    };
  }
}

interface Props {
  clientId?: string | null;
  loading: boolean;
  onCredential: (credential: string) => void;
  onError: (message: string) => void;
}

const GIS_SCRIPT_ID = "google-identity-services-script";

export const GoogleSignInButton: React.FC<Props> = ({
  clientId,
  loading,
  onCredential,
  onError,
}) => {
  const effectiveClientId =
    (clientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || "").trim();
  const renderedRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const [gisReady, setGisReady] = useState(false);

  useEffect(() => {
    if (!effectiveClientId || effectiveClientId.includes("your_google_oauth_client_id")) {
      setGisReady(false);
      return;
    }

    let cancelled = false;

    const initGoogle = () => {
      if (cancelled || !window.google?.accounts?.id) return;
      try {
        window.google.accounts.id.initialize({
          client_id: effectiveClientId,
          callback: (resp) => {
            if (resp.credential) {
              callbackRef.current(resp.credential);
            } else {
              onErrorRef.current("Google sign-in was cancelled before completing.");
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });

        if (renderedRef.current) {
          renderedRef.current.innerHTML = "";
          window.google.accounts.id.renderButton(renderedRef.current, {
            type: "standard",
            theme: "outline",
            size: "large",
            text: "continue_with",
            shape: "pill",
            logo_alignment: "center",
            width: 368,
          });
        }
        setGisReady(true);
      } catch {
        setGisReady(false);
      }
    };

    if (window.google?.accounts?.id) {
      initGoogle();
      return () => {
        cancelled = true;
      };
    }

    let script = document.getElementById(GIS_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = GIS_SCRIPT_ID;
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", initGoogle);
    return () => {
      cancelled = true;
      script?.removeEventListener("load", initGoogle);
    };
  }, [effectiveClientId]);

  const handleFallbackClick = () => {
    if (!effectiveClientId || effectiveClientId.includes("your_google_oauth_client_id")) {
      onError(
        "Google OAuth Client ID is not configured yet. Set GOOGLE_OAUTH_CLIENT_ID and VITE_GOOGLE_CLIENT_ID from Google Cloud Console."
      );
      return;
    }

    if (window.google?.accounts?.id) {
      window.google.accounts.id.prompt((notification) => {
        if (notification.isDismissedMoment?.()) {
          const reason = notification.getDismissedReason?.();
          if (reason !== "credential_returned") {
            onError("Google Sign-In prompt was closed. Please try again.");
          }
        } else if (notification.isNotDisplayed?.() || notification.isSkippedMoment?.()) {
          onError(
            "Unable to open Google account selector. Verify Authorized JavaScript Origins in Google Cloud Console."
          );
        }
      });
    } else {
      onError("Google Sign-In script could not load. Check network access and try again.");
    }
  };

  const showGisButton = Boolean(gisReady && effectiveClientId);

  return (
    <div className="w-full">
      <div className={showGisButton ? "relative flex flex-col items-center" : "hidden"}>
        <div
          ref={renderedRef}
          data-testid="google-gis-button"
          className={`flex min-h-[44px] w-full items-center justify-center overflow-hidden rounded-full ${
            loading ? "pointer-events-none opacity-60" : ""
          }`}
        />
        {loading && (
          <div className="mt-2 inline-flex items-center gap-2 text-xs text-zinc-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Verifying Google account...</span>
          </div>
        )}
      </div>

      {!showGisButton && (
        <button
          type="button"
          data-testid="google-signin-button"
          disabled={loading}
          onClick={handleFallbackClick}
          className="flex h-[46px] w-full items-center justify-center gap-3 rounded-full border border-white/25 bg-white px-5 text-sm font-semibold text-[#1F1F1F] shadow-[0_10px_30px_rgba(255,255,255,0.16)] transition duration-200 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-65"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#1F1F1F]" />
          ) : (
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.02v3.14C3.05 21.2 7.21 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.03 14.02c-.25-.73-.39-1.52-.39-2.32s.14-1.59.39-2.32V6.24H1.02A11.98 11.98 0 0 0 0 11.7c0 1.94.46 3.77 1.02 5.46l4.01-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.65c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.09 15.3 0 12 0 7.21 0 3.05 2.8 1.02 6.86l4.01 3.14C6.01 6.84 8.76 4.65 12 4.65Z"
              />
            </svg>
          )}
          <span>{loading ? "Connecting Google..." : "Continue with Google"}</span>
        </button>
      )}
    </div>
  );
};
