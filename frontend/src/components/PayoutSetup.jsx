import { useEffect, useState } from "react";
import { apiFetch } from "../lib/apiClient";
import { supabase } from "../lib/supabaseClient";

// same as apiFetch, plus the logged-in user's token
async function authed(path, options = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please log in first.");
  return apiFetch(path, {
    ...options,
    headers: { Authorization: `Bearer ${token}` },
  });
}

// "Get paid" card for the Profile page. Stripe hosts the actual form,
// so no bank or ID details ever touch our site.
export default function PayoutSetup() {
  const [status, setStatus] = useState(null); // null = loading
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      setStatus(await authed("/connect/status"));
    } catch {
      setStatus({
        connected: false,
        payoutsEnabled: false,
        detailsSubmitted: false,
      });
    }
  }

  // runs on page load, and again when Stripe sends the seller back here
  useEffect(() => {
    load();
  }, []);

  async function go(path) {
    setBusy(true);
    setError("");
    try {
      const { url } = await authed(path, { method: "POST" });
      window.location.href = url;
    } catch (err) {
      setError("Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  if (!status) return null;

  const ready = status.payoutsEnabled;
  const started = status.connected && !ready;

  return (
    <div
      style={{
        border: "1px solid var(--line, rgba(0,0,0,.12))",
        borderRadius: 14,
        padding: "18px 20px",
        marginTop: 20,
        background: "var(--paper, transparent)",
      }}
    >
      <h3 style={{ margin: "0 0 6px" }}>Get paid for your sales</h3>

      {ready ? (
        <>
          <p style={{ margin: "0 0 22px" }}>
            Payouts are set up. When someone buys your item, your money goes to
            your bank account through Stripe.
          </p>
          <button
            className="cm-modal-btn"
            disabled={busy}
            onClick={() => go("/connect/dashboard-link")}
          >
            View my payouts
          </button>
        </>
      ) : (
        <>
          <p style={{ margin: "0 0 22px" }}>
            {started
              ? "You started setup but didn't finish. Sales are held safely until you do, then paid out automatically."
              : "Add your bank account through Stripe so you can receive money when your items sell. It takes about two minutes."}
          </p>
          <button
            className="cm-modal-btn cm-modal-btn-primary"
            style={{ color: "#fff" }}
            disabled={busy}
            onClick={() => go("/connect/onboard")}
          >
            {busy
              ? "Opening Stripe…"
              : started
                ? "Continue setup"
                : "Set up payouts"}
          </button>
        </>
      )}

      {error && <p style={{ color: "crimson", margin: "10px 0 0" }}>{error}</p>}
    </div>
  );
}
