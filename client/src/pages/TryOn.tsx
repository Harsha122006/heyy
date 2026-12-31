import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Link2,
  Sparkles,
  Download,
  Share2,
  LoaderCircle,
  Plus,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { photo, tryItem, finish, TryError } from "./tryEngine";
import "./TryOn.css";

const sample = "/fitcheck/frame-02.jpg";
const denim = "/fitcheck/denim.jpg";
const options = [
  ["tops", "Top / jacket"],
  ["bottoms", "Bottoms"],
  ["one-pieces", "Dress / one-piece"],
];
export default function TryOn() {
  const [person, P] = useState(""),
    [item, I] = useState(""),
    [result, R] = useState(""),
    [before, B] = useState(false);
  const [kind, K] = useState("tops"),
    [mode, M] = useState("model"),
    [link, L] = useState(false),
    [url, U] = useState(""),
    [choices, C] = useState<string[]>([]);
  const [ok, O] = useState(false),
    [busy, W] = useState(""),
    [error, E] = useState(""),
    [previous, V] = useState(""),
    [layer, A] = useState(false);
  const [occasion, T] = useState("Casual");
  const [steps, setSteps] = useState(20),
    [progress, setProgress] = useState(""),
    [elapsed, tick] = useState(0);
  const lookup = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const prior = useRef({ item: "", kind: "", mode: "", base: "" });
  const [download, setDownload] = useState("");
  const stop = useRef<AbortController | null>(null);
  const rate = trpc.fitCheck.analyze.useMutation();
  const d = rate.data;
  const lock = !!busy;
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (busy !== "Dressing your photo") return;
    const start = Date.now();
    const id = setInterval(
      () => tick(Math.floor((Date.now() - start) / 1000)),
      1000
    );
    return () => clearInterval(id);
  }, [busy]);
  useEffect(() => {
    if (!link || !url.trim()) return;
    const id = setTimeout(() => extract(), 450);
    return () => clearTimeout(id);
  }, [link, url]);
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      if (lock || result) return;
      const file = e.clipboardData?.files[0];
      if (file?.type.startsWith("image/")) {
        e.preventDefault();
        cancelLookup();
        void upload(file, false);
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });
  function cancelLookup() {
    lookup.current?.abort();
    lookup.current = null;
    setLoading(false);
    setNotice("");
  }
  function clear() {
    setDownload("");
    R("");
    B(false);
    E("");
    rate.reset();
  }
  function reset() {
    cancelLookup();
    setSteps(20);
    clear();
    P("");
    I("");
    C([]);
    V("");
    A(false);
    L(false);
    U("");
    O(false);
    K("tops");
    M("model");
  }
  async function upload(a: File, isPerson: boolean) {
    if (!isPerson) cancelLookup();
    W("Preparing photo");
    E("");
    try {
      const value = await photo(a);
      clear();
      if (isPerson) {
        P(value);
        V("");
        A(false);
      } else {
        I(value);
        C([]);
        L(false);
      }
    } catch {
      E("Choose a JPG, PNG or WebP under 12 MB.");
    } finally {
      W("");
    }
  }
  async function extract() {
    cancelLookup();
    const ctrl = new AbortController();
    lookup.current = ctrl;
    setLoading(true);
    const timer = setTimeout(() => ctrl.abort(), 12000);
    E("");
    try {
      const r = await fetch("/api/try-on/product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
        signal: ctrl.signal,
      });
      if (!r.ok) throw Error();
      const { images, title } = await r.json();
      const list = await Promise.all(
        images.map(async (s: string) => photo(await (await fetch(s)).blob()))
      );
      if (ctrl.signal.aborted || lookup.current !== ctrl) return;
      clear();
      I(list[0]);
      C(list);
      L(false);
      K(
        /trouser|jeans|bottom|shorts|pants|skirt/i.test(title)
          ? "bottoms"
          : /dress|jumpsuit/i.test(title)
            ? "one-pieces"
            : "tops"
      );
    } catch {
      if (lookup.current === ctrl)
        setNotice(
          "No preview from this store. Copy the product image and paste it here, or upload a screenshot below."
        );
    } finally {
      clearTimeout(timer);
      if (lookup.current === ctrl) {
        setLoading(false);
        lookup.current = null;
      }
    }
  }
  function score(src: string) {
    rate.mutate({ imageDataUrl: src, occasion });
  }
  async function generate(resume = false) {
    if (stop.current) return;
    if (!resume) setDownload("");
    const ctrl = new AbortController();
    stop.current = ctrl;
    const timer = setTimeout(() => ctrl.abort("timeout"), 210000);
    tick(0);
    setProgress("Sending photos…");
    W("Dressing your photo");
    E("");
    B(false);
    scene.current?.scrollIntoView({ block: "nearest" });
    try {
      const path = resume
        ? download
        : await tryItem(
            layer ? previous : person,
            item,
            kind,
            mode,
            ctrl.signal,
            steps,
            setProgress
          );
      if (ctrl.signal.aborted) throw Error();
      setDownload(path);
      const next = await finish(path, ctrl.signal, setProgress);
      if (ctrl.signal.aborted) throw Error();
      setDownload("");
      R(next);
      B(false);
      score(next);
    } catch (e) {
      E(
        ctrl.signal.aborted
          ? ctrl.signal.reason === "timeout"
            ? "The request timed out. Your photos are still selected."
            : "Stopped waiting. The provider may still finish the request."
          : e instanceof TryError
            ? e.message
            : "Connection lost. Your photos are still selected."
      );
    } finally {
      clearTimeout(timer);
      stop.current = null;
      W("");
    }
  }
  async function share() {
    try {
      const files = [
        new File([await (await fetch(result)).blob()], "FitCheck.jpg", {
          type: "image/jpeg",
        }),
      ];
      if (!navigator.canShare?.({ files }))
        return E(
          "Sharing isn’t available here. Download the photo to share it."
        );
      await navigator.share({ files, title: "My FitCheck look" });
    } catch (e: any) {
      if (e.name !== "AbortError") E("Download the image to share it.");
    }
  }
  function file(isPerson: boolean) {
    const src = isPerson ? person : item;
    return (
      <label className="vt-drop">
        {src ? (
          <img
            src={src}
            alt={isPerson ? "Your original" : "Selected garment"}
          />
        ) : (
          <ImagePlus />
        )}
        <span>
          {src
            ? "Change photo"
            : isPerson
              ? "Choose your photo"
              : "Upload a screenshot or photo"}
          <small>
            {isPerson
              ? "Face forward, full body, arms relaxed"
              : "Crop to one item. Keep the edges visible."}
          </small>
        </span>
        <input
          aria-label={isPerson ? "Personal photo" : "Garment photo"}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) upload(f, isPerson);
          }}
        />
      </label>
    );
  }
  const show = result || (layer ? previous : "");
  return (
    <div className="vt">
      <header>
        <a href="/">
          <ArrowLeft size={18} /> FitCheck
        </a>
        <span>VIRTUAL TRY-ON &nbsp; / &nbsp; BETA</span>
        <button disabled={lock} onClick={reset}>
          Reset
        </button>
      </header>
      <main>
        <div className="vt-scene" ref={scene}>
          <img
            alt={person ? "Fitting room preview" : "Sample try-on"}
            src={
              before ? person || sample : show || person || "/fitcheck/try.webp"
            }
          />
          <strong>
            {!person
              ? "Sample"
              : before
                ? "Original"
                : show
                  ? "AI preview"
                  : "Your photo"}
          </strong>
          {!person && (
            <img className="vt-patch" alt="Denim reference" src={denim} />
          )}
          {(!person || show) && (
            <div className="vt-switch">
              {["Before", "After"].map((v, i) => (
                <button
                  key={v}
                  aria-pressed={before === !i}
                  onClick={() => B(!i)}
                >
                  {v}
                </button>
              ))}
            </div>
          )}
          {busy === "Dressing your photo" && (
            <div className="vt-veil">
              <LoaderCircle className="animate-spin" />
              <b role="status">{progress}</b>
              <span>{elapsed}s elapsed</span>
              {elapsed >= 30 && <span>Keep this tab open while we wait.</span>}
              <button onClick={() => stop.current?.abort()}>Cancel</button>
            </div>
          )}
        </div>
        <section>
          <h1>Virtual Try-On</h1>
          {result ? (
            <>
              <div className="vt-actions">
                <a href={result} download="FitCheck.jpg">
                  <Download size={17} />
                  Download
                </a>
                <button onClick={share}>
                  <Share2 size={17} />
                  Share
                </button>
              </div>
              <div className="vt-report" aria-live="polite">
                {rate.isPending ? (
                  "Rating your look…"
                ) : d ? (
                  <>
                    <h2>
                      {d.overall_score}/10 · {d.verdict}
                    </h2>
                    <p>{d.summary}</p>
                    <b>Colour</b> {d.scores.color.reason}
                    <br />
                    <b>Style</b> {d.scores.styling.reason}
                    <p>
                      <b>Works well</b> {d.strengths[0]}
                    </p>
                    <b>Try next</b> {d.improvements[0]}
                  </>
                ) : (
                  <button onClick={() => score(result)}>
                    Rating unavailable · Retry rating
                  </button>
                )}
              </div>
              <fieldset disabled={lock}>
                <button className="vt-primary" onClick={() => generate()}>
                  <Sparkles size={17} />
                  Regenerate
                </button>
                <div className="vt-actions">
                  <button
                    onClick={() => {
                      clear();
                      A(false);
                      V("");
                    }}
                  >
                    Edit inputs
                  </button>
                  <button
                    onClick={() => {
                      prior.current = {
                        item,
                        kind,
                        mode,
                        base: layer ? previous : "",
                      };
                      V(result);
                      clear();
                      A(true);
                      I("");
                      C([]);
                      U("");
                      K(kind === "tops" ? "bottoms" : "tops");
                    }}
                  >
                    <Plus size={16} />
                    Add a layer
                  </button>
                </div>
              </fieldset>
            </>
          ) : (
            <>
              <p>See how a new piece looks on you.</p>
              <fieldset disabled={lock}>
                {layer ? (
                  <>
                    <h2>Layer another piece</h2>
                    <p>
                      A second pass can change the first item.{" "}
                      <button
                        onClick={() => {
                          clear();
                          R(previous);
                          const last = prior.current;
                          A(!!last.base);
                          V(last.base);
                          I(last.item);
                          K(last.kind);
                          M(last.mode);
                          L(false);
                          C([]);
                          score(previous);
                        }}
                      >
                        Return to first look
                      </button>
                    </p>
                  </>
                ) : (
                  <>
                    <h2>01 &nbsp; Your photo</h2>
                    {file(true)}
                  </>
                )}
                <h2>02 &nbsp; {layer ? "Next piece" : "The garment"}</h2>
                <div className="vt-tabs">
                  {["Image", "Product link"].map((v, i) => (
                    <button
                      key={v}
                      aria-pressed={link === !!i}
                      onClick={() => {
                        cancelLookup();
                        U("");
                        L(!!i);
                        E("");
                      }}
                    >
                      {i ? <Link2 size={15} /> : <ImagePlus size={15} />}
                      {v}
                    </button>
                  ))}
                </div>
                {link ? (
                  <>
                    <div className="vt-url">
                      <input
                        type="url"
                        placeholder="Paste product or image link"
                        aria-label="Product URL"
                        value={url}
                        onFocus={e => e.currentTarget.select()}
                        onChange={e => {
                          cancelLookup();
                          U(e.target.value);
                        }}
                        onKeyDown={e => {
                          if (e.key === "Enter" && url.trim() && !loading)
                            extract();
                        }}
                      />
                      {loading ? (
                        <LoaderCircle size={18} className="animate-spin" />
                      ) : (
                        url && (
                          <button
                            aria-label="Clear link"
                            onClick={() => {
                              cancelLookup();
                              U("");
                            }}
                          >
                            Clear
                          </button>
                        )
                      )}
                    </div>
                    <small role="status">
                      {loading
                        ? "Finding your garment…"
                        : notice ||
                          "Paste a product link, image address or screenshot."}
                    </small>
                    {notice && (
                      <div style={{ marginTop: 12 }}>{file(false)}</div>
                    )}
                  </>
                ) : (
                  <>
                    {file(false)}
                    {choices.length > 0 && (
                      <div className="vt-choices">
                        {choices.map((x, i) => (
                          <button
                            key={i}
                            aria-pressed={item === x}
                            onClick={() => I(x)}
                          >
                            <img src={x} alt={"Option " + (i + 1)} />
                          </button>
                        ))}
                        Check the item and colour before trying it on.
                      </div>
                    )}
                    <div className="vt-fields">
                      <label>
                        Garment
                        <select value={kind} onChange={e => K(e.target.value)}>
                          {options.map(([id, v]) => (
                            <option key={id} value={id}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Product photo
                        <select value={mode} onChange={e => M(e.target.value)}>
                          <option value="model">On a model</option>
                          <option value="flat-lay">Item alone</option>
                        </select>
                      </label>
                      <label>
                        Occasion
                        <select
                          value={occasion}
                          onChange={e => T(e.target.value)}
                        >
                          {["Casual", "Work", "Date", "Party", "Formal"].map(
                            v => (
                              <option key={v}>{v}</option>
                            )
                          )}
                        </select>
                      </label>
                    </div>
                  </>
                )}
                <div className="vt-tabs" aria-label="Generation mode">
                  <button
                    aria-pressed={steps === 20}
                    onClick={() => setSteps(20)}
                  >
                    Quick
                  </button>
                  <button
                    aria-pressed={steps === 50}
                    onClick={() => setSteps(50)}
                  >
                    High detail
                  </button>
                </div>
                <label className="vt-consent">
                  <input
                    type="checkbox"
                    checked={ok}
                    onChange={e => O(e.target.checked)}
                  />
                  I have permission to send these photos to the public FASHN
                  demo on Hugging Face and the result to Gemini for rating.
                  Files may be accessible by link. Avoid sensitive photos.
                </label>
                <button
                  className="vt-primary"
                  disabled={
                    link ? loading || !url.trim() : !person || !item || !ok
                  }
                  onClick={link ? extract : () => generate()}
                >
                  {link ? (
                    <>
                      {loading
                        ? "Finding garment…"
                        : notice
                          ? "Retry link"
                          : "Preview garment"}
                      <ArrowRight size={16} />
                    </>
                  ) : busy ? (
                    <>
                      <LoaderCircle className="animate-spin" size={18} />
                      {busy}
                    </>
                  ) : (
                    <>
                      <Sparkles size={17} />
                      Generate Try-On
                    </>
                  )}
                </button>
                {!person && !item && !link && (
                  <button
                    className="vt-demo"
                    onClick={() => {
                      P(sample);
                      I(denim);
                      L(false);
                      K("tops");
                      M("model");
                      clear();
                    }}
                  >
                    Use the sample photos
                  </button>
                )}
              </fieldset>
            </>
          )}
          {error && (
            <div
              className="vt-error"
              role="alert"
              ref={el => el?.scrollIntoView({ block: "nearest" })}
            >
              {error}
              {download && !busy && (
                <button
                  className="vt-primary"
                  style={{ marginTop: 12 }}
                  onClick={() => generate(true)}
                >
                  Retry download
                </button>
              )}
            </div>
          )}
          <small>AI preview · Details and fit may vary.</small>
        </section>
      </main>
    </div>
  );
}
