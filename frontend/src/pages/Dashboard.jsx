import { useState, useEffect } from "react";
import { useSearchParams, useNavigate, Navigate } from "react-router-dom";
import { CAMPUS_ORDER, CAMPUS_THEMES } from "../data/campusThemes";
import { useCampusTheme } from "../hooks/useCampusTheme";
import { useShopAll } from "../hooks/useShopAll";
import { supabase } from "../lib/supabaseClient";
import { apiFetch } from "../lib/apiClient";
import { createTempClient } from "../lib/tempSupabase";
import SellerFeedback from "../components/SellerFeedback";
import FollowStats from "../components/FollowStats";
import PayoutSetup from "../components/PayoutSetup";

import LiveMessagesTab from "../components/LiveMessages";
import MyOrders from "../components/MyOrders";
import MyListings from "../components/MyListings";

// turns "sanila.chowdhury27@stu-mail..." into "Sanila Chowdhury"
function nameFromEmail(email) {
  return email
    .split("@")[0]
    .replace(/[0-9]/g, "")
    .split(/[._-]/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

// turns "2027-05" into "May 2027"
function formatGraduation(value) {
  if (!value) return "";
  const [year, month] = value.split("-");
  const date = new Date(Number(year), Number(month) - 1);
  return date.toLocaleString("en-US", { month: "long", year: "numeric" });
}

// turns "janedoe@gmail.com" into "ja*****@gmail.com"
function maskEmail(email) {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 2)}${"*".repeat(Math.max(name.length - 2, 1))}@${domain}`;
}

// lets a student save a personal email, so they can still log in after
// their CUNY stu-mail stops working
function BackupEmailSection({ saved, onSaved }) {
  const [editing, setEditing] = useState(!saved);
  const [step, setStep] = useState("form"); // "form" | "code"
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // throwaway client so the real login is never touched (see lib/tempSupabase.js)
  const [tempClient] = useState(() => createTempClient());

  async function getToken() {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token;
  }

  async function handleSendCode(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const token = await getToken();

      // the backend checks the email is allowed before we send anything to it
      await apiFetch("/auth/backup-email/check", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ backupEmail: email }),
      });

      const { error: otpError } = await tempClient.auth.signInWithOtp({
        email: email.trim(),
      });
      if (otpError) throw otpError;

      setStep("code");
    } catch (err) {
      setError(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      // prove they own the backup email
      const { data, error: verifyError } = await tempClient.auth.verifyOtp({
        email: email.trim(),
        token: code,
        type: "email",
      });
      if (verifyError) throw verifyError;

      const token = await getToken();
      const result = await apiFetch("/auth/backup-email/save", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ backupToken: data.session.access_token }),
      });

      onSaved(result.backupEmail);
      setEditing(false);
      setStep("form");
      setEmail("");
      setCode("");
    } catch (err) {
      setError(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="profile-section">
      <h3>Backup email</h3>
      <p className="profile-sub">
        Your CUNY email stops working after you graduate. Add a personal email
        so you can still log in and keep your listings and messages.
      </p>

      {saved && !editing && (
        <>
          <p className="profile-sub">Saved: {maskEmail(saved)}</p>
          <button
            className="view-all"
            style={{ borderRadius: 10 }}
            onClick={() => setEditing(true)}
          >
            Change backup email
          </button>
        </>
      )}

      {editing && (
        <form
          onSubmit={step === "form" ? handleSendCode : handleVerify}
          style={{ maxWidth: 360 }}
        >
          {error && (
            <p className="profile-sub" style={{ color: "#e06565" }}>
              {error}
            </p>
          )}

          {step === "form" && (
            <>
              <input
                type="email"
                placeholder="you@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                style={{ width: "100%", marginBottom: 10 }}
              />
              <button
                type="submit"
                className="cta-primary-solid"
                disabled={loading}
              >
                {loading ? "Sending..." : "Send verification code"}
              </button>
            </>
          )}

          {step === "code" && (
            <>
              <p className="profile-sub">We sent a code to {email}.</p>
              <input
                type="text"
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                style={{ width: "100%", marginBottom: 10 }}
              />
              <button
                type="submit"
                className="cta-primary-solid"
                disabled={loading}
              >
                {loading ? "Verifying..." : "Verify & save"}
              </button>
            </>
          )}

          {saved && (
            <button
              type="button"
              className="view-all"
              style={{ borderRadius: 10, marginLeft: 10 }}
              onClick={() => {
                setEditing(false);
                setStep("form");
                setError("");
              }}
            >
              Cancel
            </button>
          )}
        </form>
      )}
    </div>
  );
}

function ProfileTab() {
  const navigate = useNavigate();
  const { campus, setCampus } = useCampusTheme();
  const [searchParams] = useSearchParams();
  const [role, setRole] = useState(
    searchParams.get("role") === "seller" ? "seller" : "buyer",
  );
  const [shopAll, setShopAll] = useShopAll();

  // the logged in user's real profile
  const [profile, setProfile] = useState(null);
  const [campusName, setCampusName] = useState("");
  const [status, setStatus] = useState("loading"); // "loading" | "loggedOut" | "error" | "ready"

  useEffect(() => {
    async function loadProfile() {
      // check if someone is logged in
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setStatus("loggedOut");
        return;
      }

      try {
        // get their profile from our backend, and the campus list to find their campus name
        const [me, campuses] = await Promise.all([
          apiFetch("/auth/me", {
            headers: { Authorization: `Bearer ${data.session.access_token}` },
          }),
          apiFetch("/campuses"),
        ]);

        if (!me) {
          setStatus("error");
          return;
        }

        setProfile(me);
        setCampusName(campuses.find((c) => c.id === me.campusId)?.name || "");
        setStatus("ready");
      } catch {
        setStatus("error");
      }
    }

    loadProfile();
  }, []);

  if (status !== "ready") {
    return (
      <>
        <div className="section-head" style={{ marginBottom: 20 }}>
          <div>
            <h2>Profile</h2>
          </div>
        </div>
        {status === "loading" && (
          <p className="profile-sub">Loading your profile...</p>
        )}
        {status === "error" && (
          <p className="profile-sub">
            Couldn't load your profile. Try refreshing the page.
          </p>
        )}
        {status === "loggedOut" && (
          <>
            <p className="profile-sub">Log in to see your profile.</p>
            <button
              className="cta-primary-solid"
              style={{ marginTop: 20 }}
              onClick={() => navigate("/login")}
            >
              Log In
            </button>
          </>
        )}
      </>
    );
  }

  const displayName = profile.name || nameFromEmail(profile.email);
  const graduation = formatGraduation(profile.expectedGraduation);
  const details = [
    campusName,
    profile.year,
    graduation && `Graduating ${graduation}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <div className="section-head" style={{ marginBottom: 20 }}>
        <div>
          <h2>Profile</h2>
        </div>
      </div>
      <div className="profile-shell">
        <div className="profile-card">
          <div
            className="profile-avatar"
            style={{
              position: "relative",
              ...(profile.isAdmin ? { marginBottom: 20 } : {}),
            }}
          >
            {displayName[0]}
            {profile.isAdmin && (
              <span
                style={{
                  position: "absolute",
                  left: "50%",
                  bottom: -11,
                  transform: "translateX(-50%)",
                  padding: "2px 14px",
                  border: "2px solid var(--mp-ink, #243a73)",
                  borderRadius: 999,
                  background: "var(--mp-bg, #faf6ee)",
                  color: "var(--mp-ink, #243a73)",
                  fontSize: 12,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  lineHeight: 1.2,
                }}
              >
                Admin
              </span>
            )}
          </div>
          <p className="profile-name">{displayName}</p>
          <p className="profile-email">{profile.email}</p>
          <p className="profile-sub">{details}</p>
          <FollowStats />
          <div className="segmented">
            <button
              className={"seg-btn" + (role === "buyer" ? " active" : "")}
              onClick={() => setRole("buyer")}
            >
              Buyer
            </button>
            <button
              className={"seg-btn" + (role === "seller" ? " active" : "")}
              onClick={() => setRole("seller")}
            >
              Seller
            </button>
          </div>
        </div>

        <div className="profile-main">
          {role === "buyer" ? (
            <MyOrders />
          ) : (
            <>
              <PayoutSetup />
              <MyListings />
              <SellerFeedback />
            </>
          )}

          <div className="profile-section">
            <h3>Home campus</h3>
            <p className="profile-sub">
              This determines your default feed and your listings' pickup
              location.
            </p>
            <div className="campus-card-grid">
              {CAMPUS_ORDER.filter((k) => k !== "all").map((key) => {
                const c = CAMPUS_THEMES[key];
                return (
                  <div
                    key={key}
                    className={
                      "campus-pick-card" + (campus === key ? " selected" : "")
                    }
                  >
                    <p className="cp-name">{c.full}</p>
                    <p className="cp-loc">{c.borough}</p>
                    <button
                      className="cp-select"
                      onClick={() => setCampus(key)}
                    >
                      Select
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="profile-section">
            <h3>Shop other CUNY campuses</h3>
            <p className="profile-sub">
              Turn this on to see listings from every campus, not just your own.
            </p>
            <div className="toggle-row">
              <button
                className="toggle-switch"
                aria-pressed={shopAll}
                onClick={() => setShopAll((v) => !v)}
              >
                <span className="knob" />
              </button>
              <span>
                {shopAll
                  ? "On — showing listings from every campus"
                  : "Off — showing your campus only"}
              </span>
            </div>
          </div>

          <BackupEmailSection
            saved={profile.backupEmail}
            onSaved={(backupEmail) => setProfile({ ...profile, backupEmail })}
          />

          <div className="profile-section">
            <h3>Safety</h3>
            <p className="profile-sub">
              Report or block a listing or user any time from their page.
            </p>
            <button className="view-all" style={{ borderRadius: 10 }}>
              Blocked users (0)
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

// Messages and Profile are now two separate pages (/messages and /profile)
export function MessagesPage() {
  const navigate = useNavigate();
  const [signedIn, setSignedIn] = useState(null); // null = still checking

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data.session));
  }, []);

  if (signedIn === null) return <div className="page" id="page-messages" />;

  if (!signedIn) {
    return (
      <div className="page" id="page-messages">
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 16,
          }}
        >
          <div
            className="mp-card"
            style={{
              padding: 28,
              maxWidth: 400,
              width: "100%",
              textAlign: "center",
            }}
          >
            <h3 style={{ margin: "0 0 18px" }}>
              You must be signed in to see your messages
            </h3>
            <button
              className="mp-btn mp-btn-primary"
              style={{ width: "100%", color: "#fff" }}
              onClick={() => navigate("/login")}
            >
              Log in
            </button>
            <button
              className="mp-btn mp-btn-ghost"
              style={{ width: "100%", marginTop: 10 }}
              onClick={() => navigate("/")}
            >
              Back to home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page" id="page-messages">
      <LiveMessagesTab
        fallback={
          <p style={{ color: "var(--mp-mute)", padding: "24px 0" }}>
            No messages yet. Open a listing and press Message seller to start a
            chat.
          </p>
        }
      />
    </div>
  );
}

export function ProfilePage() {
  return (
    <div className="page" id="page-profile">
      <ProfileTab />
    </div>
  );
}

// old links to /dashboard?tab=... still work, they just redirect
export default function Dashboard() {
  const [searchParams] = useSearchParams();
  // keep listingId / receiverId so "Message seller" opens that exact chat
  const rest = new URLSearchParams(searchParams);
  rest.delete("tab");
  const query = rest.toString();
  const page = searchParams.get("tab") === "profile" ? "/profile" : "/messages";
  return <Navigate to={query ? `${page}?${query}` : page} replace />;
}
