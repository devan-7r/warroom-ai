import React, { useEffect, useRef, useState } from "react";
import { LogOut } from "lucide-react";
import type { AuthUser } from "@/shared/types/warroom";

interface UserProfileMenuProps {
  user: AuthUser;
  onLogout: () => void | Promise<void>;
  placement?: "bottom-right" | "top-left";
  compact?: boolean;
}

export const UserProfileMenu: React.FC<UserProfileMenuProps> = ({
  user,
  onLogout,
  placement = "bottom-right",
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const initial = String(user.full_name || user.email || "U").charAt(0).toUpperCase();
  const popoverPosition =
    placement === "top-left" ? "bottom-full left-0 mb-2" : "top-full right-0 mt-2";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open profile menu"
        aria-expanded={open}
        aria-haspopup="menu"
        className={
          compact
            ? "flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/[0.08] transition hover:border-white/40 hover:bg-white/[0.15]"
            : "inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] py-1 pl-1.5 pr-3.5 transition hover:border-white/30 hover:bg-white/[0.12]"
        }
      >
        {user.picture_url ? (
          <img
            src={user.picture_url}
            alt={user.full_name}
            referrerPolicy="no-referrer"
            className="h-6 w-6 shrink-0 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-[10px] font-bold text-black">
            {initial}
          </span>
        )}
        {!compact && (
          <span className="max-w-[130px] truncate text-xs font-medium text-zinc-200">
            {user.full_name}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute ${popoverPosition} z-50 w-60 rounded-2xl border border-white/15 bg-[#121215]/95 p-3 shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl`}
        >
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
            {user.picture_url ? (
              <img
                src={user.picture_url}
                alt={user.full_name}
                referrerPolicy="no-referrer"
                className="h-9 w-9 shrink-0 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-black">
                {initial}
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">{user.full_name}</div>
              <div className="truncate text-[11px] text-zinc-400">{user.email}</div>
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            aria-label="Log out"
            onClick={() => {
              setOpen(false);
              void onLogout();
            }}
            className="mt-2 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-zinc-200 transition hover:bg-white/[0.1] hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Log out</span>
          </button>
        </div>
      )}
    </div>
  );
};
