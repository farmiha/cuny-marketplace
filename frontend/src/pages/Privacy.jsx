import { Link } from "react-router-dom";

// Plain-words privacy and safety page, linked from the footer.

const SECTIONS = [
  {
    title: "What we collect",
    items: [
      "Your name, your CUNY email, your campus, your year and your expected graduation date.",
      "A personal backup email, only if you add one, so you can still get in after your stu-mail stops working.",
      "What you post and do on the site: listings and photos, messages, saved items, your cart, orders, ratings and reports.",
    ],
  },
  {
    title: "What other students can see",
    items: [
      "Your name and your listings. Your email is never shown to other students.",
      "Your messages are only visible to you and the person you are chatting with.",
    ],
  },
  {
    title: "Payments",
    items: [
      "Payments are handled by Stripe. We never see or store your card number.",
    ],
  },
  {
    title: "How we keep accounts real and safe",
    items: [
      "Only students with a CUNY email can sign up, and every account is verified with a 6-digit code sent to that email.",
      "Passwords and sign-in sessions are handled by Supabase, a trusted login service.",
      "Your connection to the site is encrypted (HTTPS).",
      "We limit how many times someone can try to sign up or log in in a short time, to block spam and bots.",
    ],
  },
  {
    title: "How long we keep things",
    items: [
      "Chats with no new messages for 30 days are deleted automatically.",
      "You can delete your own listings any time.",
    ],
  },
  {
    title: "Meeting safely",
    items: [
      "Meet in busy, public places on campus, in daylight if you can.",
      "Check the item before you pay, and bring a friend if you want.",
      "See something suspicious? Use the Report button on the listing and we will look into it.",
    ],
  },
];

export default function Privacy() {
  return (
    <div className="mp-root" id="page-privacy">
      <div className="mp-page" style={{ maxWidth: 820 }}>
        <h1 style={{ fontSize: "clamp(32px, 5vw, 52px)", lineHeight: 1.1 }}>
          Privacy &amp;{" "}
          <span style={{ color: "var(--mp-accent)" }}>Safety</span>
        </h1>
        <p style={{ color: "var(--mp-mute)", fontSize: 18, marginTop: 8 }}>
          What we collect, who can see it, and how we keep you safe. In plain
          words.
        </p>

        <div style={{ display: "grid", gap: 32, marginTop: 36 }}>
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 style={{ fontSize: 24, margin: "0 0 10px" }}>{s.title}</h2>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 20,
                  display: "grid",
                  gap: 8,
                  color: "var(--mp-mute)",
                  lineHeight: 1.65,
                }}
              >
                {s.items.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <p style={{ color: "var(--mp-mute)", marginTop: 40, lineHeight: 1.6 }}>
          Questions or concerns? Send us a message on the{" "}
          <Link to="/about" style={{ textDecoration: "underline" }}>
            About page
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
