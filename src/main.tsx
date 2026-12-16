import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  Menu,
  X,
  Plus,
  Check,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  MessageCircle,
  Camera,
  Film,
  Heart,
} from "lucide-react";
import headerLogo from "../assets/headertm.png";
import photographerPortrait from "../assets/me.jpg";
import {
  photos as initialPhotos,
  removePlaceholderPhotos,
  settings as initialSettings,
  categories,
  services,
  type Photo,
  type Settings,
  type Inquiry,
} from "./data";
import "./style.css";

const currency = (value: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 0,
  }).format(value);
function inquirySummary(inquiry: Inquiry) {
  return [
    "Website photography inquiry",
    `Name: ${inquiry.name}`,
    `Email: ${inquiry.email}`,
    `Service: ${inquiry.service}`,
    `Budget: ${currency(inquiry.budget)}`,
    `Preferred date: ${inquiry.date}`,
    "",
    "Message:",
    inquiry.message || "(No message provided)",
  ].join("\n");
}
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function App() {
  const [photos, setPhotos] = useState<Photo[]>(() =>
    removePlaceholderPhotos(read("jt-photos", initialPhotos)),
  );
  const [settings, setSettings] = useState<Settings>(() =>
    read("jt-settings", initialSettings),
  );
  const [category, setCategory] = useState("All work");
  const [viewer, setViewer] = useState<string | null>(null);
  const [modal, setModal] = useState<
    "inquiry" | "inquiry-confirmation" | "curator" | null
  >(null);
  const [menu, setMenu] = useState(false);
  const [tab, setTab] = useState("Portfolio");
  const [token, setToken] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [budget, setBudget] = useState(15000);
  const [service, setService] = useState("Weddings");
  const [submittedInquiry, setSubmittedInquiry] = useState<{
    inquiry: Inquiry;
    online: boolean;
    notificationSent: boolean | null;
  } | null>(null);
  const [notice, setNotice] = useState("");
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const filtered = photos.filter(
    (p) => category === "All work" || p.category === category,
  );
  const selected = photos.find((p) => p.id === viewer);
  useEffect(() => {
    fetch("/api/studio")
      .then(async (r) => {
        if (!r.ok) return;
        const data = await r.json();
        setOnline(true);
        if (data.settings) setSettings(data.settings);
        if (data.photos) setPhotos(removePlaceholderPhotos(data.photos));
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (modal || viewer) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal, viewer]);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (!viewer) return;
      if (e.key === "ArrowRight") move(1);
      if (e.key === "ArrowLeft") move(-1);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  });
  function move(direction: number) {
    const index = filtered.findIndex((p) => p.id === viewer);
    setViewer(
      filtered[(index + direction + filtered.length) % filtered.length]?.id ??
        null,
    );
  }
  function close() {
    if (modal === "curator") logout();
    setModal(null);
    setViewer(null);
    setSubmittedInquiry(null);
  }
  function logout() {
    setAuthenticated(false);
    setToken("");
    setInquiries([]);
    setTab("Portfolio");
  }
  async function api(action: string, data: unknown) {
    const response = await fetch("/api/studio", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, data }),
    });
    const body = await response.json();
    if (response.status === 401) logout();
    if (!response.ok) throw new Error(body.error || "Request failed");
    return body;
  }
  async function save(nextPhotos = photos, nextSettings = settings) {
    if (!authenticated || !online) return false;
    setBusy(true);
    try {
      await api("save", { photos: nextPhotos, settings: nextSettings });
      setPhotos(nextPhotos);
      setSettings(nextSettings);
      setNotice(
        online
          ? "Your changes are published."
          : "Saved on this device. Connect Neon to publish.",
      );
      return true;
    } catch (e) {
      setNotice((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const inquiry: Inquiry = {
      id: crypto.randomUUID(),
      name: String(data.get("name")),
      email: String(data.get("email")),
      service,
      budget,
      date: String(data.get("date")),
      message: String(data.get("message")),
      status: "pending",
    };
    setBusy(true);
    try {
      const result = online ? await api("inquire", inquiry) : null;
      if (!online) {
        const next = [...inquiries, inquiry];
        localStorage.setItem("jt-inquiries", JSON.stringify(next));
        setInquiries(next);
      }
      setSubmittedInquiry({
        inquiry,
        online,
        notificationSent: online ? result.notificationSent : null,
      });
      setNotice("");
      setModal("inquiry-confirmation");
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function login(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    try {
      const result = await api("login", {});
      setAuthenticated(true);
      setInquiries(result.inquiries);
      setNotice("Signed in to your studio.");
    } catch (e) {
      logout();
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function status(id: string, value: Inquiry["status"]) {
    if (!authenticated || !online) return;
    try {
      await api("status", { id, status: value });
      const next = inquiries.map((i) =>
        i.id === id ? { ...i, status: value } : i,
      );
      setInquiries(next);
      setNotice(`Request ${value}.`);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }
  async function movePhoto(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (busy || target < 0 || target >= photos.length) return;
    const next = [...photos];
    [next[index], next[target]] = [next[target], next[index]];
    await save(next);
  }
  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!authenticated || !online) return;
    setBusy(true);
    try {
      const data = new FormData(e.currentTarget);
      const file = data.get("file") as File;
      let url = String(data.get("url") || "");
      const kind =
        file.size && file.type.startsWith("video/") ? "video" : "photo";
      if (file.size) {
        if (!online)
          throw new Error(
            "Connect Neon to enable file uploads. You can add an HTTPS image URL in demo mode.",
          );
        if (file.size > 100 * 1024 * 1024)
          throw new Error("Choose a file under 100 MB.");
        const result = await api("upload", {
          name: file.name,
          type: file.type,
        });
        const response = await fetch(result.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!response.ok)
          throw new Error("Upload failed. Check bucket CORS settings.");
        url = result.url;
      }
      if (!url.startsWith("https://"))
        throw new Error("Choose a file or enter an HTTPS image URL.");
      const saved = await save([
        {
          id: crypto.randomUUID(),
          title: String(data.get("title")),
          category: String(data.get("category")),
          location: String(data.get("location")),
          url,
          kind,
        },
        ...photos,
      ]);
      if (saved) (e.target as HTMLFormElement).reset();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header>
        <a className="brand" href="#">
          <img
            className="brand-logo"
            src={headerLogo}
            alt="Jhedver Tan Photography"
          />
        </a>
        <nav className={menu ? "open" : ""}>
          <a
            className="active"
            href="#portfolio"
            onClick={() => setMenu(false)}
          >
            Portfolio
          </a>
          <a href="#about" onClick={() => setMenu(false)}>
            About
          </a>
          <a href="#services" onClick={() => setMenu(false)}>
            Services
          </a>
        </nav>
        <button
          className="button header-cta"
          onClick={() => setModal("inquiry")}
        >
          Let’s create together <ArrowUpRight size={15} />
        </button>
        <button
          className="mobile-menu icon"
          aria-label="Toggle menu"
          onClick={() => setMenu(!menu)}
        >
          <Menu />
        </button>
      </header>
      <main>
        <section className="intro">
          <div className="eyebrow">PHOTOGRAPHS THAT FEEL LIKE YOU</div>
          <h1>
            {settings.headline.split("\n").map((line, i) => (
              <React.Fragment key={i}>
                {i > 0 && <br />}
                {i === 1 ? <em>{line}</em> : line}
              </React.Fragment>
            ))}
          </h1>
          <p>{settings.intro}</p>
          <a className="intro-link" href="#portfolio">
            Explore the collection <span>↓</span>
          </a>
          <div className="intro-note">
            BASED IN CEBU
            <br />
            <span>Available for concepts and events</span>
          </div>
          <div className="decor-star">✳</div>
        </section>
        <section id="portfolio" className="portfolio">
          <div className="filters">
            <div className="filter-list">
              {categories.map((c) => (
                <button
                  key={c}
                  className={category === c ? "selected" : ""}
                  onClick={() => setCategory(c)}
                >
                  {c}
                  {c === "All work" && (
                    <small>{photos.length.toString().padStart(2, "0")}</small>
                  )}
                </button>
              ))}
            </div>
            <span className="photo-count">
              {filtered.length.toString().padStart(2, "0")}{" "}
              {category === "Films" ? "FILMS" : "STORIES"}
            </span>
          </div>
          <div className="gallery">
            {filtered.map((photo, index) => (
              <button
                className="photo-card"
                key={photo.id}
                onClick={() => setViewer(photo.id)}
              >
                <div className="photo-wrap">
                  {photo.kind === "video" ? (
                    <video src={photo.url} muted preload="metadata" />
                  ) : (
                    <img
                      src={photo.url}
                      alt={photo.title}
                      loading={index < 3 ? "eager" : "lazy"}
                    />
                  )}
                  <span className="photo-open">
                    <ArrowUpRight size={22} />
                  </span>
                  <span className="photo-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <div className="photo-caption">
                  <div>
                    <h3>{photo.title}</h3>
                    <p>{photo.location}</p>
                  </div>
                  <span>{photo.category}</span>
                </div>
              </button>
            ))}
          </div>
          {!filtered.length && (
            <div className="empty">
              <Camera size={30} />
              <h3>
                {category === "Films"
                  ? "Films coming soon."
                  : "New stories, coming soon."}
              </h3>
              <p>New work will appear here soon.</p>
              <button className="button" onClick={() => setModal("inquiry")}>
                Enquire about a session <ArrowUpRight size={16} />
              </button>
            </div>
          )}
        </section>
        <section id="about" className="about">
          <div className="about-image">
            <img
              src={photographerPortrait}
              alt={`${settings.name}, photographer`}
            />
          </div>
          <div>
            <div className="eyebrow">ABOUT THE PHOTOGRAPHER</div>
            <h2>
              Hi, I’m {settings.name.split(" ")[0]}.<br />
              <em>I look for the feeling.</em>
            </h2>
            <p>
              I believe the best photographs take you back. To the way the light
              fell. The way you laughed. The way it all felt.
            </p>
            <p>
              My approach is simple: make space for you to be you, and turn the
              moments that matter into something you can hold onto.
            </p>
            <button className="text-link" onClick={() => setModal("inquiry")}>
              Let’s tell your story <ArrowUpRight size={18} />
            </button>
          </div>
        </section>
        <section id="services" className="services">
          <div className="eyebrow">SOMETHING WORTH REMEMBERING</div>
          <h2>
            Your story. <em>Your way.</em>
          </h2>
          <p>Thoughtful coverage, with room for what matters to you.</p>
          <div className="service-grid">
            {services.map((s, i) => (
              <article key={s.name}>
                {i === 2 ? <Film size={23} /> : <Camera size={23} />}
                <span className="service-index">0{i + 1}</span>
                <h3>{s.name}</h3>
                <p>{s.description}</p>
                <div>
                  <span>From {currency(s.price)}</span>
                  <button
                    className="icon"
                    aria-label={`Enquire about ${s.name}`}
                    onClick={() => {
                      setService(s.name);
                      setBudget(s.price);
                      setModal("inquiry");
                    }}
                  >
                    <ArrowUpRight size={22} />
                  </button>
                </div>
              </article>
            ))}
          </div>
          <p className="pricing-note">
            These rates are estimations only. Actual rates may vary as every
            request is reviewed.
          </p>
        </section>
        <section className="contact">
          <div className="eyebrow">GOOD PHOTOS START WITH A HELLO</div>
          <h2>
            Let’s capture moments
            <br />
            <em>you’ll relive forever.</em>
          </h2>
          <button className="button" onClick={() => setModal("inquiry")}>
            Tell me what you’re dreaming of <ArrowUpRight size={18} />
          </button>
          <p>
            Choose a package or share your own budget. We’ll find the
            possibilities.
          </p>
        </section>
      </main>
      <footer>
        <a className="brand" href="#">
          {settings.name}
          <span>PHOTOGRAPHY</span>
        </a>
        <p>
          © {new Date().getFullYear()} {settings.name} Photography
        </p>
        <a
          href="https://mail.google.com/mail/?view=cm&fs=1&to=jhedvertanphotography%40gmail.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          Say hello <ArrowUpRight size={14} />
        </a>
        <a
          href="https://m.me/jhedvertanphotography"
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle size={14} /> Messenger <ArrowUpRight size={14} />
        </a>
        <button className="curator-link" onClick={() => setModal("curator")}>
          <SlidersHorizontal size={13} /> Curator studio
        </button>
      </footer>
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button
            className="icon"
            aria-label="Dismiss notification"
            onClick={() => setNotice("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        onCancel={close}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
        className={viewer ? "lightbox" : ""}
      >
        <button
          className="close icon"
          aria-label="Close dialog"
          onClick={close}
        >
          <X />
        </button>
        {selected ? (
          <>
            <div className="viewer-image">
              {selected.kind === "video" ? (
                <video src={selected.url} controls autoPlay />
              ) : (
                <img src={selected.url} alt={selected.title} />
              )}
            </div>
            <div className="viewer-caption">
              <button
                className="icon"
                aria-label="Previous image"
                onClick={() => move(-1)}
              >
                <ChevronLeft />
              </button>
              <div>
                <h3>{selected.title}</h3>
                <p>
                  {selected.category} · {selected.location}
                </p>
              </div>
              <button
                className="icon"
                aria-label="Next image"
                onClick={() => move(1)}
              >
                <ChevronRight />
              </button>
            </div>
          </>
        ) : modal === "inquiry-confirmation" && submittedInquiry ? (
          <>
            <div className="eyebrow">REQUEST RECEIVED</div>
            <h2>
              Thanks for <em>reaching out.</em>
            </h2>
            {submittedInquiry.online ? (
              <p>
                {submittedInquiry.notificationSent
                  ? "Your request is saved in my studio, and I’ve received an email notification."
                  : "Your request is saved in my studio, but my email notification failed. Sending it through Messenger is another way to reach me."}
              </p>
            ) : (
              <p className="demo-banner">
                Preview mode · your request is saved only in this browser, not
                in the studio database.
              </p>
            )}
            <p>
              Review this summary, then continue to Messenger and press Send to
              share it with my Facebook Page.
            </p>
            <pre className="inquiry-summary">
              {inquirySummary(submittedInquiry.inquiry)}
            </pre>
            <a
              className="button"
              href={`https://m.me/jhedvertanphotography?text=${encodeURIComponent(
                inquirySummary(submittedInquiry.inquiry),
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              Continue to Messenger <ArrowUpRight size={17} />
            </a>
            <p className="fine-print">
              Messenger won’t send anything until you press Send. The summary
              includes the information above, which will be shared with Facebook
              if you send it.
            </p>
          </>
        ) : modal === "inquiry" ? (
          <>
            <div className="eyebrow">LET’S CREATE TOGETHER</div>
            <h2>
              Your next <em>beautiful story.</em>
            </h2>
            <p>Tell me a little about your plans.</p>
            {!online && (
              <p className="demo-banner">
                Preview mode · requests stay on this device until Neon is
                connected.
              </p>
            )}
            <form onSubmit={submit}>
              <div className="form-row">
                <label>
                  Your name
                  <input
                    name="name"
                    required
                    maxLength={100}
                    placeholder="Full name"
                  />
                </label>
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    required
                    maxLength={200}
                    placeholder="you@example.com"
                  />
                </label>
              </div>
              <div className="form-row">
                <label>
                  What are we capturing?
                  <select
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                  >
                    {[
                      "Weddings",
                      "Couples",
                      "Portraits",
                      "Lifestyle",
                      "Events",
                      "Films",
                      "Portraits & couples",
                      "Events & films",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Preferred date
                  <input
                    name="date"
                    type="date"
                    required
                    min={new Date(
                      Date.now() - new Date().getTimezoneOffset() * 60000,
                    )
                      .toISOString()
                      .slice(0, 10)}
                  />
                </label>
              </div>
              <label>Your budget</label>
              <div className="budget-options">
                {[5000, 15000, 35000].map((b) => (
                  <button
                    key={b}
                    type="button"
                    className={budget === b ? "chosen" : ""}
                    onClick={() => setBudget(b)}
                  >
                    {currency(b)}
                  </button>
                ))}
              </div>
              <label>
                Or set your own (PHP)
                <input
                  type="number"
                  min={2500}
                  max={10000000}
                  step={500}
                  value={budget}
                  required
                  onChange={(e) => setBudget(Number(e.target.value))}
                />
              </label>
              <label>
                A little about your vision
                <textarea
                  name="message"
                  maxLength={3000}
                  rows={3}
                  placeholder="The place, the people, the feeling…"
                />
              </label>
              <button className="button" disabled={busy}>
                {busy
                  ? "Sending…"
                  : online
                    ? "Send your request"
                    : "Save demo request"}
                <ArrowUpRight size={17} />
              </button>
              <p className="fine-print">
                A request is not a confirmed booking. We’ll review your plans
                and budget first.
              </p>
            </form>
          </>
        ) : (
          <>
            <div className="eyebrow">YOUR CREATIVE SPACE</div>
            <h2>
              Curator <em>studio.</em>
            </h2>
            {!online && (
              <p className="demo-banner">
                Curator access requires the connected server. Run Vercel dev
                locally or configure Neon and your curator password on Vercel.
              </p>
            )}
            {!authenticated ? (
              <form onSubmit={login} className="login">
                <label>
                  Curator password
                  <input
                    type="password"
                    required
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    autoComplete="current-password"
                  />
                </label>
                <button className="button" disabled={busy || !online}>
                  {busy ? "Signing in…" : "Sign in"}
                </button>
              </form>
            ) : (
              <>
                <button className="text-link" onClick={logout}>
                  Sign out
                </button>
                <div className="studio-tabs">
                  {["Portfolio", "Details", "Requests"].map((t) => (
                    <button
                      key={t}
                      className={tab === t ? "chosen" : ""}
                      onClick={() => setTab(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {tab === "Details" ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void save();
                    }}
                  >
                    {(["name", "headline", "intro", "email"] as const).map(
                      (key) => (
                        <label key={key}>
                          {key === "name" ? "Business display name" : key}
                          <textarea
                            required
                            value={settings[key]}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                [key]: e.target.value,
                              })
                            }
                          />
                        </label>
                      ),
                    )}
                    <button className="button" disabled={busy}>
                      Save details <Check size={16} />
                    </button>
                  </form>
                ) : tab === "Requests" ? (
                  <div className="requests">
                    {!inquiries.length && (
                      <p>No requests yet. New stories start here.</p>
                    )}
                    {inquiries.map((i) => (
                      <article key={i.id}>
                        <span className={`status ${i.status}`}>{i.status}</span>
                        <h3>{i.name}</h3>
                        <a href={`mailto:${i.email}`}>{i.email}</a>
                        <p>
                          {i.service} · {currency(i.budget)} · {i.date}
                        </p>
                        <p>{i.message}</p>
                        <div className="request-actions">
                          <button onClick={() => void status(i.id, "approved")}>
                            Approve <Check size={14} />
                          </button>
                          <button onClick={() => void status(i.id, "declined")}>
                            Decline <X size={14} />
                          </button>
                        </div>
                        <small>
                          Status is recorded here. Contact the client by email
                          to confirm.
                        </small>
                      </article>
                    ))}
                  </div>
                ) : (
                  <>
                    <form onSubmit={upload}>
                      <div className="form-row">
                        <label>
                          Story title
                          <input name="title" required maxLength={120} />
                        </label>
                        <label>
                          Category
                          <select name="category">
                            {categories.slice(1).map((c) => (
                              <option key={c}>{c}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <label>
                        Location or subtitle
                        <input name="location" maxLength={120} />
                      </label>
                      <label>
                        Upload photo or video
                        <input
                          name="file"
                          type="file"
                          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                        />
                      </label>
                      <label>
                        Or use an image URL
                        <input name="url" type="url" placeholder="https://…" />
                      </label>
                      <button className="button" disabled={busy}>
                        {busy ? "Saving…" : "Add to portfolio"}
                        <Plus size={16} />
                      </button>
                    </form>
                    <div className="manage-list">
                      <p className="manage-hint">
                        Use the arrows to set the order shown in your portfolio.
                      </p>
                      {photos.map((p, index) => (
                        <div key={p.id}>
                          <span>{p.title}</span>
                          <div className="manage-actions">
                            <button
                              className="icon"
                              aria-label={`Move ${p.title} up`}
                              disabled={busy || index === 0}
                              onClick={() => void movePhoto(index, -1)}
                            >
                              <ChevronUp size={16} />
                            </button>
                            <button
                              className="icon"
                              aria-label={`Move ${p.title} down`}
                              disabled={busy || index === photos.length - 1}
                              onClick={() => void movePhoto(index, 1)}
                            >
                              <ChevronDown size={16} />
                            </button>
                            <button
                              className="icon"
                              aria-label={`Remove ${p.title}`}
                              disabled={busy}
                              onClick={() =>
                                void save(
                                  photos.filter((photo) => photo.id !== p.id),
                                )
                              }
                            >
                              <X size={16} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
