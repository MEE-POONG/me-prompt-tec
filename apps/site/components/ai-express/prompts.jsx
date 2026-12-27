"use client";

import { useState, useEffect, useRef } from 'react'
import {
  Sparkle,
  Target,
  ListChecks,
  Hand,
  Ban,
  Wrench,
  CheckCircle2,
  Circle,
  BookOpen,
  ArrowLeft,
  Download,
  Send,
} from 'lucide-react'
import { api, Heading, ErrorLine, CopyButton } from './shared.jsx'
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
    if (count !== fields.length || busy) return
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
            : 'กรอกข้อมูลหลัก 4 ข้อ และระบุเครื่องมือที่ใช้ได้ตามต้องการ'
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
            <div className="task">
              <label htmlFor="aix-prompt-tools">
                <span className="num" aria-hidden="true">05</span>
                <Wrench aria-hidden="true" />
                <span>ซอฟต์แวร์หรือเครื่องมือ</span>
              </label>
              <div>
                <input
                  id="aix-prompt-tools"
                  aria-describedby="aix-prompt-tools-hint"
                  maxLength={1400}
                  spellCheck={false}
                  disabled={busy}
                  value={values.tools || ''}
                  onChange={(e) => set({ ...values, tools: e.target.value })}
                  placeholder="เช่น Blender, FFmpeg, Photoshop"
                />
                <small id="aix-prompt-tools-hint">
                  ไม่บังคับ · คั่นชื่อด้วยจุลภาค (,) ให้ OpenBot เลือกใช้ตามความเหมาะสม
                </small>
              </div>
            </div>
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
              <b aria-live="polite">{count} / {fields.length}</b>
            </div>
            <div className="progress">
              {fields.map(([key], i) => (
                <span className={count > i ? 'on' : ''} key={key} />
              ))}
            </div>
            <button className="btn primary" disabled={busy || count < fields.length}>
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
