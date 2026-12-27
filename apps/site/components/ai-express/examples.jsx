"use client";

import { useEffect, useId, useRef, useState } from "react";
import Markdown from "react-markdown";
import { ArrowRight, BookOpen, ChevronDown, ExternalLink, Heart, Plus, Send } from "lucide-react";
import { api, CopyButton, ErrorLine, Heading, Loading, Modal, SearchBox, useResource } from "./shared.jsx";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const httpsHref = value => {
  const url = URL.parse(value);
  return url?.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
};
const markdownComponents = {
  a: ({ href, children }) => href ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <span>{children}</span>,
  h1: ({ children }) => <h4>{children}</h4>,
  h2: ({ children }) => <h4>{children}</h4>,
  h3: ({ children }) => <h4>{children}</h4>,
};

function ResultText({ value }) {
  return <div className="aix-result-text">
    <Markdown skipHtml disallowedElements={["img"]} urlTransform={httpsHref} components={markdownComponents}>
      {value}
    </Markdown>
  </div>;
}

function ResultEditor({ value, onChange }) {
  const id = useId();
  const input = useRef(null);
  const [preview, setPreview] = useState(false);
  function format(prefix, suffix = "") {
    const field = input.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const selected = value.slice(start, end) || "ข้อความ";
    const next = value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    if (next.length > 12000) return;
    onChange(next);
    field.focus();
    requestAnimationFrame(() => field.setSelectionRange(start + prefix.length, start + prefix.length + selected.length));
  }
  return <div className="stack aix-post-editor">
    <label htmlFor={id}>ข้อความผลลัพธ์</label>
    <div className="actions">
      <button type="button" className="btn small" disabled={preview} onClick={() => format("**", "**")}><strong>ตัวหนา</strong></button>
      <button type="button" className="btn small" disabled={preview} onClick={() => format("*", "*")}><i>ตัวเอียง</i></button>
      <button type="button" className="btn small" disabled={preview} onClick={() => format("\n\n### ")}>หัวข้อ</button>
      <button type="button" className="btn small" disabled={preview} onClick={() => format("\n\n- ")}>รายการ</button>
      <button type="button" className="btn small" aria-pressed={preview} onClick={() => setPreview(!preview)}>ดูตัวอย่าง</button>
    </div>
    <textarea id={id} ref={input} value={value} onChange={e => onChange(e.target.value)} maxLength={12000}
      rows={6} hidden={preview} placeholder="อธิบายผลที่ได้และเหตุผลที่น่าสนใจ" />
    {preview && (value.trim() ? <ResultText value={value} /> : <p className="empty">ยังไม่มีข้อความให้ดูตัวอย่าง</p>)}
  </div>;
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(new Error("อ่านภาพไม่ได้ กรุณาเลือกไฟล์อีกครั้ง"));
    reader.readAsDataURL(file);
  });
}

function SubmitExample({ close }) {
  const [result, setResult] = useState("");
  const [donate, setDonate] = useState(false);
  const [image, setImage] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!image) { setImagePreview(""); return; }
    const url = URL.createObjectURL(image);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const { title, category, author, email, prompt, resultUrl, imageAlt, bank, holder, account } =
      Object.fromEntries(new FormData(event.currentTarget));
    if (!result.trim() && !resultUrl.trim() && !image) {
      setError("แนบผลลัพธ์อย่างน้อยหนึ่งอย่าง ข้อความ ลิงก์ หรือภาพ");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("prompts", {
        title, category, author, email: email.trim(), prompt, result,
        resultUrl: resultUrl.trim() || null,
        ...(image && { image: { alt: imageAlt, data: await readImage(image) } }),
        ...(donate && { donation: { bank, holder, account }, donationConsent: true }),
      });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <Modal close={() => { if (!busy) close(); }} title={done ? "ได้รับกระทู้แล้ว" : "แชร์ตัวอย่าง Prompt"}>
    {done ? <div className="stack">
      <p role="status">ทีมงานจะตรวจ Prompt และผลลัพธ์ก่อนเผยแพร่ในหน้านี้</p>
      <button className="btn primary" onClick={close}>กลับไปที่ตัวอย่าง</button>
    </div> : <form className="stack" onSubmit={submit}>
      <fieldset className="stack" disabled={busy}>
        <label>หัวข้อกระทู้<input name="title" required maxLength={120} /></label>
        <div className="aix-post-fields">
          <label>ชื่อผู้เขียน<input name="author" required maxLength={100} /></label>
          <label>หมวดหมู่<input name="category" required maxLength={60} placeholder="เช่น สรุปงาน" /></label>
        </div>
        <label>อีเมลติดต่อทีมงาน (ไม่บังคับ)<input name="email" type="email" maxLength={254} />
          <small>ทีมงานเห็นอีเมลนี้ในหลังบ้าน</small>
        </label>
        <label>Prompt ที่ใช้<textarea required name="prompt" rows={5} maxLength={8000} /></label>
        <ResultEditor value={result} onChange={setResult} />
        <label>ลิงก์ผลลัพธ์<input type="url" name="resultUrl" maxLength={1024} placeholder="https://…" /></label>
        <label>ภาพประกอบ
          <input type="file" accept={imageTypes.join(",")} onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (!imageTypes.includes(file.type) || file.size > 2 * 1024 * 1024) {
              setError("เลือก JPG, PNG หรือ WebP ขนาดไม่เกิน 2 MB");
              return;
            }
            setError("");
            setImage(file);
          }} />
          <small>ภาพนิ่ง JPG, PNG หรือ WebP สูงสุด 2 MB</small>
        </label>
        {image && <div className="stack">
          {imagePreview && <img className="aix-result-image" src={imagePreview} alt="ตัวอย่างภาพที่เลือก" />}
          <label>คำอธิบายภาพ<input name="imageAlt" required maxLength={200} /></label>
          <button className="text" type="button" onClick={() => setImage(null)}>เอาภาพออก</button>
        </div>}
        <label className="aix-post-check"><input type="checkbox" checked={donate} onChange={e => setDonate(e.target.checked)} />
          แสดงบัญชีรับการสนับสนุนของผู้เขียนเมื่อกระทู้เผยแพร่
        </label>
        {donate && <div className="notice stack">
          <label>ธนาคาร<input name="bank" required maxLength={100} /></label>
          <label>ชื่อเจ้าของบัญชี<input name="holder" required maxLength={140} /></label>
          <label>เลขบัญชี<input name="account" required maxLength={32} inputMode="numeric" /></label>
        </div>}
      </fieldset>
      <ErrorLine error={error} />
      <button className="btn primary" disabled={busy}><Send />{busy ? "กำลังส่ง…" : "ส่งกระทู้ให้ทีมตรวจ"}</button>
    </form>}
  </Modal>;
}

