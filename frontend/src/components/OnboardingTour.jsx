import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useCampusTheme } from "../hooks/useCampusTheme";

// helpers that find things on the page (if one isn't found, the tip just shows in the middle)
const byText = (tags, text) => () =>
  [...document.querySelectorAll(tags)].find(
    (el) => el.textContent.trim() === text,
  );
const navLink = (href) => () =>
  document.querySelector(`.mp-links a[href="${href}"]`);

const STEPS = [
  {
    route: "/",
    title: "Welcome to CUNY MarketPlace",
    text: "Let's take a quick tour of the main parts of the site. It takes about a minute, and you can skip anytime.",
    first: true,
  },
  {
    route: "/",
    target: () => document.querySelector(".mp-pill-select"),
    title: "Pick your campus",
    text: "Choose your campus here. The whole site changes to your campus colors.",
  },
  {
    route: "/browse",
    target: () => document.querySelector('input[placeholder^="Search items"]'),
    title: "Browse listings",
    text: "Search, filter by category, price and condition, and sort. Press Follow on a seller to see their new listings, or Message seller to start a chat.",
  },
  {
    route: "/browse",
    target: byText("a, button", "Post a listing"),
    title: "Sell something",
    text: "Switch to selling any time. Press Post a listing, add a photo and a price. Listing is free.",
  },
  {
    route: "/wanted",
    target: byText("a, button", "Post a request"),
    title: "Can't find it? Ask for it",
    text: "Post a request with your budget. Sellers answer with one of their listings.",
  },
  {
    route: "/messages",
    target: navLink("/messages"),
    title: "Messages",
    text: "Chats with buyers and sellers live here, grouped by listing. A red number shows unread messages. Agree on a public spot on campus.",
  },
  {
    route: "/profile",
    target: byText("button", "Buyer"),
    title: "Buyer or seller",
    text: "Switch between Buyer and Seller here. Your profile also has your home campus, followers, blocked users, and a backup email so you keep your account after graduating.",
  },
  {
    route: "/profile",
    title: "Stay safe",
    text: "Meet in a public place on campus. You can report or block a listing or user from their listing or profile. Accounts get suspended after 5 upheld reports.",
    last: true,
  },
];

export default function OnboardingTour() {
  const navigate = useNavigate();
  const { campus } = useCampusTheme();
  const [i, setI] = useState(-1); // -1 means the tour is not running
  const [rect, setRect] = useState(null);

  // start when someone signs up, or presses "Replay tour" on the Guide
  useEffect(() => {
    let t;
    const start = () => {
      clearTimeout(t);
      t = setTimeout(() => setI(0), 600);
    };
    window.addEventListener("cm-start-tour", start);
    return () => {
      clearTimeout(t);
      window.removeEventListener("cm-start-tour", start);
    };
  }, []);

  // for each step: go to its page, then keep the highlight on its target
  useEffect(() => {
    if (i < 0) return undefined;
    const step = STEPS[i];
    if (step.route && window.location.pathname !== step.route)
      navigate(step.route);

    setRect(null);
    let scrolled = false;
    const timer = setInterval(() => {
      const el = step.target?.();
      const r = el?.getBoundingClientRect();
      if (!el || !r.width || !r.height) return setRect(null);
      if (!scrolled) {
        scrolled = true;
        el.scrollIntoView({ block: "center" });
      }
      const next = {
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
      };
      setRect((old) =>
        old &&
        old.top === next.top &&
        old.left === next.left &&
        old.width === next.width &&
        old.height === next.height
          ? old
          : next,
      );
    }, 150);
    return () => clearInterval(timer);
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  function finish(goToGuide) {
    setI(-1);
    setRect(null);
    if (goToGuide) navigate("/guide");
  }

  if (i < 0) return null;
  const step = STEPS[i];
  const pad = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const W = Math.min(340, vw - 24);

  let cardPos;
  if (rect) {
    const left = Math.min(Math.max(12, rect.left), vw - W - 12);
    const below = rect.top + rect.height + 220 < vh;
    cardPos = below
      ? { top: rect.top + rect.height + pad + 12, left }
      : { bottom: vh - rect.top + pad + 12, left };
  } else {
    cardPos = { top: "50%", left: "50%", transform: "translate(-50%, -50%)" };
  }

  return createPortal(
    <div className="mp-root" data-campus={campus}>
      {/* invisible layer so the page behind can't be clicked during the tour */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 4000,
          background: rect ? "transparent" : "rgba(0,0,0,.55)",
        }}
      />

      {/* the spotlight: four dim panels around the highlighted thing (much lighter on phones than one huge box-shadow) */}
      {rect &&
        (() => {
          const hx = Math.max(0, rect.left - pad);
          const hy = Math.max(0, rect.top - pad);
          const hw = rect.width + pad * 2;
          const hh = rect.height + pad * 2;
          const dim = {
            position: "fixed",
            background: "rgba(0,0,0,.55)",
            pointerEvents: "none",
            zIndex: 4001,
          };
          return (
            <>
              <div style={{ ...dim, top: 0, left: 0, right: 0, height: hy }} />
              <div
                style={{ ...dim, top: hy + hh, left: 0, right: 0, bottom: 0 }}
              />
              <div
                style={{ ...dim, top: hy, left: 0, width: hx, height: hh }}
              />
              <div
                style={{ ...dim, top: hy, left: hx + hw, right: 0, height: hh }}
              />
              <div
                style={{
                  position: "fixed",
                  top: hy,
                  left: hx,
                  width: hw,
                  height: hh,
                  borderRadius: 14,
                  outline: "2px solid var(--mp-accent)",
                  pointerEvents: "none",
                  zIndex: 4001,
                }}
              />
            </>
          );
        })()}

      {/* the tip card */}
      <div
        className="mp-card"
        style={{
          position: "fixed",
          zIndex: 4002,
          width: W,
          padding: 20,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          ...cardPos,
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: ".08em",
            textTransform: "uppercase",
            color: "var(--mp-mute)",
          }}
        >
          Step {i + 1} of {STEPS.length}
        </span>
        <b style={{ fontSize: 18 }}>{step.title}</b>
        <p style={{ color: "var(--mp-mute)", fontSize: 14, margin: 0 }}>
          {step.text}
        </p>

        <div
          style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}
        >
          {step.last ? (
            <>
              <button
                className="mp-btn mp-btn-primary"
                onClick={() => finish(false)}
              >
                Finish
              </button>
              <button
                className="mp-btn mp-btn-ghost"
                onClick={() => finish(true)}
              >
                Open the Guide
              </button>
            </>
          ) : (
            <>
              <button
                className="mp-btn mp-btn-primary"
                onClick={() => setI(i + 1)}
              >
                {step.first ? "Start tour" : "Next"}
              </button>
              {!step.first && (
                <button
                  className="mp-btn mp-btn-ghost"
                  onClick={() => setI(i - 1)}
                >
                  Back
                </button>
              )}
              <button
                className="mp-btn mp-btn-ghost"
                onClick={() => finish(false)}
              >
                Skip
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
