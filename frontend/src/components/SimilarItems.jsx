import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../lib/apiClient";

// Shows similar items at OTHER CUNY campuses, with the price range and average,
// so a buyer can tell if this listing's price is fair.
// Use it on the listing page:  <SimilarItems listing={listing} />
export default function SimilarItems({ listing }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!listing?.id) return;
    setData(null);
    apiFetch(`/listings/${listing.id}/similar`)
      .then(setData)
      .catch(() => setData(null));
  }, [listing?.id]);

  // nothing similar elsewhere, so show nothing
  if (!data || data.count === 0) return null;

  const price = Number(listing.price);
  const one = data.count === 1;
  const diff = price - data.average; // above 0 means this listing costs more

  let summary;
  if (one) {
    // e.g. "Another campus has a similar listing for $250, $150 less than this listing."
    let gap = ", the same price as this listing";
    if (diff >= 1) gap = `, $${diff} less than this listing`;
    if (diff <= -1) gap = `, $${Math.abs(diff)} more than this listing`;
    summary = `Another campus has a similar listing for $${data.min}${gap}.`;
  } else {
    let gap = "This listing is about the same as the average.";
    if (diff >= 1) gap = `This listing is $${diff} more than the average.`;
    if (diff <= -1)
      gap = `This listing is $${Math.abs(diff)} less than the average.`;
    summary = `${data.count} similar listings at other campuses: $${data.min}${
      data.max !== data.min ? ` to $${data.max}` : ""
    }, average $${data.average}. ${gap}`;
  }

  return (
    <section className="mp-root" style={{ marginTop: 28 }}>
      <div
        style={{
          padding: 24,
          borderRadius: 24,
          background: "color-mix(in srgb, var(--mp-accent) 9%, transparent)",
        }}
      >
        <h2 style={{ fontSize: 24, margin: 0 }}>
          Similar items at other campuses
        </h2>
        <p
          style={{
            color: "var(--mp-mute)",
            margin: "6px 0 0",
            lineHeight: 1.5,
          }}
        >
          {summary}
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 12,
            marginTop: 16,
          }}
        >
          {data.items.map((item) => (
            <Link
              key={item.id}
              to={`/listing/${item.id}`}
              onClick={() =>
                window.scrollTo({ top: 0, left: 0, behavior: "auto" })
              }
              style={{
                display: "flex",
                gap: 12,
                alignItems: "center",
                padding: 12,
                borderRadius: 16,
                background: "var(--mp-card)",
                border: "1px solid var(--mp-line)",
                color: "var(--mp-ink)",
                textDecoration: "none",
                minWidth: 0,
              }}
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt=""
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 12,
                    objectFit: "cover",
                    flex: "none",
                  }}
                />
              ) : (
                <span
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 12,
                    flex: "none",
                    background:
                      "color-mix(in srgb, var(--mp-accent) 18%, transparent)",
                  }}
                />
              )}
              <span style={{ minWidth: 0 }}>
                <strong style={{ display: "block", overflowWrap: "anywhere" }}>
                  {item.title}
                </strong>
                <span style={{ color: "var(--mp-mute)", fontSize: 13 }}>
                  ${Number(item.price)}
                  {item.condition ? ` · ${item.condition}` : ""}
                  {item.campusName ? ` · ${item.campusName}` : ""}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
