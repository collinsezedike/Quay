import { notFound } from "next/navigation";
import { api, type SellerRecord, CheckoutError } from "../../../lib/api";
import { addressUrl, networkLabel } from "../../../lib/explorer";
import Logo from "../../../components/Logo";
import NetworkChip from "../../../components/NetworkChip";
import ThemeToggle from "../../../components/ThemeToggle";
import { PublicErrorPanel } from "../../../components/PublicErrorPanel";
import RecordSections from "./RecordSections";

export default async function SellerRecordPage({
  params,
  searchParams,
}: {
  params: Promise<{ address: string }>;
  searchParams: Promise<{ show?: string }>;
}) {
  const { address } = await params;
  const { show } = await searchParams;

  const isEnabled = process.env.NEXT_PUBLIC_PROTECTED_PAYMENTS_ENABLED === "true";
  if (!isEnabled) notFound();

  // @ts-ignore — StrKey imported at runtime when available
  const StrKey = (await import("@stellar/stellar-sdk")).StrKey;
  if (!StrKey.isValidEd25519PublicKey(address)) notFound();

  let response: { seller: SellerRecord; contractIds: string[] };
  try {
    response = await api.getSellerRecord(address);
  } catch (err) {
    const isNotFound = err instanceof CheckoutError && (err.code === "not_found" || err.status === 404);
    const isUnreachable = !isNotFound;

    if (isNotFound) {
      return (
        <main className="shell shell--narrow">
          <header className="masthead">
            <Logo />
            <span className="masthead__right">
              <NetworkChip />
              <span className="net mono">{address.slice(0, 8)}…{address.slice(-6)}</span>
              <ThemeToggle />
            </span>
          </header>
          <div className="panel">
            <h2>No protected payments for this address yet.</h2>
          </div>
        </main>
      );
    }

    return (
      <main className="shell shell--narrow">
        <PublicErrorPanel isUnreachable={isUnreachable} refreshHref={`/s/${address}`} />
      </main>
    );
  }

  const { seller: record, contractIds } = response;

  return (
    <main className="shell shell--narrow">
      <header className="masthead">
        <Logo />
        <span className="masthead__right">
          <NetworkChip />
          <span className="net mono">{address.slice(0, 8)}…{address.slice(-6)}</span>
          <ThemeToggle />
        </span>
      </header>
      <div className="panel">
        <h1>Seller record</h1>
        <div className="address-row">
          <span className="mono">{address}</span>
          <a href={addressUrl(address)} target="_blank" rel="noopener noreferrer" className="explorer-link">
            view on explorer
          </a>
        </div>

        <section className="record-card">
          <div className="record-counts">
            <div className="count"><span className="count__num">{record.paid.count}</span><span className="count__label">paid</span></div>
            <div className="count"><span className="count__num">{record.accepted.count}</span><span className="count__label">accepted</span></div>
            <div className="count"><span className="count__num">{record.released.count}</span><span className="count__label">released</span></div>
            <div className="count"><span className="count__num">{record.refunded.count}</span><span className="count__label">refunded</span></div>
            <div className="count"><span className="count__num">{record.reclaimed.count}</span><span className="count__label">reclaimed</span></div>
          </div>
        </section>

        <RecordSections record={record} />

        <footer className="record-footer">
          <p className="muted">
            Counted from contract {contractIds[0]?.slice(0, 12)}…{contractIds[0]?.slice(-8)} on Stellar {networkLabel()}.
          </p>
          <p className="muted">
            These are counts of on-chain facts, not a rating. They include only payments made through this seller's Quay links,
            and a seller who pays their own links can still raise them.
          </p>
          <p className="muted"><a href="/docs/seller-record-methodology">How this is counted</a></p>
        </footer>
      </div>
    </main>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  return {
    title: `Seller record for ${address.slice(0, 8)}…${address.slice(-6)}`,
    description: `Public seller record showing protected payment counts for ${address}.`,
  };
}
