"use client";

import { explorerUrl } from "../../../lib/explorer";
import type { SellerRecord, SellerRecordSource } from "../../../lib/api";

const KIND_LABELS: Array<{ kind: keyof Pick<SellerRecord, "paid" | "accepted" | "released" | "refunded" | "reclaimed">; label: string }> = [
  { kind: "paid", label: "Paid" },
  { kind: "accepted", label: "Accepted" },
  { kind: "released", label: "Released" },
  { kind: "refunded", label: "Refunded" },
  { kind: "reclaimed", label: "Reclaimed" },
];

function shortHash(hash: string): string {
  return `${hash.slice(0, 12)}…${hash.slice(-8)}`;
}

function RecordSection({
  kind,
  label,
  count,
  sources,
}: {
  kind: (typeof KIND_LABELS)[number]["kind"];
  label: string;
  count: number;
  sources: SellerRecordSource[];
}) {
  return (
    <section className="record-section" id={kind}>
      <h2>{label} orders ({count})</h2>
      {count === 0 ? (
        <p className="empty">None.</p>
      ) : (
        <ul className="record-list">
          {sources.map((src, i) => (
            <li key={src.orderId ?? i} className="receipt-row">
              <span className="receipt-date">{new Date(src.closedAt * 1000).toLocaleString()}</span>
              <span className="mono">{src.orderId.slice(0, 8)}…</span>
              {src.txHash && (
                <a href={explorerUrl(src.txHash)} target="_blank" rel="noopener noreferrer" className="mono explorer-link">
                  {shortHash(src.txHash)}
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function RecordSections({
  record,
}: {
  record: SellerRecord;
}) {
  return (
    <>
      {KIND_LABELS.map(({ kind, label }) => (
        <RecordSection
          key={kind}
          kind={kind}
          label={label}
          count={record[kind].count}
          sources={record[kind].sources}
        />
      ))}
    </>
  );
}
