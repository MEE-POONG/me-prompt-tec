"use client";

import { useState, useEffect } from 'react'
import { ShieldUser, LogOut, Plus, Send, Save, ScanSearch, Trash2 } from 'lucide-react'
import { api, useResource, Loading, ErrorLine, Status, statuses, date, Modal } from './shared.jsx'
function Login({ done, expired }) {
  const [email, set] = useState(''),
    [challenge, step] = useState(false),
    [code, input] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  async function login(e) {
    e.preventDefault()
    wait(true)
    fail('')
    try {
      if (challenge) {
        await api('verify', { email, code })
        done()
      } else {
        await api('login', { email })
        step(true)
      }
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <section className="wrap centerPage login">
      <img src="/media/ai-express/page4.webp" alt="" />
      <form className="panel stack" onSubmit={login}>
        <h1>
          <ShieldUser /> สำหรับผู้ดูแลระบบ
        </h1>
        {expired && <div className="notice">เซสชันสิ้นสุดแล้ว กรุณายืนยัน OTP ใหม่</div>}
        {challenge ? (
          <>
            <p>หากอีเมลนี้เป็นผู้ดูแล คุณจะได้รับรหัส 6 หลัก ใช้ได้ครั้งเดียวภายใน 5 นาที</p>
            <label>
              รหัส OTP
              <input
                autoFocus
                type="text"
                name="otp"
                required
                value={code}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                onChange={(e) => input(e.target.value)}
              />
            </label>
          </>
        ) : (
          <label>
            อีเมลผู้ดูแลระบบ
            <input
              type="email"
              required
              value={email}
              autoComplete="username"
              placeholder="กรอกอีเมลของคุณ"
              onChange={(e) => set(e.target.value)}
            />
          </label>
        )}
        <ErrorLine error={error} />
        <button className="btn primary" disabled={busy}>
          <Send />
          {busy ? 'กำลังดำเนินการ…' : challenge ? 'ยืนยัน OTP' : 'ขอรหัส OTP'}
        </button>
        {challenge ? (
          <button
            type="button"
            className="text"
            disabled={busy}
            onClick={() => {
              step(false)
              input('')
              fail('')
            }}
          >
            กลับไปขอรหัสใหม่
          </button>
        ) : (
          <small>ต้องยืนยันรหัสทางอีเมลทุกครั้งที่เข้าสู่ระบบ</small>
        )}
      </form>
    </section>
  )
}
function Report({ report: r, repo }) {
  if (!r) return null
  return (
    <div className="notice">
      <h3>ผลคัดกรองเบื้องต้น · {date(r.at)}</h3>
      <p>
        {r.ref} · {r.sha.slice(0, 10)}
      </p>
      <p>
        อ่าน {r.files.length} จาก {r.candidates} ไฟล์ที่เข้าเกณฑ์{' '}
        {r.truncated ? '(GitHub ส่งรายชื่อมาไม่ครบ)' : ''} · อ่านล้มเหลว {r.failed} ไฟล์
      </p>
      <strong>
        {r.flags.length
          ? 'พบจุดที่ต้องตรวจต่อ ' + r.flags.length + ' จุด'
          : 'ไม่พบรูปแบบที่เฝ้าระวังในไฟล์ที่อ่าน'}
      </strong>
      {r.flags.map(({ path, line, reason }, i) => (
        <p key={i}>
          {reason}
          <br />
          <a
            className="text"
            target="_blank"
            rel="noreferrer"
            href={
              repo +
              '/blob/' +
              r.sha +
              '/' +
              path.split('/').map(encodeURIComponent).join('/') +
              '#L' +
              line
            }
          >
            {path} บรรทัด {line}
          </a>
        </p>
      ))}
      <details>
        <summary>ไฟล์ที่อ่าน</summary>
        <pre>{r.files.join('\n')}</pre>
      </details>
      <small>
        อ่านเฉพาะซอร์สข้อความบางส่วน ไม่รันโค้ด ไม่ตรวจไบนารีหรือแพ็กเกจทั้งหมด
        ผลนี้ใช้ประกอบการตรวจโดยคนเท่านั้น
      </small>
    </div>
  )
}
const blank = {
  title: '',
  repo: '',
  sourceUrl: '',
  version: '',
  detail: '',
  note: '',
  status: 'pending',
  published: false,
}
function Editor({ item, close, reload }) {
  const [base, store] = useState(item),
    [value, set] = useState({ ...blank, ...item }),
    [busy, wait] = useState(''),
    [error, fail] = useState('')
  const path = 'admin/items/' + (base.id || 'new')
  const dirty = Object.keys(blank).some((k) => value[k] !== base[k])
  const field = (k) => ({ value: value[k] ?? '', onChange: (e) => set({ ...value, [k]: e.target.value }) })
  async function run(action) {
    if (action === 'remove' && !confirm('ลบรายการและอีเมลผู้เสนอออกจากระบบหรือไม่?')) return
    if (
      action === 'scan' &&
      base.reviewedAt &&
      !confirm('เมื่อตรวจใหม่สำเร็จ สถานะจะกลับเป็นกำลังตรวจสอบและล้างผลสรุปเดิม ดำเนินการต่อหรือไม่?')
    )
      return
    wait(action)
    fail('')
    try {
      const data = { revision: base.revision }
      if (action === 'save') {
        for (const k of Object.keys(blank)) data[k] = value[k]
        data.sourceUrl = value.sourceUrl?.trim() || null
      }
      const saved = await api(path + (action === 'save' ? '' : '/' + action), data)
      reload()
      if (action === 'scan') {
        store(saved)
        set(saved)
      } else close()
    } catch (e) {
      fail(e.message)
    } finally {
      wait('')
    }
  }
  return (
    <Modal
      close={() => {
        if (!busy) close()
      }}
      title={base.id ? 'ตรวจและแก้ไขซอฟต์แวร์' : 'เพิ่มซอฟต์แวร์'}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          run('save')
        }}
      >
        <fieldset className="stack" disabled={!!busy}>
          {base.email && (
            <small>
              ผู้เสนอ {base.email} · {date(base.submittedAt)}
            </small>
          )}
          <label>
            ชื่อซอฟต์แวร์
            <input required maxLength={100} {...field('title')} />
          </label>
          <label>
            ลิงก์ GitHub
            <input required type="url" placeholder="https://github.com/owner/repo" {...field('repo')} />
          </label>
          <label>
            ลิงก์บทความอ้างอิง (ถ้ามี)
            <input type="url" maxLength={1024} placeholder="https://" {...field('sourceUrl')} />
          </label>
          <label>
            เวอร์ชัน (แท็กหรือ commit บน GitHub)
            <input maxLength={64} placeholder="v1.0.0" {...field('version')} />
          </label>
          <label>
            รายละเอียด
            <textarea rows={2} maxLength={700} {...field('detail')} />
          </label>
          {base.id && !dirty ? (
            <>
              <button className="btn small" type="button" onClick={() => run('scan')}>
                <ScanSearch />
                {busy === 'scan' ? 'กำลังอ่านซอร์ส…' : 'สแกน Markdown และสคริปต์'}
              </button>
              <small>
                อ่านได้สูงสุด 16 ไฟล์ ขนาดไม่เกิน 180 KB ต่อไฟล์ หากไม่ระบุแท็กจะอ่านจากสาขาหลัก
              </small>
            </>
          ) : (
            <small>บันทึกการเปลี่ยนแปลงก่อนสแกนโค้ด</small>
          )}
          {value.version === base.version && value.repo === base.repo && (
            <Report report={base.report} repo={base.repo} />
          )}
          <label>
            <span id="aix-status-label">สถานะการตรวจสอบ</span>
            <select aria-labelledby="aix-status-label" {...field('status')}>
              {Object.entries(statuses).map(([k, v]) => (
                <option value={k} key={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            ผลตรวจของผู้ดูแลที่จะแสดงต่อสาธารณะ
            <textarea
              rows={3}
              maxLength={1200}
              {...field('note')}
              placeholder="ระบุสิ่งที่ตรวจ หลักฐาน และข้อจำกัดของผลตรวจ"
            />
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={value.published}
              onChange={(e) => set({ ...value, published: e.target.checked })}
            />
            เผยแพร่ในคลังซอฟต์แวร์
          </label>
          <ErrorLine error={error} />
          <div className="line">
            <button className="btn primary" disabled={!!busy}>
              <Save />
              {busy === 'save' ? 'กำลังบันทึก…' : 'บันทึก'}
            </button>
            {base.id && (
              <button type="button" className="text danger" onClick={() => run('remove')}>
                <Trash2 /> ลบรายการ
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </Modal>
  )
}
function Bank({ initial, reload }) {
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [message, done] = useState('')
  async function save(data) {
    if (
      !confirm(
        data.disable
          ? 'ปิดรับการสนับสนุนและนำบัญชีออกหรือไม่?'
          : 'ยืนยันว่าข้อมูลบัญชีบริษัทถูกต้องและพร้อมเผยแพร่หรือไม่?',
      )
    )
      return
    wait(true)
    fail('')
    done('')
    try {
      await api('admin/donation', data)
      await reload()
      done('บันทึกแล้ว')
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <form
      className="panel stack"
      onSubmit={(e) => {
        e.preventDefault()
        save(Object.fromEntries(new FormData(e.currentTarget)))
      }}
    >
      <h2>บัญชีรับการสนับสนุน</h2>
      {['bank', 'company', 'account'].map((k, i) => (
        <label key={k}>
          {['ธนาคาร', 'ชื่อบัญชีบริษัท', 'เลขบัญชี'][i]}
          <input required key={initial?.[k] || '-'} name={k} defaultValue={initial?.[k] || ''} />
        </label>
      ))}
      <ErrorLine error={error} />
      <span role="status">{message}</span>
      <div className="actions">
        <button className="btn primary" disabled={busy}>
          {busy ? 'กำลังบันทึก…' : 'บันทึกและเผยแพร่'}
        </button>
        {initial && (
          <button
            type="button"
            className="text danger"
            disabled={busy}
            onClick={() => save({ disable: true })}
          >
            ปิดรับการสนับสนุน
          </button>
        )}
      </div>
    </form>
  )
}
function Desk({ logout, minutes }) {
  const [tab, choose] = useState(0),
    [editor, edit] = useState(null),
    [logoutError, fail] = useState('')
  const { data, loading, error, refresh } = useResource('admin/items')
  const rows = data?.items.filter((r) => (tab === 0 ? !r.published : r.published))
  return (
    <section className="wrap inside">
      <div className="line">
        <h1>จัดการ AI Express</h1>
        <button
          className="btn small"
          onClick={async () => {
            try {
              await api('admin/logout', {})
              logout()
            } catch (e) {
              fail(e.message)
            }
          }}
        >
          <LogOut />
          ออกจากระบบ
        </button>
      </div>
      <p>ออกจากระบบอัตโนมัติเมื่อไม่ได้ใช้งาน {minutes} นาที</p>
      <div className="toolbar">
        {['คิวส่วนตัว', 'รายการเผยแพร่', 'บัญชีบริษัท'].map((n, i) => (
          <button
            key={n}
            onClick={() => choose(i)}
            className={'btn small ' + (i === tab ? 'primary' : '')}
          >
            {n}
          </button>
        ))}
        {tab !== 2 && (
          <button className="btn small" onClick={() => edit({})}>
            <Plus /> เพิ่มซอฟต์แวร์
          </button>
        )}
      </div>
      <ErrorLine error={error || logoutError} retry={refresh} />
      {loading && !data && <Loading />}
      {data &&
        (tab === 2 ? (
          <Bank initial={data.donation} reload={refresh} />
        ) : !rows.length ? (
          <div className="empty">ยังไม่มีรายการในส่วนนี้</div>
        ) : (
          rows.map((o) => (
            <button className="software panel" key={o.id} onClick={() => edit(o)}>
              <span className="swbody">
                <b>
                  {o.title} {o.version}
                </b>
                <small>{o.repo}</small>
              </span>
              <Status status={o.status} />
              เปิดตรวจ
            </button>
          ))
        ))}
      {editor && <Editor item={editor} reload={refresh} close={() => edit(null)} />}
    </section>
  )
}
export default function Admin() {
  const { data, error, loading, refresh } = useResource('session')
  const [expired, mark] = useState(false),
    [closed, hide] = useState(false)
  const active = data?.active && !closed
  useEffect(() => {
    if (!active) return
    let timer,
      mostRecent = 0,
      pending
    const expire = () => {
      mark(true)
      hide(true)
    }
    const arm = (ms) => {
      clearTimeout(timer)
      timer = setTimeout(check, Math.max(0, ms) + 20)
    }
    async function check() {
      try {
        const r = await api('session')
        if (!r.active) expire()
        else arm(r.remaining)
      } catch {
        expire()
      }
    }
    async function report() {
      mostRecent = Date.now()
      try {
        arm((await api('admin/activity', {})).remaining)
      } catch {
        expire()
      }
    }
    function activity(e) {
      if (!e.isTrusted || document.hidden) return
      clearTimeout(pending)
      const delay = 15000 - (Date.now() - mostRecent)
      if (delay <= 0) report()
      else pending = setTimeout(report, delay)
    }
    function visible() {
      if (document.hidden) clearTimeout(pending)
      else check()
    }
    arm(data.remaining)
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']
    events.forEach((k) => window.addEventListener(k, activity, { passive: true }))
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('aix:expired', expire)
    return () => {
      clearTimeout(timer)
      clearTimeout(pending)
      events.forEach((k) => window.removeEventListener(k, activity))
      window.removeEventListener('aix:expired', expire)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [active, data])
  if (error)
    return (
      <section className="wrap inside">
        <ErrorLine error={error} retry={refresh} />
      </section>
    )
  if (loading && !data)
    return (
      <div className="wrap centerPage">
        <Loading kind="box" count={1} />
      </div>
    )
  return active ? (
    <Desk
      minutes={data.idle / 60000}
      logout={() => {
        hide(true)
        mark(false)
        refresh()
      }}
    />
  ) : (
    <Login
      expired={expired}
      done={async () => {
        await refresh()
        hide(false)
        mark(false)
      }}
    />
  )
}