export function Examples() {
  const { data, error, loading, refresh } = useResource("prompts");
  const [category, choose] = useState("");
  const [query, search] = useState("");
  const [open, toggle] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const categories = [...new Set(data?.map(row => row.category))];
  const rows = data?.filter(row => (!category || category === row.category) &&
    [row.title, row.prompt, row.author].join(" ").toLowerCase().includes(query.trim().toLowerCase()));

  return <section className="aix-section" id="examples" aria-labelledby="aix-examples-title" tabIndex={-1}>
    <Heading Icon={BookOpen} id="aix-examples-title" sub="ดู Prompt ที่ใช้จริงและผลลัพธ์ที่ทีมงานคัดเลือก">
      ตัวอย่าง <em>Prompt</em>
    </Heading>
    <div className="toolbar">
      <button className="btn primary" onClick={() => setSubmitting(true)}><Plus />แชร์ตัวอย่าง Prompt</button>
      <SearchBox value={query} set={value => { search(value); toggle(null); }} placeholder="ค้นหาตัวอย่าง" />
      <select aria-label="กรองหมวดหมู่ Prompt" value={category} onChange={e => { choose(e.target.value); toggle(null); }}>
        <option value="">ทุกหมวดหมู่</option>
        {categories.map(value => <option key={value}>{value}</option>)}
      </select>
    </div>
    <ErrorLine error={error} retry={refresh} />
    {loading && !data && <Loading kind="aix-examples-skeleton" count={4} />}
    {rows?.length === 0 && <p className="empty">{data.length ? "ไม่พบตัวอย่างที่ตรงกับการค้นหา" : "ยังไม่มีตัวอย่างที่เผยแพร่"}</p>}
    {rows?.map((post, index) => {
      const expanded = open === null ? index === 0 : open === post.id;
      return <article className="panel example" key={post.id}>
        <button className="expand" aria-expanded={expanded} aria-controls={expanded ? "example-" + post.id : undefined}
          onClick={() => toggle(expanded ? "" : post.id)}>
          <BookOpen /><span className="aix-example-title">{post.title}<small>{post.category} · {post.author}</small></span><ChevronDown />
        </button>
        {expanded && <div id={"example-" + post.id}>
          <div className="duo">
            <div>
              <div className="line"><h3>Prompt</h3><CopyButton value={post.prompt} /></div>
              <pre>{post.prompt}</pre>
            </div>
            <ArrowRight aria-hidden />
            <div className="stack">
              <h3>ผลลัพธ์ตัวอย่าง</h3>
              {post.result && <ResultText value={post.result} />}
              {post.resultUrl && <a className="text" href={post.resultUrl} target="_blank" rel="noreferrer">
                เปิดลิงก์ผลลัพธ์ <ExternalLink aria-hidden />
              </a>}
              {post.imageAlt && <img loading="lazy" className="aix-result-image" alt={post.imageAlt}
                src={`/api/ai-express/prompts/${post.id}/image`} />}
            </div>
          </div>
          {post.donation && <div className="notice aix-author-donation">
            <strong><Heart aria-hidden /> สนับสนุนผู้เขียน</strong>
            <p>{post.donation.bank} · {post.donation.holder}</p>
            <div className="actions"><b>{post.donation.account}</b>
              <CopyButton value={post.donation.account} label="คัดลอกเลขบัญชีผู้เขียน" />
            </div>
          </div>}
        </div>}
      </article>;
    })}
    {submitting && <SubmitExample close={() => setSubmitting(false)} />}
  </section>;
}
