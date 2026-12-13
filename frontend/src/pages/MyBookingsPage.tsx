import { useMutation, useQuery } from "@tanstack/react-query";
import { Calendar, MapPin, Receipt, Ticket } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { BookingReceiptModal } from "../components/BookingReceiptModal";
import { StatusBadge } from "../components/StatusBadge";
import { ApiClientError, apiRequest } from "../lib/api-client";
import { queryClient } from "../lib/query-client";
import type { BookingPublic, PaginatedResponse } from "../types/api";

export function MyBookingsPage() {
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<BookingPublic | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["bookings", "me"],
    queryFn: () => apiRequest<PaginatedResponse<BookingPublic>>("/api/bookings/me?page_size=50"),
  });

  const cancelMutation = useMutation({
    mutationFn: (bookingId: string) =>
      apiRequest<BookingPublic>(`/api/bookings/${bookingId}/cancel`, {
        method: "POST",
      }),
    onSuccess: () => {
      setConfirmCancelId(null);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
      queryClient.invalidateQueries({ queryKey: ["events"] });
    },
    onError: (err) => {
      setConfirmCancelId(null);
      setActionError(
        err instanceof ApiClientError ? err.message : "Failed to cancel booking.",
      );
    },
  });

  return (
    <div className="space-y-6">
      <div className="border-b border-zinc-200 pb-5">
        <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
          Ticket Wallet
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-950">My Bookings</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Download printable receipts or cancel eligible upcoming reservations.
        </p>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {actionError}
        </div>
      )}

      {isLoading && (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-xl border border-zinc-200 bg-white"
            />
          ))}
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          Failed to load bookings: {(error as Error).message}
        </div>
      )}

      {data && data.items.length === 0 && (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <Ticket className="mx-auto h-10 w-10 text-zinc-400" aria-hidden="true" />
          <p className="mt-3 text-base font-semibold text-zinc-900">No bookings yet</p>
          <p className="mt-1 text-sm text-zinc-500">
            Browse upcoming events to reserve your first tickets.
          </p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
          >
            Browse Events
          </Link>
        </div>
      )}

      {data && data.items.length > 0 && (
        <div className="space-y-4">
          {data.items.map((booking) => {
            const startsAtMs = booking.event ? new Date(booking.event.starts_at).getTime() : 0;
            const canCancel = booking.status === "confirmed" && startsAtMs > Date.now();

            return (
              <div
                key={booking.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-6 sm:flex-row sm:items-center"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={booking.status} />
                    <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                      {booking.receipt_number}
                    </span>
                    <span className="font-mono text-xs text-zinc-500">
                      {booking.event?.event_code}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-zinc-950">
                    {booking.event?.name ?? "Event"}
                  </h2>
                  <div className="flex flex-wrap gap-4 text-sm text-zinc-600">
                    {booking.event && (
                      <>
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                          {new Date(booking.event.starts_at).toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-4 w-4 text-zinc-400" aria-hidden="true" />
                          {booking.event.venue}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="font-mono text-xs text-zinc-500">
                    Booked {new Date(booking.booked_at).toLocaleString()}
                  </p>
                </div>

                <div className="flex flex-col items-start gap-3 sm:items-end">
                  <div className="sm:text-right">
                    <p className="font-mono text-xs text-zinc-500">
                      {booking.quantity} × ${booking.unit_price}
                    </p>
                    <p className="font-mono text-xl font-bold tabular-nums text-zinc-950">
                      ${booking.total_price}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(booking)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                    >
                      <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                      Receipt
                    </button>

                    {canCancel &&
                      (confirmCancelId === booking.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => cancelMutation.mutate(booking.id)}
                            disabled={cancelMutation.isPending}
                            className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            {cancelMutation.isPending ? "Cancelling..." : "Confirm Cancel"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(null)}
                            className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                          >
                            Keep
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(booking.id)}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          Cancel
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedReceipt && (
        <BookingReceiptModal
          booking={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </div>
  );
}
