import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { apiFetch } from "../lib/apiClient";

// Opened from the email link. No login needed: the token in the link is the proof.
export default function Confirm() {
  const { token } = useParams();
  const [info, setInfo] = useState(null);
  const [state, setState] = useState("loading"); // loading | ready | invalid
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch(`/handoff/${token}`)
      .then((data) => {
        setInfo(data);
        setState("ready");
      })
      .catch(() => setState("invalid"));
  }, [token]);

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      setInfo(await apiFetch(`/handoff/${token}/confirm`, { method: "POST" }));
    } catch {
      setError("Something went wrong. Please try again.");
    }
    setBusy(false);
  }

  const box = { maxWidth: 520, margin: "60px auto", textAlign: "center" };

  if (state === "loading") return <div style={box}>Loading...</div>;
  if (state === "invalid") {
    return (
      <div style={box}>
        <h2>Link not valid</h2>
        <p>This confirmation link isn't valid.</p>
        <Link to="/">Back to home</Link>
      </div>
    );
  }

  const isBuyer = info.role === "buyer";

  return (
    <div style={box}>
      <h2>{info.title}</h2>

      {info.refunded ? (
        <p>This sale was canceled and the buyer was refunded.</p>
      ) : info.confirmed ? (
        <>
          <p>
            <b>Thanks, you've confirmed.</b>
          </p>
          <p>
            {info.bothConfirmed
              ? isBuyer
                ? "Both sides confirmed. The seller is being paid."
                : "Both sides confirmed. Your payment is on its way."
              : `Waiting for the ${isBuyer ? "seller" : "buyer"} to confirm. The money stays held until both sides do.`}
          </p>
        </>
      ) : (
        <>
          <p>
            {isBuyer
              ? "Did you meet the seller and get your item?"
              : "Did you meet the buyer and hand over the item?"}
          </p>
          <p style={{ opacity: 0.7, marginBottom: 8 }}>
            Only confirm after the handoff is done. The seller is paid once both
            sides confirm.
          </p>
          <button
            className="cm-modal-btn cm-modal-btn-primary"
            style={{ color: "#fff", marginTop: 24 }}
            disabled={busy}
            onClick={confirm}
          >
            {busy
              ? "Confirming..."
              : isBuyer
                ? "Yes, I got my item"
                : "Yes, I handed it over"}
          </button>
          {error && <p style={{ color: "crimson" }}>{error}</p>}
        </>
      )}
    </div>
  );
}
