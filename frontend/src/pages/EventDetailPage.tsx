import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Calendar, CheckCircle2, MapPin, Tag, Users } from "lucide-react";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useParams } from "react-router-dom";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../features/auth/AuthContext";
import { ApiClientError, apiRequest } from "../lib/api-client";
import { queryClient } from "../lib/query-client";
import { bookTicketsSchema, type BookTicketsFormValues } from "../schemas/forms";
import type { BookingPublic, EventPublic } from "../types/api";

export function EventDetailPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { isAuthenticated } = useAuth();
  const [confirmedBooking, setConfirmedBooking] = useState<BookingPublic | null>(null);
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const {
    data: event,
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["event", eventId],
    queryFn: () => apiRequest<EventPublic>(`/api/events/${eventId}`),
    enabled: Boolean(eventId),
  });

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<BookTicketsFormValues>({
    resolver: zodResolver(bookTicketsSchema),
    defaultValues: { quantity: 1 },
  });

  const quantity = watch("quantity") || 1;

  const bookMutation = useMutation({
    mutationFn: (values: BookTicketsFormValues) =>
      apiRequest<BookingPublic>(`/api/events/${eventId}/book`, {
        method: "POST",
        headers: {
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify({ quantity: values.quantity }),
      }),
    onSuccess: (booking) => {
      setConfirmedBooking(booking);
      idempotencyKeyRef.current = crypto.randomUUID();
      queryClient.invalidateQueries({ queryKey: ["event", eventId] });
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["bookings", "me"] });
    },
    onError: () => {
      // Refresh event availability in case another user booked seats concurrently
      idempotencyKeyRef.current = crypto.randomUUID();
      queryClient.invalidateQueries({ queryKey: ["event", eventId] });
    },
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl animate-pulse rounded-2xl border border-slate-200 bg-white p-8">
        <div className="h-8 w-2/3 rounded bg-slate-200" />
        <div className="mt-4 h-24 rounded bg-slate-100" />
      </div>
    );
  }

  if (isError || !event) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-700">
        <p className="font-semibold">Unable to load event</p>
        <p className="mt-1 text-sm">{(error as Error)?.message ?? "Event not found."}</p>
        <Link to="/" className="mt-4 inline-flex items-center gap-1 text-sm font-medium underline">
          <ArrowLeft className="h-4 w-4" /> Back to events
        </Link>
      </div>
    );
  }

  const isSoldOut = event.available_seats <= 0;
  const isStarted = new Date(event.starts_at).getTime() <= Date.now();
  const isNotPublished = event.status !== "published";
  const bookingDisabled = isSoldOut || isStarted || isNotPublished;
  const estimatedTotal = (Number(event.ticket_price) * Number(quantity || 0)).toFixed(2);

  const apiError =
    bookMutation.error instanceof ApiClientError
      ? bookMutation.error.message
      : bookMutation.error
        ? "Booking failed. Please try again."
        : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to upcoming events
      </Link>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-medium text-slate-700">
            {event.event_code}
          </span>
          <StatusBadge status={isSoldOut ? "sold_out" : event.status} />
        </div>

        <h1 className="mt-4 text-3xl font-bold text-slate-900">{event.name}</h1>
        {event.description && <p className="mt-3 text-slate-600">{event.description}</p>}

        <dl className="mt-6 grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
          <div className="flex items-center gap-2.5 text-slate-700">
            <Calendar className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <div>
              <dt className="text-xs text-slate-500">Date & Time</dt>
              <dd className="font-medium">{new Date(event.starts_at).toLocaleString()}</dd>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-slate-700">
            <MapPin className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <div>
              <dt className="text-xs text-slate-500">Venue</dt>
              <dd className="font-medium">{event.venue}</dd>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-slate-700">
            <Tag className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <div>
              <dt className="text-xs text-slate-500">Category</dt>
              <dd className="font-medium">{event.category}</dd>
            </div>
          </div>
          <div className="flex items-center gap-2.5 text-slate-700">
            <Users className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <div>
              <dt className="text-xs text-slate-500">Availability</dt>
              <dd className="font-medium">
                {event.available_seats} of {event.capacity} seats available
              </dd>
            </div>
          </div>
        </dl>

        {confirmedBooking && (
          <div
            role="status"
            className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900"
          >
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />
              Booking Confirmed!
            </div>
            <p className="mt-1 text-sm">
              Reserved {confirmedBooking.quantity} ticket(s) for ${confirmedBooking.total_price}.
            </p>
            <Link
              to="/bookings"
              className="mt-2 inline-block text-sm font-semibold text-emerald-800 underline"
            >
              View in My Bookings
            </Link>
          </div>
        )}

        <div className="mt-6 border-t border-slate-200 pt-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm text-slate-500">Ticket price</p>
              <p className="text-2xl font-bold text-slate-900">${event.ticket_price}</p>
            </div>

            {!isAuthenticated ? (
              <div className="flex items-center gap-3">
                <p className="text-sm text-slate-600">Sign in to book tickets</p>
                <Link
                  to="/login"
                  className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Log in
                </Link>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit((v) => bookMutation.mutate(v))}
                className="flex flex-wrap items-end gap-3"
              >
                <div>
                  <label htmlFor="book-qty" className="block text-xs font-medium text-slate-600">
                    Quantity
                  </label>
                  <input
                    id="book-qty"
                    type="number"
                    min={1}
                    max={Math.max(1, event.available_seats)}
                    disabled={bookingDisabled || bookMutation.isPending}
                    {...register("quantity")}
                    className="mt-1 w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                  />
                </div>

                <div className="text-right">
                  <p className="text-xs text-slate-500">Total</p>
                  <p className="text-lg font-bold text-slate-900">${estimatedTotal}</p>
                </div>

                <button
                  type="submit"
                  disabled={bookingDisabled || bookMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600"
                >
                  {isSoldOut
                    ? "Sold Out"
                    : isStarted
                      ? "Event Already Started"
                      : isNotPublished
                        ? "Unavailable"
                        : bookMutation.isPending
                          ? "Booking..."
                          : "Confirm Booking"}
                </button>
              </form>
            )}
          </div>

          {errors.quantity && (
            <p className="mt-2 text-xs text-rose-600">{errors.quantity.message}</p>
          )}
          {apiError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
            >
              {apiError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
