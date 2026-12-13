import { Download, Printer, X } from "lucide-react";
import type { BookingPublic } from "../types/api";
import { StatusBadge } from "./StatusBadge";

interface BookingReceiptModalProps {
  booking: BookingPublic;
  onClose: () => void;
}

export function BookingReceiptModal({ booking, onClose }: BookingReceiptModalProps) {
  const handleDownloadText = () => {
    const lines = [
      "========================================",
      "          STAGEPASS TICKET RECEIPT      ",
      "========================================",
      `Receipt No : ${booking.receipt_number}`,
      `Booking ID : ${booking.id}`,
      `Status     : ${booking.status.toUpperCase()}`,
      `Issued At  : ${new Date(booking.booked_at).toLocaleString()}`,
      booking.cancelled_at
        ? `Cancelled  : ${new Date(booking.cancelled_at).toLocaleString()}`
        : null,
      "----------------------------------------",
      `Event      : ${booking.event?.name ?? "N/A"}`,
      `Code       : ${booking.event?.event_code ?? "N/A"}`,
      `Venue      : ${booking.event?.venue ?? "N/A"}`,
      `Event Date : ${booking.event ? new Date(booking.event.starts_at).toLocaleString() : "N/A"}`,
      "----------------------------------------",
      booking.customer_name ? `Attendee   : ${booking.customer_name}` : null,
      booking.customer_email ? `Email      : ${booking.customer_email}` : null,
      `Quantity   : ${booking.quantity} ticket(s)`,
      `Unit Price : $${booking.unit_price}`,
      `TOTAL PAID : $${booking.total_price}`,
      "========================================",
    ]
      .filter(Boolean)
      .join("\n");

    const blob = new Blob([lines], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${booking.receipt_number}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
    >
      <div
        id="printable-receipt"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-950 px-6 py-4 text-white">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-zinc-400">
              Official Ticket Receipt
            </p>
            <h2 id="receipt-title" className="mt-0.5 font-mono text-lg font-bold">
              {booking.receipt_number}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge status={booking.status} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="no-print rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="space-y-5 p-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">Event</p>
            <p className="mt-1 text-xl font-bold text-zinc-950">
              {booking.event?.name ?? "Event"}
            </p>
            <p className="mt-0.5 font-mono text-xs text-zinc-600">
              {booking.event?.event_code} · {booking.event?.category}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 border-y border-dashed border-zinc-300 py-4 text-sm">
            <div>
              <p className="text-xs text-zinc-500">Venue</p>
              <p className="font-medium text-zinc-900">{booking.event?.venue ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Event Date & Time</p>
              <p className="font-medium text-zinc-900">
                {booking.event ? new Date(booking.event.starts_at).toLocaleString() : "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Booked On</p>
              <p className="font-medium text-zinc-900">
                {new Date(booking.booked_at).toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-zinc-500">Attendee</p>
              <p className="truncate font-medium text-zinc-900">
                {booking.customer_name || booking.customer_email || "Ticket Holder"}
              </p>
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex justify-between text-zinc-600">
              <span>Tickets ({booking.quantity} × ${booking.unit_price})</span>
              <span className="font-mono tabular-nums text-zinc-900">${booking.total_price}</span>
            </div>
            <div className="flex justify-between border-t border-zinc-200 pt-2 text-base font-bold text-zinc-950">
              <span>Total {booking.status === "cancelled" ? "(Cancelled)" : "Paid"}</span>
              <span className="font-mono tabular-nums">${booking.total_price}</span>
            </div>
          </div>

          <div className="rounded-lg bg-zinc-50 px-3 py-2 font-mono text-[11px] text-zinc-500">
            REF: {booking.id}
          </div>
        </div>

        <div className="no-print flex items-center justify-end gap-2 border-t border-zinc-200 bg-zinc-50 px-6 py-3.5">
          <button
            type="button"
            onClick={handleDownloadText}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download .txt
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print / Save PDF
          </button>
        </div>
      </div>
    </div>
  );
}
