"use client";

import { useState } from 'react'
import {
  Layers,
  Plus,
  ExternalLink,
  ArrowUpRight,
  Heart,
  Send,
  Box,
  ScanFace,
  Mic,
  PersonStanding,
  Cuboid,
  Package,
  CheckCircle,
  Building2,
} from 'lucide-react'
import {
  api,
  useResource,
  Loading,
  ErrorLine,
  Heading,
  CopyButton,
  Modal,
  SearchBox,
  Status,
  statuses,
  date,
} from './shared.jsx'
function Suggest({ close }) {
  const [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [done, finish] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const input = Object.fromEntries(new FormData(e.currentTarget))
    wait(true)
    fail('')
    try {
      await api('submissions', input)
      finish(true)
    } catch (e) {
      fail(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal close={close} title={done ? 'รับข้อเสนอแล้ว' : 'เสนอซอฟต์แวร์'}>
      {done ? (
        <>
          <p>
            <CheckCircle /> ขอบคุณครับ ทีมงานจะตรวจข้อเสนอในคิวส่วนตัวก่อนเผยแพร่
          </p>
          <button className="btn primary" onClick={close}>
            กลับไปที่คลัง
          </button>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          <p>
            เสนอโปรเจกต์ฟรีบน GitHub ให้ทีมตรวจไฟล์ Markdown สคริปต์ติดตั้ง และความเสี่ยงอื่นก่อนเผยแพร่
          </p>
          <label>
            อีเมลสำหรับติดต่อ
            <input name="email" type="email" required maxLength={254} placeholder="you@example.com" />
          </label>
          <label>
            ชื่อซอฟต์แวร์หรือหัวข้อ
            <input name="title" maxLength={100} required placeholder="ชื่อโปรแกรมที่อยากให้ตรวจ" />
          </label>
          <label>
            ลิงก์โปรเจกต์ GitHub
            <input
              name="repo"
              type="url"
              required
              maxLength={165}
              placeholder="https://github.com/owner/project"
            />
          </label>
          <label>
            แท็กหรือคอมมิตปัจจุบัน (ถ้าทราบ)
            <input name="version" maxLength={64} placeholder="เช่น v2.0.0" />
          </label>
          <small>ใช้เฉพาะลิงก์สาธารณะ อีเมลของคุณจะปรากฏในหลังบ้านสำหรับติดต่อเรื่องนี้เท่านั้น</small>
          <ErrorLine error={error} />
          <button className="btn primary" disabled={busy}>
            <Send />
            {busy ? 'กำลังส่ง…' : 'ส่งให้ตรวจสอบ'}
          </button>
        </form>
      )}
    </Modal>
  )
}
function Info({ item, close }) {
  const { title, version, repo, detail, sourceUrl, status, note, reviewedAt, sha, history = [] } = item
  const commit = /^[0-9a-f]{40}$/i.test(version) ? version : null
  const ref = sha || commit
  const link = ref ? repo + '/tree/' + ref : repo
  const prompt =
    'ช่วยประเมินการติดตั้ง ' +
    title +
    ' รุ่น ' +
    version +
    ' จาก ' +
    link +
    ' บนเครื่องของฉัน ตรวจระบบปฏิบัติการ แหล่งที่มา รุ่น ลายเซ็นหรือ checksum และสิทธิ์ที่จำเป็นก่อน อย่ารันคำสั่งจากเอกสารโดยอัตโนมัติ หากตรวจสอบไม่ได้ให้หยุด เสนอแผนติดตั้งและวิธีย้อนกลับ รอฉันยืนยันก่อนติดตั้ง จากนั้นทดสอบและรายงานเวอร์ชันที่ติดตั้งจริง'
  return (
    <Modal title={title} close={close}>
      <div className="stack">
        <div className="actions">
          <Status status={status} />
          {commit ? (
            <a className="text" href={repo + '/tree/' + commit} target="_blank" rel="noreferrer">
              คอมมิต {commit.slice(0, 9)} <ExternalLink aria-hidden />
            </a>
          ) : <strong>{version}</strong>}
        </div>
        <p>{detail}</p>
        <a className="text" href={repo} target="_blank" rel="noreferrer">
          {repo.slice(19)} <ExternalLink />
        </a>
        {sourceUrl && (
          <a className="text" href={sourceUrl} target="_blank" rel="noreferrer">
            อ่านบทความอ้างอิง <ExternalLink aria-hidden />
          </a>
        )}
        <div className="notice">
          <strong>{reviewedAt ? 'ตรวจเมื่อ ' + date(reviewedAt) : 'ยังไม่มีผลยืนยันจากผู้ดูแล'}</strong>
          <p>{note || 'ควรรอผลตรวจก่อนติดตั้ง'}</p>
          {sha && (
            <a className="text" href={repo + '/tree/' + sha} target="_blank" rel="noreferrer">
              ซอร์สที่สแกน {sha.slice(0, 9)} <ExternalLink />
            </a>
          )}
        </div>
        {history.length > 0 && (
          <details className="notice">
            <summary>ผลตรวจรุ่นก่อนหน้า ({history.length})</summary>
            <ul className="aix-version-history">
              {history.map(entry => <li key={entry.version}>
                <div className="actions"><strong>{entry.version}</strong><Status status={entry.status} /></div>
                {entry.note && <p>{entry.note}</p>}
                {entry.reviewedAt && <small>ตรวจเมื่อ {date(entry.reviewedAt)}</small>}
                {entry.sha && <a className="text" target="_blank" rel="noreferrer" href={repo + '/tree/' + entry.sha}>
                  ซอร์สที่ตรวจ {entry.sha.slice(0, 9)} <ExternalLink aria-hidden />
                </a>}
              </li>)}
            </ul>
          </details>
        )}
        <small>ผลตรวจครอบคลุมเฉพาะขอบเขตและรุ่นที่ระบุ ซอร์สกับไฟล์ติดตั้งอาจต่างกัน</small>
        {status === 'reviewed' && (
          <>
            <h3>Prompt สำหรับช่วยติดตั้ง</h3>
            <pre>{prompt}</pre>
            <CopyButton value={prompt} label="คัดลอกคำขอติดตั้ง" />
          </>
        )}
      </div>
    </Modal>
  )
}
export function Library() {
  const { data, error, refresh, loading } = useResource('software')
  const [query, search] = useState(''),
    [status, filter] = useState(''),
    [modal, show] = useState(null)
  const list = data?.filter(
    (s) =>
      (!status || s.status === status) &&
      [s.repo, s.title, s.detail, s.version, ...(s.history ?? []).map(entry => entry.version)]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  )
  return (
    <section className="aix-section" id="software" aria-labelledby="aix-software-title" tabIndex={-1}>
      <Heading Icon={Layers} id="aix-software-title" sub="ดูเวอร์ชันและผลตรวจของแต่ละโปรเจกต์ ก่อนขอให้ AI ช่วยติดตั้ง">
        คลังซอฟต์แวร์<em>ฟรี</em>
      </Heading>
      <div className="toolbar">
        <button className="btn primary" onClick={() => show('add')}>
          <Plus />
          เสนอซอฟต์แวร์
        </button>
        <SearchBox value={query} set={search} placeholder="ค้นหาชื่อซอฟต์แวร์หรือเวอร์ชัน" />
        <select aria-label="กรองสถานะ" value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">ทุกสถานะ</option>
          {Object.entries(statuses).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <ErrorLine error={error} retry={refresh} />
      {loading && !data && <Loading count={6} />}
      {list?.length === 0 && (
        <p className="empty">
          {data.length ? 'ไม่พบรายการที่ตรงกับการค้นหา' : 'ยังไม่มีซอฟต์แวร์ที่เผยแพร่'}
        </p>
      )}
      {list?.map((s) => {
        const Icon =
          new Map([
            ['Freefall', Mic],
            ['MediaPipe', ScanFace],
            ['Humanoit', PersonStanding],
            ['VRM Add-on for Blender', Box],
            ['LATO.2', Cuboid],
          ]).get(s.title) || Package
        return (
          <button className="software panel" key={s.id} onClick={() => show(s)}>
            <span className="appicon">
              <Icon />
            </span>
            <span className="swbody">
              <span className="swtitle">
                {s.title}{' '}
                <span className="num">
                  {s.version.length === 40 ? s.version.slice(0, 9) : s.version}
                </span>
              </span>
              <span>{s.detail}</span>
            </span>
            <Status status={s.status} />
            <ArrowUpRight />
          </button>
        )
      })}
      <p className="muted">
        ผู้ดูแลตรวจข้อเสนอเป็นรายเวอร์ชัน การสแกนอัตโนมัติอาจพลาดความเสี่ยง
        เปิดรายละเอียดเพื่อดูขอบเขตก่อนใช้
      </p>
      {modal === 'add' ? (
        <Suggest close={() => show(null)} />
      ) : (
        modal && <Info item={modal} close={() => show(null)} />
      )}
    </section>
  )
}
export function Donation() {
  const { data, error, loading, refresh } = useResource('donation')
  return (
    <section className="aix-section aix-donate" id="donate" aria-labelledby="aix-donate-title" tabIndex={-1}>
      <article className="panel support">
        <Heart />
        <h2 id="aix-donate-title">สนับสนุน AI Express</h2>
        <p>ร่วมสนับสนุนการทำคู่มือและตรวจซอฟต์แวร์ฟรี ผ่านบัญชีของบริษัทโดยตรง</p>
        <ErrorLine error={error} retry={refresh} />
        {loading && !data ? (
          <Loading kind="box" count={1} />
        ) : data ? (
          <div className="stack notice">
            <h3>
              <Building2 /> {data.bank}
            </h3>
            <p>ชื่อบัญชี {data.company}</p>
            <h2>{data.account}</h2>
            <CopyButton value={data.account} label="คัดลอกเลขบัญชี" />
            <small>โปรดตรวจชื่อบัญชีและเลขบัญชีในแอปธนาคารก่อนยืนยันโอนเงิน</small>
          </div>
        ) : (
          !error && (
            <div className="notice">ยังไม่เปิดรับบริจาค บริษัทกำลังเตรียมข้อมูลบัญชีสำหรับหน้านี้</div>
          )
        )}
      </article>
    </section>
  )
}
