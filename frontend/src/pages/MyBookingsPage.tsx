import { useMutation, useQuery } from "@tanstack/react-query";
import { Calendar, MapPin, Ticket } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../components/StatusBadge";
import { ApiClientError, apiRequest } from "../lib/api-client";
import { queryClient } from "../lib/query-client";
import type { BookingPublic, PaginatedResponse } from "../types/api";

export function MyBookingsPage() {
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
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
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>
        <p className="mt-1 text-sm text-slate-600">
          View your ticket reservations and manage eligible cancellations.
        </p>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {actionError}
        </div>
      )}

      {isLoading && (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          Failed to load bookings: {(error as Error).message}
        </div>
      )}

      {data && data.items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Ticket className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <p className="mt-3 text-base font-semibold text-slate-900">No bookings yet</p>
          <p className="mt-1 text-sm text-slate-500">
            Browse upcoming events to reserve your first tickets.
          </p>
          <Link
            to="/"
            className="mt-4 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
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
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={booking.status} />
                    <span className="font-mono text-xs text-slate-500">
                      {booking.event?.event_code}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {booking.event?.name ?? "Event"}
                  </h2>
                  <div className="flex flex-wrap gap-4 text-sm text-slate-600">
                    {booking.event && (
                      <>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          {new Date(booking.event.starts_at).toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          {booking.event.venue}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Booked on {new Date(booking.booked_at).toLocaleString()}
                  </p>
                </div>

                <div className="flex flex-col items-start gap-3 sm:items-end">
                  <div className="sm:text-right">
                    <p className="text-sm text-slate-600">
                      {booking.quantity} × ${booking.unit_price}
                    </p>
                    <p className="text-xl font-bold text-slate-900">${booking.total_price}</p>
                  </div>

                  {canCancel && (
                    confirmCancelId === booking.id ? (
                      <div className="flex items-center gap-2">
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
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Keep
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(booking.id)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-100"
                      >
                        Cancel Booking
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
