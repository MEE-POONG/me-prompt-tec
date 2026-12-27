"use client";

import { useEffect, useRef, useState } from 'react'
import { Check, Copy, X, Search } from 'lucide-react'
export async function api(path, data) {
  let res
  try {
    res = await fetch(
      '/api/ai-express/' + path,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-AI-Express': '1' },
            body: JSON.stringify(data),
          },
    )
  } catch {
    throw Error('ติดต่อเซิร์ฟเวอร์ไม่ได้ โปรดตรวจการเชื่อมต่อแล้วลองใหม่')
  }
  const result = await res.json().catch(() => {
    throw Error('เซิร์ฟเวอร์ไม่พร้อมใช้งาน')
  })
  if (!res.ok) {
    if (res.status === 401 && path.startsWith('admin/')) window.dispatchEvent(new Event('aix:expired'))
    throw Error(result.error || 'ทำรายการไม่ได้')
  }
  return result
}
export function useResource(path) {
  const [state, set] = useState({ loading: true })
  const id = useRef(0)
  function refresh() {
    const key = ++id.current
    set((s) => ({ ...s, loading: true, error: '' }))
    return api(path).then(
      (data) => {
        if (key === id.current) set({ data, loading: false })
      },
      (e) => {
        if (key === id.current) set((s) => ({ ...s, error: e.message, loading: false }))
      },
    )
  }
  useEffect(() => {
    refresh()
    return () => {
      id.current++
    }
  }, [path])
  return { ...state, refresh }
}
export function Loading({ count = 3, kind = 'row' }) {
  return (
    <div className={'skeleton ' + kind} role="status" aria-label="กำลังโหลดข้อมูล">
      {Array.from({ length: count }, (_, i) => (
        <div aria-hidden="true" key={i} />
      ))}
    </div>
  )
}
export function ErrorLine({ error, retry }) {
  return error ? (
    <div className="error" role="alert">
      {error}{' '}
      {retry && (
        <button className="text" onClick={retry}>
          ลองใหม่
        </button>
      )}
    </div>
  ) : null
}
export function Modal({ children, close, title }) {
  const dialog = useRef(null)
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => { event.preventDefault(); close() }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="modal">
        <button type="button" className="close circle" onClick={close} aria-label="ปิด">
          <X />
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  )
}
export function CopyButton({ value, label = 'คัดลอก' }) {
  const [status, set] = useState('')
  const timer = useRef()
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      className="btn small"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          set('คัดลอกแล้ว')
        } catch {
          set('เลือกข้อความแล้วคัดลอกเอง')
        }
        clearTimeout(timer.current)
        timer.current = setTimeout(() => set(''), 2200)
      }}
    >
      {status === 'คัดลอกแล้ว' ? <Check /> : <Copy />}
      <span aria-live="polite">{status || label}</span>
    </button>
  )
}
export function Heading({ Icon, children, sub, id }) {
  return (
    <div className="heading">
      <div>
        <div className="title">
          <Icon aria-hidden />
          <h2 id={id}>{children}</h2>
        </div>
        <p>{sub}</p>
      </div>
    </div>
  )
}
export function SearchBox({ value, set, placeholder }) {
  return (
    <label className="search">
      <Search />
      <input
        type="search"
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </label>
  )
}
export const statuses = {
  pending: 'รอตรวจสอบ',
  reviewing: 'กำลังตรวจสอบ',
  reviewed: 'ตรวจแล้ว · ผ่าน',
  risk: 'ไม่ผ่าน · พบความเสี่ยง',
}
export const date = (t) =>
  new Date(t).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric' })
export function Status({ status }) {
  return <span className={'status ' + status}>{statuses[status]}</span>
}
