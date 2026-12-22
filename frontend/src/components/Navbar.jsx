import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { NavLink, useNavigate } from "react-router-dom";
import Logo from "./Logo";
import { CAMPUS_ORDER, CAMPUS_THEMES } from "../data/campusThemes";
import { useCampusTheme } from "../hooks/useCampusTheme";
import { supabase } from "../lib/supabaseClient";
import { apiFetch } from "../lib/apiClient";
import { useCart } from "../hooks/useCart";
import { useUnread } from "./MessageAlerts";
import NotificationBell from "./NotificationBell";
import "../styles/navbar-mobile.css";

export default function Navbar() {
  const { mode, toggleMode, campus, setCampus, theme } = useCampusTheme();
  const { count: cartCount } = useCart();
  const unread = useUnread();
  const navigate = useNavigate();
  const [session, setSession] = useState(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false); // hamburger menu on small screens
  const [campusOpen, setCampusOpen] = useState(false); // campus dropdown
  const campusRef = useRef(null);
  const [profileOpen, setProfileOpen] = useState(false); // avatar dropdown
  const [userName, setUserName] = useState("");
  const profileRef = useRef(null);
  const avatarRef = useRef(null);
  const [avatarInk, setAvatarInk] = useState(""); // letter color picked for contrast

  // close the avatar dropdown when clicking anywhere else
  useEffect(() => {
    function onDown(e) {
      if (profileRef.current && !profileRef.current.contains(e.target))
        setProfileOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // keep the circle's color, but pick white or dark letters so they are always easy to read
  useEffect(() => {
    const t = setTimeout(() => {
      const el = avatarRef.current;
      if (!el) return;
      const m = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
      if (!m || m.length < 3) return;
      const [r, g, b] = m.slice(0, 3).map(Number);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      setAvatarInk(lum > 0.6 ? "#14182b" : "#ffffff");
    }, 60);
    return () => clearTimeout(t);
  }, [campus, mode, session]);

  // get the logged in person's name, for the letter on their avatar
  useEffect(() => {
    if (!session) {
      setUserName("");
      return;
    }
    apiFetch("/auth/me", {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then((me) => setUserName(me?.name || ""))
      .catch(() => {});
  }, [session?.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // close the campus dropdown when clicking anywhere else
  useEffect(() => {
    function onDown(e) {
      if (campusRef.current && !campusRef.current.contains(e.target))
        setCampusOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  // stop the page behind the menu from scrolling while it is open
  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  // Check if someone's already logged in when the page loads
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
    });

    // Keep this in sync automatically after sign in / sign out without refreshing the page
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        setSession(newSession);
      },
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleSignOut() {
    await supabase.auth.signOut();
    setConfirmSignOut(false);
    navigate("/");
  }

  // initials from first and last name (falls back to the email)
  const nameParts = (userName || session?.user?.email?.split("@")[0] || "?")
    .trim()
    .split(/\s+/);
  const initials = (
    nameParts[0].charAt(0) +
    (nameParts.length > 1 ? nameParts[nameParts.length - 1].charAt(0) : "")
  ).toUpperCase();

  const navLinkClass = ({ isActive }) =>
    "mp-link nav-link" + (isActive ? " mp-on active" : "");

  return (
    <>
      <header className="mp-root mp-topbar">
        <div className="mp-nav">
          <NavLink to="/" style={{ textDecoration: "none", color: "inherit" }}>
            <Logo />
          </NavLink>

          <nav className="mp-links">
            <NavLink to="/about" className={navLinkClass}>
              About
            </NavLink>
            <NavLink to="/browse" className={navLinkClass}>
              Browse
            </NavLink>
            <NavLink to="/wanted" className={navLinkClass}>
              Requests
            </NavLink>
            <NavLink
              to="/messages"
              className={navLinkClass}
              style={{ position: "relative" }}
            >
              Messages
              {/* red badge with the number of unread messages */}
              {unread > 0 && (
                <span className="mp-badge">{unread > 9 ? "9+" : unread}</span>
              )}
            </NavLink>
            <NavLink to="/profile" className={navLinkClass}>
              Profile
            </NavLink>
            <NavLink to="/analytics" className={navLinkClass}>
              Dashboard
            </NavLink>
            <NavLink to="/guide" className={navLinkClass}>
              Guide
            </NavLink>
          </nav>

          <div className="mp-right topbar-right">
            {/* campus picker (changes the whole site's colors) */}
            <div style={{ position: "relative" }} ref={campusRef}>
              <button
                className="mp-pill-select"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={campusOpen}
                onClick={() => setCampusOpen((v) => !v)}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11z" />
                  <circle cx="12" cy="10" r="2.5" />
                </svg>
                <span className="mp-pill-label">{theme.full}</span>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {campusOpen && (
                <div
                  className="mp-cmenu"
                  role="listbox"
                  aria-label="Choose campus"
                >
                  {CAMPUS_ORDER.map((key) => {
                    const c = CAMPUS_THEMES[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        role="option"
                        aria-selected={key === campus}
                        className={
                          "mp-cmenu-item" + (key === campus ? " mp-on" : "")
                        }
                        onClick={() => {
                          setCampus(key);
                          setCampusOpen(false);
                        }}
                      >
                        <span
                          className="mp-dot"
                          style={{ background: c.primary }}
                        />
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: "block", fontWeight: 700 }}>
                            {c.full}
                          </span>
                          <span
                            style={{
                              display: "block",
                              fontSize: 12,
                              color: "var(--mp-mute)",
                            }}
                          >
                            {c.borough || "All campuses"}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              className="mp-icon-btn"
              aria-label="Toggle dark mode"
              onClick={toggleMode}
            >
              {mode === "dark" ? (
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M20.5 14.6A8.6 8.6 0 1 1 9.4 3.5a7 7 0 0 0 11.1 11.1z" />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                >
                  <circle cx="12" cy="12" r="4.2" />
                  <path d="M12 2.5v2.4M12 19.1v2.4M4.2 4.2l1.7 1.7M18.1 18.1l1.7 1.7M2.5 12h2.4M19.1 12h2.4M4.2 19.8l1.7-1.7M18.1 5.9l1.7-1.7" />
                </svg>
              )}
            </button>

            {/* notification bell with the number of new things */}
            <NotificationBell />

            {/* cart button with the number of items in it */}
            <NavLink
              to="/cart"
              className="mp-icon-btn cart-nav"
              aria-label={`Cart, ${cartCount} items`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 8h12l-1 12H7L6 8z" />
                <path d="M9 8a3 3 0 0 1 6 0" />
              </svg>
              {cartCount > 0 && <span className="mp-badge">{cartCount}</span>}
            </NavLink>

            {session ? (
              /* avatar with the first letter of their name; opens View profile and Sign out */
              <div style={{ position: "relative" }} ref={profileRef}>
                <button
                  type="button"
                  className="mp-avatar"
                  ref={avatarRef}
                  aria-label="Account menu"
                  aria-haspopup="menu"
                  aria-expanded={profileOpen}
                  onClick={() => setProfileOpen((v) => !v)}
                  style={{
                    width: 40,
                    height: 40,
                    border: 0,
                    cursor: "pointer",
                    fontSize: 15,
                    fontFamily: "inherit",
                    ...(avatarInk ? { color: avatarInk } : {}),
                  }}
                >
                  {initials}
                </button>
                {profileOpen && (
                  <div
                    className="mp-cmenu"
                    role="menu"
                    style={{ left: "auto", right: 0, top: 48, width: 220 }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      className="mp-cmenu-item"
                      onClick={() => {
                        setProfileOpen(false);
                        navigate("/profile");
                      }}
                    >
                      View profile
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="mp-cmenu-item"
                      style={{ color: "var(--mp-bad)" }}
                      onClick={() => {
                        setProfileOpen(false);
                        setConfirmSignOut(true);
                      }}
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                className="mp-btn mp-btn-ghost"
                onClick={() => navigate("/login")}
              >
                Log In
              </button>
            )}

            {/* hamburger button, only shows on small screens */}
            <button
              className="mp-icon-btn hamburger"
              aria-label="Menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path
                  d={
                    menuOpen
                      ? "M6 6l12 12M18 6L6 18"
                      : "M4 7h16M4 12h16M4 17h16"
                  }
                />
              </svg>
            </button>
          </div>
        </div>

        {/* the same links as the top bar, as a dropdown for small screens */}
        {menuOpen && (
          <nav className="mobile-menu" onClick={() => setMenuOpen(false)}>
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/about" className={navLinkClass}>
              About
            </NavLink>
            <NavLink to="/browse" className={navLinkClass}>
              Browse
            </NavLink>
            <NavLink to="/wanted" className={navLinkClass}>
              Requests
            </NavLink>
            <NavLink to="/messages" className={navLinkClass}>
              Messages
              {unread > 0 && (
                <span className="menu-badge">{unread > 9 ? "9+" : unread}</span>
              )}
            </NavLink>
            <NavLink to="/profile" className={navLinkClass}>
              Profile
            </NavLink>
            <NavLink to="/analytics" className={navLinkClass}>
              Dashboard
            </NavLink>
            <NavLink to="/guide" className={navLinkClass}>
              Guide
            </NavLink>

            {/* things that are hidden from the top bar on phones */}
            <div className="menu-actions">
              <button
                type="button"
                className="menu-action"
                onClick={toggleMode}
              >
                {mode === "dark" ? "Light mode" : "Dark mode"}
              </button>
              {session ? (
                <button
                  type="button"
                  className="menu-action"
                  onClick={() => setConfirmSignOut(true)}
                >
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  className="menu-action"
                  onClick={() => navigate("/login")}
                >
                  Log In
                </button>
              )}
            </div>
          </nav>
        )}
      </header>

      {confirmSignOut &&
        createPortal(
          <div
            className="mp-root cm-modal-overlay"
            onClick={() => setConfirmSignOut(false)}
          >
            <div
              className="cm-modal cm-modal-small"
              role="alertdialog"
              aria-modal="true"
              aria-label="Confirm sign out"
              onClick={(e) => e.stopPropagation()}
            >
              <h3>Sign out?</h3>
              <p className="cm-modal-sub">Are you sure you want to sign out?</p>
              <div className="cm-modal-actions">
                <button
                  type="button"
                  className="cm-modal-btn"
                  onClick={() => setConfirmSignOut(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="cm-modal-btn cm-modal-btn-primary"
                  onClick={handleSignOut}
                >
                  Yes, sign out
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
