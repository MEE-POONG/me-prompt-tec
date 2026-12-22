import { FileText, LayoutGrid, ReceiptText } from "lucide-react";
import styles from "./connected-story.module.css";

const samples = {
  th: {
    board: "บอร์ดโครงการ",
    columns: [
      ["วางแผน", ["ร่างหน้าแรก", "เตรียมรายการภาพ"]],
      ["กำลังทำ", ["จัดวางเนื้อหา", "ตรวจบนมือถือ"]],
      ["เสร็จแล้ว", ["สรุปขอบเขตงาน"]],
    ],
    document: "คู่มือโครงการ",
    pages: ["ภาพรวม", "เตรียมเนื้อหา", "ตรวจงาน"],
    paragraph: "คู่มือสำหรับจัดเตรียมเนื้อหาและตรวจหน้าเว็บก่อนส่งมอบ",
    receipt: "ออเดอร์ตัวอย่าง",
    products: [["ชาเย็น", 55], ["อเมริกาโน", 65]],
    order: "รายการสั่งซื้อ",
    total: "รวม",
  },
  en: {
    board: "Project board",
    columns: [
      ["Planning", ["Draft the homepage", "Prepare images"]],
      ["In progress", ["Lay out content", "Check mobile"]],
      ["Complete", ["Confirm project scope"]],
    ],
    document: "Project handbook",
    pages: ["Overview", "Prepare content", "Review"],
    paragraph: "A guide to preparing content and reviewing the website before handover.",
    receipt: "Sample order",
    products: [["Thai iced tea", 55], ["Americano", 65]],
    order: "Your order",
    total: "Total",
  },
};

function Board({ sample }) {
  return <div className={styles.board}>
    {sample.columns.map(([label, cards]) => <div className={styles.lane} key={label}>
      <strong><i />{label}</strong>
      {cards.map((card) => <div className={styles.task} key={card}>{card}<span /></div>)}
    </div>)}
  </div>;
}

function Document({ sample }) {
  return <div className={styles.document}>
    <div className={styles.documentIndex}>
      {sample.pages.map((page) => <span key={page}><FileText size={13} />{page}</span>)}
    </div>
    <div className={styles.documentPaper}>
      <strong>{sample.document}</strong>
      <div>{sample.paragraph}</div>
      <ul>{sample.pages.slice(1).map((page) => <li key={page}>{page}</li>)}</ul>
    </div>
  </div>;
}

function Order({ sample }) {
  const total = sample.products.reduce((amount, [, price]) => amount + price, 0);

  return <div className={styles.order}>
    <div className={styles.productList}>
      {sample.products.map(([name, price]) => <div className={styles.product} key={name}>
        <div className={styles.drink} /><strong>{name}</strong><span>฿{price}</span>
      </div>)}
    </div>
    <div className={styles.receipt}>
      <strong>{sample.order}</strong>
      {sample.products.map(([name, price]) => <div key={name}><span>{name}</span><span>฿{price}</span></div>)}
      <div className={styles.orderTotal}><strong>{sample.total}</strong><strong>฿{total}</strong></div>
    </div>
  </div>;
}

const previews = {
  board: { Content: Board, Icon: LayoutGrid },
  document: { Content: Document, Icon: FileText },
  receipt: { Content: Order, Icon: ReceiptText },
};

export function MockScreen({ scene, locale, label }) {
  const sample = samples[locale];
  const { Content, Icon } = previews[scene.mock];

  return <div className={styles.mockWindow} aria-hidden="true">
    <div className={styles.windowBar}>
      <span className={styles.appMark}><Icon size={16} strokeWidth={2} /></span>
      <strong>{scene.name}</strong>
      <span className={styles.mockLabel}>{label}</span>
    </div>
    <div className={styles.mockBody}>
      <h3>{sample[scene.mock]}</h3>
      <Content sample={sample} />
    </div>
  </div>;
}
