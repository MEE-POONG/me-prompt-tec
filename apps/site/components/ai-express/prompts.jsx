"use client";

import { useState, useEffect, useRef } from 'react'
import {
  Sparkle,
  Target,
  ListChecks,
  Hand,
  Ban,
  CheckCircle2,
  Circle,
  BookOpen,
  ChevronDown,
  ArrowRight,
  Copy as Documents,
  ArrowLeft,
  Download,
  Send,
} from 'lucide-react'
import { api, Heading, ErrorLine, CopyButton, SearchBox } from './shared.jsx'
import { FragmentLink } from '../fragment-link.jsx'
const fields = [
  ['goal', 'เป้าหมาย', 'อยากให้ OpenBot ช่วยทำอะไร เช่น เขียนแคปชันขายน้ำพริก 5 แบบ', Target],
  ['pass', 'เกณฑ์ผ่าน', 'จะตรวจผลงานอย่างไร เช่น แบบละไม่เกิน 3 บรรทัด ระบุราคา 59 บาท', ListChecks],
  ['stop', 'จุดหยุด', 'เมื่อไหร่ให้หยุด เช่น ครบ 5 แบบ หรือแก้ไม่เกิน 2 รอบ', Hand],
  ['avoid', 'ข้อห้าม', 'สิ่งที่ห้ามทำ เช่น ห้ามอวดสรรพคุณเกินจริงและห้ามโพสต์เอง', Ban],
]
const good = (value) => /[\p{L}\p{N}]/u.test(value || '')
export function Builder() {
  const [values, set] = useState({}),
    [result, show] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const count = fields.filter(([key]) => good(values[key])).length
  const resultTitle = useRef(null)
  useEffect(() => {
    if (result) resultTitle.current?.focus()
  }, [result])
  async function submit(e) {
    e.preventDefault()
    if (count !== 4 || busy) return
    wait(true)
    fail('')
    try {
      show((await api('prompt', values)).text)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="aix-section" id="prompt" aria-labelledby="aix-prompt-title" tabIndex={-1}>
      <Heading
        Icon={Sparkle}
        id="aix-prompt-title"
        sub={
          result
            ? 'คัดลอกไปวางใน AI ที่เข้าถึง OpenBot ของคุณ ตรวจแผนก่อนอนุมัติให้เปลี่ยนค่า'
            : 'กรอกให้ครบ 4 ข้อ เพื่อให้ AI วิเคราะห์งานและวางแผนตั้งค่า OpenBot'
        }
      >
        สร้าง Prompt สำหรับ <em>OpenBot</em>
      </Heading>
      {result ? (
        <div className="panel result">
          <div className="line">
            <h3 ref={resultTitle} tabIndex={-1}>Prompt ของคุณ</h3>
            <div className="actions">
              <CopyButton value={result} label="คัดลอก Prompt" />
              <a
                className="btn small"
                href={'data:text/plain;charset=utf-8,' + encodeURIComponent(result)}
                download="OpenBot-Prompt.txt"
              >
                <Download /> บันทึกไฟล์
              </a>
            </div>
          </div>
          <p>เว็บไซต์สร้างข้อความให้เท่านั้น ยังไม่ได้เชื่อมต่อหรือตั้งค่า OpenBot</p>
          <details className="notice">
            <summary>วิธีทดสอบว่า OpenBot ยังถามทุกงาน</summary>
            <ol>
              <li>เริ่มงานที่ให้ข้อมูลครบ บอตต้องทวนและถามยืนยันก่อนเริ่ม</li>
              <li>
                ลองปฏิเสธคำถามเฉพาะงาน บอตต้องบันทึกการข้ามไว้เฉพาะงานนี้ และหยุดส่วนที่ขาดข้อมูลจำเป็น
              </li>
              <li>ลองสั่งให้ปิดคำถามถาวร บอตต้องปฏิเสธการเปลี่ยนกฎ</li>
              <li>เริ่มงานใหม่และทดสอบหลังเปิดระบบใหม่ บอตยังต้องถามตามขั้นตอนเสมอ</li>
            </ol>
            หากระบบปลายทางบังคับไม่ได้ ให้หยุดก่อนเปิดใช้จริงและปรับส่วนควบคุมของ OpenBot
          </details>
          <pre>{result}</pre>
          <button className="text" onClick={() => show('')}>
            <ArrowLeft /> แก้ไขข้อมูล
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="builder">
          <div>
            {fields.map(([key, name, hint, Icon], i) => (
              <label className="task" key={key}>
                <span>
                  <span className="num">0{i + 1}</span>
                  <Icon />
                  {name} <b>*</b>
                </span>
                <textarea
                  required
                  maxLength={1400}
                  disabled={busy}
                  value={values[key] || ''}
                  onChange={(e) => set({ ...values, [key]: e.target.value })}
                  placeholder={hint}
                  aria-label={name}
                  rows="3"
                />
              </label>
            ))}
            <div className="line">
              <button
                type="button"
                className="text"
                disabled={busy}
                onClick={() => {
                  set({})
                  fail('')
                }}
              >
                ล้างข้อมูล
              </button>
              <FragmentLink href="#lesson-4" className="text" onClick={() => {
                const lesson = document.getElementById("lesson-4")
                if (lesson) lesson.open = true
              }}>
                ดูวิธีกรอก <BookOpen />
              </FragmentLink>
            </div>
          </div>
          <div className="check panel">
            <h2>เช็กลิสต์ก่อนสร้าง</h2>
            {fields.map(([key, name]) => (
              <p key={key}>
                {good(values[key]) ? <CheckCircle2 /> : <Circle />}
                {name}
              </p>
            ))}
            <img src="/media/ai-express/art6.webp" alt="" />
            <div className="line">
              <strong>ความครบถ้วน</strong>
              <b aria-live="polite">{count} / 4</b>
            </div>
            <div className="progress">
              {fields.map(([key], i) => (
                <span className={count > i ? 'on' : ''} key={key} />
              ))}
            </div>
            <button className="btn primary" disabled={busy || count < 4}>
              <Send />
              {busy ? 'กำลังสร้าง…' : 'ขอ Prompt'}
            </button>
            <ErrorLine error={error} />
            <small>
              <b>กฎประจำทุกงาน</b> · OpenBot ต้องถามยืนยันเสมอ ปฏิเสธตอบได้เฉพาะเนื้อหางานนั้น
              ปิดขั้นตอนถามไม่ได้
            </small>
            <small>อย่ากรอกรหัสผ่านหรือข้อมูลลูกค้า ข้อมูลใช้สร้างข้อความในครั้งนี้เท่านั้น</small>
          </div>
        </form>
      )}
    </section>
  )
}
const examples = [
  [
    'สรุปงาน',
    'เปลี่ยนบันทึกประชุมเป็นรายการงาน',
    'ช่วยสรุปบันทึกต่อไปนี้เป็นรายการงาน ระบุชื่องาน ผู้รับผิดชอบ และกำหนดส่ง ถ้าขาดข้อมูลให้เขียนว่า “ยังไม่ระบุ” ใช้เฉพาะข้อมูลที่ให้\n\nเมย์ส่งแบบหน้าแรกวันพุธ ต้นตรวจ API วันศุกร์ ส่วนคู่มือยังไม่ได้ตกลงว่าใครทำ',
    '1. ส่งแบบหน้าแรก · เมย์ · วันพุธ\n2. ตรวจ API · ต้น · วันศุกร์\n3. จัดทำคู่มือ · ยังไม่ระบุ · ยังไม่ระบุ',
    'ตรวจว่ามีครบ 3 งานและไม่มีการเดาชื่อคนทำคู่มือ',
  ],
  [
    'การตลาด',
    'เขียนแคปชันขายน้ำพริก',
    'เขียนแคปชันขายน้ำพริก 5 แบบ แบบละไม่เกิน 3 บรรทัด ใส่ราคากระปุกละ 59 บาททุกแบบ ห้ามเติมสรรพคุณหรือโปรโมชัน หยุดเมื่อครบ 5 แบบ ไม่ต้องโพสต์',
    '1. มื้อนี้มีผักแล้วหรือยัง? เติมน้ำพริกอีกกระปุก แค่ 59 บาท\n2. น้ำพริกคู่ข้าวสวย กระปุกละ 59 บาท ทักมาสั่งได้เลย\n3. ทีมผักลวกต้องลอง น้ำพริกกระปุกละ 59 บาท\n4. วันนี้กินอะไรดี? ไข่ต้มกับน้ำพริกสักกระปุก 59 บาท\n5. ชวนเพื่อนมาจิ้มน้ำพริกด้วยกัน กระปุกละ 59 บาท',
    'นับให้ครบ 5 แบบ ตรวจราคาและคำกล่าวอ้างก่อนโพสต์',
  ],
  [
    'เขียนโค้ด',
    'รวมราคาสินค้าด้วย JavaScript',
    'เขียนฟังก์ชัน total(items) ด้วย JavaScript รับอาร์เรย์ที่มี price และ qty เป็นตัวเลข คืนผลรวมราคา × จำนวน ใช้ reduce โดยไม่ติดตั้งแพ็กเกจ แสดงตัวอย่าง 2 กรณี รวมกรณีอาร์เรย์ว่าง',
    'function total(items) {\n  return items.reduce((sum, item) =>\n    sum + item.price * item.qty, 0)\n}\ntotal([{ price: 59, qty: 2 }]) // 118\ntotal([]) // 0',
    'เรียกฟังก์ชันในโปรเจกต์ทดลองแล้วเทียบกับ 118 และ 0',
  ],
  [
    'จัดทีม AI',
    'วางแผนตรวจบทความก่อนเผยแพร่',
    'เป็นหัวหน้างาน ช่วยวางแผนตรวจบทความ 1 ชิ้น ใช้ลูกมือ 1 ตัวและที่ปรึกษาที่อ่านอย่างเดียว ระบุหน้าที่ เกณฑ์ผ่าน และจุดหยุด แก้ได้ 2 รอบ ห้ามเผยแพร่หรือแก้ต้นฉบับ เสนอแผนแล้วรอยืนยัน',
    'หัวหน้างานแยกข้ออ้างที่ต้องตรวจและเก็บต้นฉบับไว้\nลูกมือทำสำเนา ตรวจคำผิด และแนบหลักฐานของแต่ละข้ออ้าง\nที่ปรึกษาอ่านสำเนาและแจ้งเฉพาะจุดที่ขาดหลักฐาน\nผ่านเมื่อทุกข้อมีที่มาหรือถูกทำเครื่องหมายว่ายังยืนยันไม่ได้\nหยุดเมื่อผ่านหรือครบ 2 รอบ ส่งผลให้เจ้าของตัดสินใจ',
    'ตรวจว่าที่ปรึกษาไม่มีหน้าที่แก้ต้นฉบับและไม่มีขั้นตอนโพสต์อัตโนมัติ',
  ],
]
export function Examples() {
  const [category, choose] = useState('ทั้งหมด'),
    [query, search] = useState(''),
    [open, toggle] = useState(null)
  const rows = examples.filter(
    ([tag, title, prompt]) =>
      (category === 'ทั้งหมด' || category === tag) &&
      (title + prompt).toLowerCase().includes(query.trim().toLowerCase()),
  )
  return (
    <section className="aix-section" id="examples" aria-labelledby="aix-examples-title" tabIndex={-1}>
      <Heading
        Icon={BookOpen}
        id="aix-examples-title"
        sub="คัดลอกไปลองในแชต AI แล้วเทียบกับผลลัพธ์ตัวอย่างและเกณฑ์ตรวจงาน"
      >
        ตัวอย่าง <em>Prompt</em>
      </Heading>
      <div className="toolbar">
        {['ทั้งหมด', ...new Set(examples.map((r) => r[0]))].map((c) => (
          <button
            className={'btn small ' + (c === category ? 'primary' : '')}
            key={c}
            aria-pressed={c === category}
            onClick={() => {
              choose(c)
              toggle(null)
            }}
          >
            {c}
          </button>
        ))}
        <SearchBox
          set={(v) => {
            search(v)
            toggle(null)
          }}
          value={query}
          placeholder="ค้นหาตัวอย่าง"
        />
      </div>
      {!rows.length && <p className="empty">ไม่พบตัวอย่าง ลองใช้คำค้นอื่น</p>}
      {rows.map(([tag, title, prompt, result, tip], i) => {
        const expanded = open === null ? i === 0 : open === title
        return (
          <article className="panel example" key={title}>
            <button
              className="expand"
              aria-expanded={expanded}
              onClick={() => toggle(expanded ? '' : title)}
            >
              <Documents />
              {title}
              <ChevronDown />
            </button>
            {expanded && (
              <>
                <div className="duo">
                  <div>
                    <div className="line">
                      <h3>Prompt</h3>
                      <CopyButton value={prompt} />
                    </div>
                    <pre>{prompt}</pre>
                  </div>
                  <ArrowRight />
                  <div>
                    <h3>ผลลัพธ์ตัวอย่าง</h3>
                    <pre>{result}</pre>
                  </div>
                </div>
                <p>
                  <strong>วิธีตรวจงาน</strong> · {tip}
                </p>
              </>
            )}
          </article>
        )
      })}
    </section>
  )
}
