import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Receipt, ShieldAlert, Trash2, Users, X } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import { BookingReceiptModal } from "../components/BookingReceiptModal";
import { StatusBadge } from "../components/StatusBadge";
import { useAuth } from "../features/auth/AuthContext";
import { ApiClientError, apiRequest } from "../lib/api-client";
import { queryClient } from "../lib/query-client";
import { eventFormSchema, type EventFormValues } from "../schemas/forms";
import type {
  AdminOverviewResponse,
  BookingPublic,
  EventPublic,
  PaginatedResponse,
} from "../types/api";

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminEventsPage() {
  const { isAuthenticated, isAdmin, isLoading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<"events" | "bookings">("events");
  const [editingEvent, setEditingEvent] = useState<EventPublic | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [seatInputs, setSeatInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [inspectEvent, setInspectEvent] = useState<EventPublic | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<BookingPublic | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => apiRequest<AdminOverviewResponse>("/api/admin/overview"),
    enabled: isAdmin,
  });

  const eventsQuery = useQuery({
    queryKey: ["events", "admin"],
    queryFn: () =>
      apiRequest<PaginatedResponse<EventPublic>>(
        "/api/events?include_past=true&include_all_statuses=true&page_size=50",
      ),
    enabled: isAdmin,
  });

  const eventBookingsQuery = useQuery({
    queryKey: ["admin", "event-bookings", inspectEvent?.id],
    queryFn: () =>
      apiRequest<PaginatedResponse<BookingPublic>>(
        `/api/events/${inspectEvent?.id}/bookings?page_size=50`,
      ),
    enabled: Boolean(isAdmin && inspectEvent?.id),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EventFormValues>({
    resolver: zodResolver(eventFormSchema),
    defaultValues: {
      status: "published",
      capacity: 100,
      ticket_price: "50.00",
    },
  });

  const saveMutation = useMutation({
    mutationFn: (values: EventFormValues) => {
      const payload = {
        ...values,
        starts_at: new Date(values.starts_at).toISOString(),
      };
      if (editingEvent) {
        return apiRequest<EventPublic>(`/api/events/${editingEvent.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      }
      return apiRequest<EventPublic>("/api/events", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      setShowForm(false);
      setEditingEvent(null);
      reset();
      setFeedback("Event saved successfully.");
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiClientError ? err.message : "Failed to save event.");
    },
  });

  const addSeatsMutation = useMutation({
    mutationFn: ({ eventId, seats }: { eventId: string; seats: number }) =>
      apiRequest<EventPublic>(`/api/events/${eventId}/add-seats`, {
        method: "POST",
        body: JSON.stringify({ seats }),
      }),
    onSuccess: (updated) => {
      setSeatInputs((prev) => ({ ...prev, [updated.id]: "" }));
      setFeedback(`Added seats to ${updated.name}. Available: ${updated.available_seats}.`);
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiClientError ? err.message : "Failed to add seats.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (eventId: string) =>
      apiRequest<EventPublic | undefined>(`/api/events/${eventId}`, {
        method: "DELETE",
      }),
    onSuccess: (archived) => {
      setFeedback(
        archived
          ? `Event "${archived.name}" has bookings and was safely archived (cancelled).`
          : "Event deleted.",
      );
      queryClient.invalidateQueries({ queryKey: ["events"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
    },
    onError: (err) => {
      setFeedback(err instanceof ApiClientError ? err.message : "Failed to delete event.");
    },
  });

  if (authLoading) {
    return <div className="py-12 text-center text-sm text-zinc-500">Checking permissions...</div>;
  }

  if (!isAuthenticated || !isAdmin) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-zinc-700" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-bold text-zinc-950">Admin Panel Access Required</h1>
          <p className="mt-2 text-sm text-zinc-600">
            {isAuthenticated
              ? "Your current account has the Customer role. Sign in with an Administrator account to manage events, inventory, and bookings."
              : "Sign in with an Administrator account to access the StagePass Admin Panel."}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/login"
              className="rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
            >
              Sign in as Admin
            </Link>
            <Link
              to="/"
              className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
            >
              Back to Events
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const openCreate = () => {
    setEditingEvent(null);
    reset({
      event_code: "",
      name: "",
      description: "",
      venue: "",
      category: "",
      starts_at: "",
      ticket_price: "50.00",
      capacity: 100,
      status: "published",
    });
    setShowForm(true);
  };

  const openEdit = (ev: EventPublic) => {
    setEditingEvent(ev);
    reset({
      event_code: ev.event_code,
      name: ev.name,
      description: ev.description ?? "",
      venue: ev.venue,
      category: ev.category,
      starts_at: toLocalDateTimeInput(ev.starts_at),
      ticket_price: ev.ticket_price,
      capacity: ev.capacity,
      status: ev.status === "draft" ? "draft" : "published",
    });
    setShowForm(true);
  };

  const ov = overviewQuery.data;
  const utilization =
    ov && ov.total_capacity > 0
      ? Math.round(((ov.total_capacity - ov.total_available_seats) / ov.total_capacity) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
            Operations Console
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-950">Admin Panel</h1>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Event
        </button>
      </div>

      {ov && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <p className="text-xs font-medium text-zinc-500">Confirmed Revenue</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950">
              ${ov.total_revenue}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <p className="text-xs font-medium text-zinc-500">Tickets Sold</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950">
              {ov.total_tickets_sold}
            </p>
            <p className="mt-0.5 text-xs text-zinc-500">
              {ov.total_confirmed_bookings} confirmed orders
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <p className="text-xs font-medium text-zinc-500">Events</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950">
              {ov.published_events} / {ov.total_events}
            </p>
            <p className="mt-0.5 text-xs text-zinc-500">Published / Total</p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-4">
            <p className="text-xs font-medium text-zinc-500">Seat Utilization</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-zinc-950">
              {utilization}%
            </p>
            <p className="mt-0.5 text-xs text-zinc-500">
              {ov.total_available_seats} seats open
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {feedback}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit((v) => saveMutation.mutate(v))}
          className="rounded-xl border border-zinc-200 bg-white p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-zinc-950">
              {editingEvent ? `Edit ${editingEvent.event_code}` : "Create New Event"}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded p-1 text-zinc-400 hover:text-zinc-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-code" className="block text-xs font-medium text-zinc-700">
                Event Code
              </label>
              <input
                id="ev-code"
                {...register("event_code")}
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
              />
              {errors.event_code && (
                <p className="mt-1 text-xs text-rose-600">{errors.event_code.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="ev-name" className="block text-xs font-medium text-zinc-700">
                Event Name
              </label>
              <input
                id="ev-name"
                {...register("name")}
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
              {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
            </div>

            <div>
              <label htmlFor="ev-venue" className="block text-xs font-medium text-zinc-700">
                Venue
              </label>
              <input
                id="ev-venue"
                {...register("venue")}
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
              {errors.venue && (
                <p className="mt-1 text-xs text-rose-600">{errors.venue.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="ev-cat" className="block text-xs font-medium text-zinc-700">
                Category
              </label>
              <input
                id="ev-cat"
                {...register("category")}
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
              {errors.category && (
                <p className="mt-1 text-xs text-rose-600">{errors.category.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="ev-starts" className="block text-xs font-medium text-zinc-700">
                Start Date & Time
              </label>
              <input
                id="ev-starts"
                type="datetime-local"
                {...register("starts_at")}
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
              {errors.starts_at && (
                <p className="mt-1 text-xs text-rose-600">{errors.starts_at.message}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ev-price" className="block text-xs font-medium text-zinc-700">
                  Ticket Price ($)
                </label>
                <input
                  id="ev-price"
                  {...register("ticket_price")}
                  className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
                />
                {errors.ticket_price && (
                  <p className="mt-1 text-xs text-rose-600">{errors.ticket_price.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="ev-cap" className="block text-xs font-medium text-zinc-700">
                  Capacity
                </label>
                <input
                  id="ev-cap"
                  type="number"
                  min={1}
                  {...register("capacity")}
                  className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 font-mono text-sm"
                />
                {errors.capacity && (
                  <p className="mt-1 text-xs text-rose-600">{errors.capacity.message}</p>
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="ev-desc" className="block text-xs font-medium text-zinc-700">
                Description
              </label>
              <textarea
                id="ev-desc"
                rows={2}
                {...register("description")}
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="ev-status" className="block text-xs font-medium text-zinc-700">
                Status
              </label>
              <select
                id="ev-status"
                {...register("status")}
                className="mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
              >
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {saveMutation.isPending ? "Saving..." : "Save Event"}
            </button>
          </div>
        </form>
      )}

      <div className="flex gap-2 border-b border-zinc-200">
        <button
          type="button"
          onClick={() => setActiveTab("events")}
          className={`border-b-2 px-4 py-2 text-sm font-semibold transition ${
            activeTab === "events"
              ? "border-zinc-950 text-zinc-950"
              : "border-transparent text-zinc-500 hover:text-zinc-800"
          }`}
        >
          Manage Events
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("bookings")}
          className={`border-b-2 px-4 py-2 text-sm font-semibold transition ${
            activeTab === "bookings"
              ? "border-zinc-950 text-zinc-950"
              : "border-transparent text-zinc-500 hover:text-zinc-800"
          }`}
        >
          Recent Bookings
        </button>
      </div>

      {activeTab === "events" &&
        (eventsQuery.isLoading ? (
          <div className="h-48 animate-pulse rounded-xl border border-zinc-200 bg-white" />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
            <table className="min-w-full divide-y divide-zinc-200 text-left text-sm">
              <thead className="bg-zinc-50 font-mono text-[11px] uppercase tracking-wider text-zinc-600">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Inventory</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Add Seats</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {eventsQuery.data?.items.map((ev) => (
                  <tr key={ev.id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-zinc-950">{ev.name}</p>
                      <p className="font-mono text-xs text-zinc-500">
                        {ev.event_code} · {ev.venue}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">
                      {new Date(ev.starts_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium tabular-nums text-zinc-950">
                      ${ev.ticket_price}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-zinc-700">
                      {ev.available_seats} / {ev.capacity}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          aria-label={`Add seats for ${ev.name}`}
                          placeholder="+10"
                          value={seatInputs[ev.id] ?? ""}
                          onChange={(e) =>
                            setSeatInputs((prev) => ({ ...prev, [ev.id]: e.target.value }))
                          }
                          className="w-16 rounded border border-zinc-300 px-2 py-1 font-mono text-xs"
                        />
                        <button
                          type="button"
                          disabled={!seatInputs[ev.id] || Number(seatInputs[ev.id]) < 1}
                          onClick={() =>
                            addSeatsMutation.mutate({
                              eventId: ev.id,
                              seats: Number(seatInputs[ev.id]),
                            })
                          }
                          className="rounded bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40"
                        >
                          Add
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`View bookings for ${ev.name}`}
                          onClick={() => setInspectEvent(ev)}
                          className="rounded border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-100"
                        >
                          <Users className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${ev.name}`}
                          onClick={() => openEdit(ev)}
                          className="rounded border border-zinc-200 p-1.5 text-zinc-600 hover:bg-zinc-100"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete or archive ${ev.name}`}
                          onClick={() => deleteMutation.mutate(ev.id)}
                          className="rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {activeTab === "bookings" && (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-sm">
            <thead className="bg-zinc-50 font-mono text-[11px] uppercase tracking-wider text-zinc-600">
              <tr>
                <th className="px-4 py-3">Receipt</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Qty</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {ov?.recent_bookings.map((b) => (
                <tr key={b.id} className="hover:bg-zinc-50/70">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-zinc-900">
                    {b.receipt_number}
                  </td>
                  <td className="px-4 py-3 text-zinc-700">
                    {b.customer_email ?? "Customer"}
                  </td>
                  <td className="px-4 py-3 text-zinc-900">{b.event?.name ?? "—"}</td>
                  <td className="px-4 py-3 font-mono">{b.quantity}</td>
                  <td className="px-4 py-3 font-mono font-semibold tabular-nums">
                    ${b.total_price}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={b.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(b)}
                      className="inline-flex items-center gap-1 rounded border border-zinc-300 px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-100"
                    >
                      <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                      View
                    </button>
                  </td>
                </tr>
              ))}
              {(!ov || ov.recent_bookings.length === 0) && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-zinc-500">
                    No bookings recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {inspectEvent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-40 flex items-center justify-center bg-zinc-950/60 p-4"
        >
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-zinc-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3">
              <div>
                <p className="font-mono text-xs text-zinc-500">{inspectEvent.event_code}</p>
                <h2 className="text-lg font-bold text-zinc-950">
                  Bookings for {inspectEvent.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectEvent(null)}
                className="rounded p-1 text-zinc-400 hover:text-zinc-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {eventBookingsQuery.isLoading && (
                <p className="text-sm text-zinc-500">Loading bookings...</p>
              )}
              {eventBookingsQuery.data?.items.length === 0 && (
                <p className="py-6 text-center text-sm text-zinc-500">
                  No bookings for this event yet.
                </p>
              )}
              {eventBookingsQuery.data?.items.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-lg border border-zinc-200 px-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-zinc-950">
                      {b.customer_name ?? b.customer_email ?? "Customer"}
                    </p>
                    <p className="font-mono text-xs text-zinc-500">
                      {b.receipt_number} · {b.customer_email}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs">
                      {b.quantity} × ${b.unit_price} = <strong>${b.total_price}</strong>
                    </span>
                    <StatusBadge status={b.status} />
                    <button
                      type="button"
                      onClick={() => setSelectedReceipt(b)}
                      className="rounded border border-zinc-300 px-2 py-1 text-xs font-semibold hover:bg-zinc-50"
                    >
                      Receipt
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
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
