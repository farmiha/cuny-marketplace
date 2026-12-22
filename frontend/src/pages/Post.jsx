import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import { useCampusTheme } from "../hooks/useCampusTheme";
import { CATEGORIES, getCampusKey } from "../data/campusThemes";
import { supabase } from "../lib/supabaseClient";
import { apiFetch, apiGet } from "../lib/apiClient";
import SignInModal from "../components/SignInModal";

// turns a date into "10/21/2026 at 7:42 PM" in the person's own time zone
function formatNextPost(iso) {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  });
  const time = d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${date} at ${time}`;
}

export default function Post() {
  const { theme, campus } = useCampusTheme();
  const navigate = useNavigate();
  // when the address is /listing/:id/edit this same form edits that listing
  const { id } = useParams();
  const editing = !!id;
  const [showSignIn, setShowSignIn] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [currentImage, setCurrentImage] = useState(""); // the photo the listing already has (editing)
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [limitInfo, setLimitInfo] = useState(null); // set when they hit the daily posting limit
  const [form, setForm] = useState({
    title: "",
    price: "",
    category: "",
    location: "",
    condition: "",
    description: "",
  });

  // if they already hit the limit, tell them right away instead of after filling the form
  useEffect(() => {
    async function checkLimit() {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      // logged out visitors get a popup instead of the form
      if (!token) {
        setShowSignIn(true);
        return;
      }
      // editing doesn't use up a post, so only new listings check the limit
      if (editing) return;
      try {
        const info = await apiFetch("/listings/me/limit", {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (info.reached) setLimitInfo(info);
      } catch {
        // if this check fails, the backend still blocks the post when they submit
      }
    }
    checkLimit();
  }, [editing]);

  // editing: fill the form with the listing's current details
  useEffect(() => {
    if (!editing) return;
    async function loadListing() {
      try {
        const listing = await apiGet(`/listings/${id}`);
        const { data } = await supabase.auth.getSession();
        // only the seller can edit, everyone else goes back to the listing
        if (data.session && data.session.user.id !== listing.sellerId) {
          navigate(`/listing/${id}`);
          return;
        }
        setForm({
          title: listing.title || "",
          price: String(listing.price ?? ""),
          category: listing.category?.name || "",
          location: listing.location || "",
          condition: listing.condition || "",
          description: listing.description || "",
        });
        setCurrentImage(listing.imageUrl || "");
      } catch {
        navigate("/browse");
      }
    }
    loadListing();
  }, [editing, id, navigate]);

  const update = (field) => (e) =>
    setForm((f) => ({ ...f, [field]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    // you have to be logged in to post
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) {
      navigate("/login");
      return;
    }
    const authHeaders = { Authorization: `Bearer ${token}` };

    setSaving(true);
    try {
      // editing: upload a new photo if they chose one, then save the changes
      if (editing) {
        let newImageUrl;
        if (imageFile) {
          const path = `${data.session.user.id}/${Date.now()}-${imageFile.name}`;
          const { error: uploadError } = await supabase.storage
            .from("listing-images")
            .upload(path, imageFile);
          if (uploadError) {
            setError("Image upload failed: " + uploadError.message);
            setSaving(false);
            return;
          }
          newImageUrl = supabase.storage
            .from("listing-images")
            .getPublicUrl(path).data.publicUrl;
        }
        await apiFetch(`/listings/${id}`, {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({
            title: form.title,
            price: form.price,
            categoryName: form.category,
            location: form.location,
            condition: form.condition,
            description: form.description,
            ...(newImageUrl ? { imageUrl: newImageUrl } : {}),
          }),
        });
        navigate(`/listing/${id}`);
        return;
      }

      // check the limit before uploading the image, so nothing gets uploaded for nothing
      const limit = await apiFetch("/listings/me/limit", {
        headers: authHeaders,
      });
      if (limit.reached) {
        setLimitInfo(limit);
        setSaving(false);
        return;
      }

      const me = await apiFetch("/auth/me", { headers: authHeaders });
      if (!me) {
        setError("Finish signing up before posting a listing.");
        setSaving(false);
        return;
      }

      // the listing goes under the campus picked in the navbar.
      // If "All CUNY" is picked, it goes under the poster's own campus.
      let campusId = me.campusId;
      if (campus !== "all") {
        const campuses = await apiFetch("/campuses");
        const picked = campuses.find((c) => getCampusKey(c.name) === campus);
        if (picked) campusId = picked.id;
      }

      // upload the image (if there is one) to the listing-images bucket
      let imageUrl;
      if (imageFile) {
        const path = `${data.session.user.id}/${Date.now()}-${imageFile.name}`;
        const { error: uploadError } = await supabase.storage
          .from("listing-images")
          .upload(path, imageFile);
        if (uploadError) {
          setError("Image upload failed: " + uploadError.message);
          setSaving(false);
          return;
        }
        imageUrl = supabase.storage.from("listing-images").getPublicUrl(path)
          .data.publicUrl;
      }

      await apiFetch("/listings", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          title: form.title,
          price: form.price,
          categoryName: form.category,
          campusId,
          location: form.location || undefined,
          condition: form.condition || undefined,
          description: form.description || undefined,
          imageUrl,
        }),
      });

      navigate("/browse");
    } catch (err) {
      // the backend says 429 when the daily limit is hit
      const limitMatch = err.message.match(/^API error 429: ([\s\S]*)$/);
      if (limitMatch) {
        let info = {};
        try {
          info = JSON.parse(limitMatch[1]);
        } catch {
          // keep going with an empty object
        }
        setLimitInfo(info);
      } else {
        setError(err.message);
      }
      setSaving(false);
    }
  };

  return (
    <div className="mp-root">
      <div
        className="mp-page"
        id="page-post"
        style={{ maxWidth: 680, margin: "0 auto" }}
      >
        <span
          className="back-link"
          onClick={() => navigate(editing ? `/listing/${id}` : "/browse")}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
          {editing ? "Back to listing" : "Back to browse"}
        </span>

        <div className="section-head" style={{ marginBottom: 20 }}>
          <div>
            <h2>{editing ? "Edit Listing" : "Post a Listing"}</h2>
            <p className="sub">
              {editing
                ? "Change any details below, then save."
                : theme.key === "all"
                  ? "Fill in the details below. Listings are visible to CUNY students."
                  : `Fill in the details below. Listings are visible to ${theme.full} students.`}
            </p>
          </div>
        </div>

        <form className="post-shell" onSubmit={handleSubmit}>
          <div className="post-grid">
            <div className="field field-full">
              <label>Title</label>
              <input
                type="text"
                placeholder="e.g., CSCI 135 Textbook (Good Condition)"
                value={form.title}
                onChange={update("title")}
                required
              />
            </div>

            <div className="field">
              <label>Price ($)</label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="25"
                value={form.price}
                onChange={(e) =>
                  // whole dollars only: drop anything that isn't a digit (no decimals)
                  setForm({ ...form, price: e.target.value.replace(/\D/g, "") })
                }
                required
              />
            </div>

            <div className="field">
              <label>Category</label>
              <select
                value={form.category}
                onChange={update("category")}
                required
              >
                <option value="">Select a category...</option>
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Listing Image</label>
              <label className="file-input">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <circle cx="9" cy="11" r="2" />
                  <path d="M21 16l-5-4-4 3-3-2-6 5" />
                </svg>
                <span>
                  {imageFile?.name ||
                    (editing && currentImage
                      ? "Keep current photo (or choose a new one)"
                      : "Choose file — no file chosen")}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div className="field">
              <label>Location</label>
              <input
                type="text"
                placeholder="e.g., Hunter West, Library, Dorms"
                value={form.location}
                onChange={update("location")}
              />
            </div>

            <div className="field">
              <label>Condition</label>
              <select value={form.condition} onChange={update("condition")}>
                <option value="">Select condition...</option>
                <option>New</option>
                <option>Like new</option>
                <option>Good</option>
                <option>Fair</option>
              </select>
            </div>

            <div className="field field-full">
              <label>Description</label>
              <textarea
                rows="4"
                placeholder="Add details like condition, included accessories, when/where to meet, etc."
                value={form.description}
                onChange={update("description")}
              />
            </div>

            <div className="field-full">
              {error && (
                <p style={{ color: "crimson", marginBottom: 10 }}>{error}</p>
              )}
              <button
                type="submit"
                className="mp-btn mp-btn-primary"
                style={{
                  width: "100%",
                  justifyContent: "center",
                  padding: "14px 20px",
                }}
                disabled={saving}
              >
                {saving
                  ? editing
                    ? "Saving..."
                    : "Posting..."
                  : editing
                    ? "Save changes"
                    : "Post Listing"}
              </button>
            </div>
          </div>
        </form>

        {/* popup when they reach the daily posting limit */}
        {limitInfo &&
          createPortal(
            <div
              className="mp-root cm-modal-overlay"
              onClick={() => setLimitInfo(null)}
            >
              <div
                className="cm-modal cm-modal-small"
                role="alertdialog"
                aria-modal="true"
                aria-label="Posting limit reached"
                onClick={(e) => e.stopPropagation()}
              >
                <h3>You reached your limit</h3>
                <p className="cm-modal-sub">
                  You can post up to 10 listings per day. Try again in 24 hours.
                  {limitInfo.nextPostAt && (
                    <>
                      <br />
                      You can post again on{" "}
                      {formatNextPost(limitInfo.nextPostAt)}.
                    </>
                  )}
                </p>
                <div className="cm-modal-actions">
                  <button
                    type="button"
                    className="cm-modal-btn cm-modal-btn-primary"
                    onClick={() => setLimitInfo(null)}
                  >
                    Got it
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )}

        {showSignIn && (
          <SignInModal
            message="You must be logged in to post a listing"
            onClose={() => navigate("/browse")}
          />
        )}
      </div>
    </div>
  );
}
