import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { StatusBadge } from "../components/StatusBadge";
import { ApiClientError, apiRequest } from "../lib/api-client";
import { queryClient } from "../lib/query-client";
import { eventFormSchema, type EventFormValues } from "../schemas/forms";
import type { EventPublic, PaginatedResponse } from "../types/api";

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminEventsPage() {
  const [editingEvent, setEditingEvent] = useState<EventPublic | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [seatInputs, setSeatInputs] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["events", "admin"],
    queryFn: () =>
      apiRequest<PaginatedResponse<EventPublic>>(
        "/api/events?include_past=true&include_all_statuses=true&page_size=50",
      ),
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
    },
    onError: (err) => {
      setFeedback(err instanceof ApiClientError ? err.message : "Failed to delete event.");
    },
  });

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Admin Event Management</h1>
          <p className="mt-1 text-sm text-slate-600">
            Create events, update details, add seats, or safely archive events.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Event
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800"
        >
          {feedback}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit((v) => saveMutation.mutate(v))}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-lg font-bold text-slate-900">
            {editingEvent ? `Edit ${editingEvent.event_code}` : "Create New Event"}
          </h2>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ev-code" className="block text-xs font-medium text-slate-600">
                Event Code
              </label>
              <input
                id="ev-code"
                {...register("event_code")}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {errors.event_code && (
                <p className="mt-1 text-xs text-rose-600">{errors.event_code.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="ev-name" className="block text-xs font-medium text-slate-600">
                Event Name
              </label>
              <input
                id="ev-name"
                {...register("name")}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
            </div>

            <div>
              <label htmlFor="ev-venue" className="block text-xs font-medium text-slate-600">
                Venue
              </label>
              <input
                id="ev-venue"
                {...register("venue")}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {errors.venue && (
                <p className="mt-1 text-xs text-rose-600">{errors.venue.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="ev-cat" className="block text-xs font-medium text-slate-600">
                Category
              </label>
              <input
                id="ev-cat"
                {...register("category")}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {errors.category && (
                <p className="mt-1 text-xs text-rose-600">{errors.category.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="ev-starts" className="block text-xs font-medium text-slate-600">
                Start Date & Time
              </label>
              <input
                id="ev-starts"
                type="datetime-local"
                {...register("starts_at")}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {errors.starts_at && (
                <p className="mt-1 text-xs text-rose-600">{errors.starts_at.message}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ev-price" className="block text-xs font-medium text-slate-600">
                  Ticket Price ($)
                </label>
                <input
                  id="ev-price"
                  {...register("ticket_price")}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {errors.ticket_price && (
                  <p className="mt-1 text-xs text-rose-600">{errors.ticket_price.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="ev-cap" className="block text-xs font-medium text-slate-600">
                  Capacity
                </label>
                <input
                  id="ev-cap"
                  type="number"
                  min={1}
                  {...register("capacity")}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {errors.capacity && (
                  <p className="mt-1 text-xs text-rose-600">{errors.capacity.message}</p>
                )}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="ev-desc" className="block text-xs font-medium text-slate-600">
                Description
              </label>
              <textarea
                id="ev-desc"
                rows={2}
                {...register("description")}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="ev-status" className="block text-xs font-medium text-slate-600">
                Status
              </label>
              <select
                id="ev-status"
                {...register("status")}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saveMutation.isPending ? "Saving..." : "Save Event"}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Seats</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Add Seats</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data?.items.map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{ev.name}</p>
                    <p className="font-mono text-xs text-slate-500">
                      {ev.event_code} · {ev.venue}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {new Date(ev.starts_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">${ev.ticket_price}</td>
                  <td className="px-4 py-3 text-slate-700">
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
                        className="w-16 rounded border border-slate-300 px-2 py-1 text-xs"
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
                        className="rounded bg-slate-800 px-2 py-1 text-xs font-medium text-white hover:bg-slate-900 disabled:opacity-40"
                      >
                        Add
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Edit ${ev.name}`}
                        onClick={() => openEdit(ev)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete or archive ${ev.name}`}
                        onClick={() => deleteMutation.mutate(ev.id)}
                        className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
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
      )}
    </div>
  );
}
