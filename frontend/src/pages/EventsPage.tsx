import { useQuery } from "@tanstack/react-query";
import { Calendar, MapPin, Search, Tag, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../components/StatusBadge";
import { apiRequest } from "../lib/api-client";
import type { EventPublic, PaginatedResponse } from "../types/api";

interface FilterState {
  name: string;
  venue: string;
  category: string;
  minPrice: string;
  maxPrice: string;
  dateFrom: string;
  dateTo: string;
  onlyAvailable: boolean;
  sortBy: "starts_at" | "ticket_price" | "name";
  sortOrder: "asc" | "desc";
}

const INITIAL_FILTERS: FilterState = {
  name: "",
  venue: "",
  category: "",
  minPrice: "",
  maxPrice: "",
  dateFrom: "",
  dateTo: "",
  onlyAvailable: false,
  sortBy: "starts_at",
  sortOrder: "asc",
};

export function EventsPage() {
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [applied, setApplied] = useState<FilterState>(INITIAL_FILTERS);
  const [page, setPage] = useState(1);

  const queryParams = new URLSearchParams();
  if (applied.name.trim()) queryParams.set("name", applied.name.trim());
  if (applied.venue.trim()) queryParams.set("venue", applied.venue.trim());
  if (applied.category.trim()) queryParams.set("category", applied.category.trim());
  if (applied.minPrice.trim()) queryParams.set("min_price", applied.minPrice.trim());
  if (applied.maxPrice.trim()) queryParams.set("max_price", applied.maxPrice.trim());
  if (applied.dateFrom) queryParams.set("date_from", new Date(applied.dateFrom).toISOString());
  if (applied.dateTo) queryParams.set("date_to", new Date(applied.dateTo).toISOString());
  if (applied.onlyAvailable) queryParams.set("only_available", "true");
  queryParams.set("sort_by", applied.sortBy);
  queryParams.set("sort_order", applied.sortOrder);
  queryParams.set("page", String(page));
  queryParams.set("page_size", "9");

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["events", "search", applied, page],
    queryFn: () =>
      apiRequest<PaginatedResponse<EventPublic>>(`/api/events/search?${queryParams.toString()}`),
  });

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied(filters);
  };

  const handleReset = () => {
    setFilters(INITIAL_FILTERS);
    setApplied(INITIAL_FILTERS);
    setPage(1);
  };

  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-8 text-white shadow-sm sm:px-8">
        <h1 className="text-3xl font-bold tracking-tight">Upcoming Events</h1>
        <p className="mt-2 max-w-2xl text-sm text-indigo-100 sm:text-base">
          Discover concerts, conferences, and live experiences. Real-time seat availability with
          atomic reservations.
        </p>
      </section>

      <form
        onSubmit={handleApply}
        aria-label="Search and filter events"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="filter-name" className="block text-xs font-medium text-slate-600">
              Event name
            </label>
            <input
              id="filter-name"
              type="text"
              placeholder="e.g. Symphony, Summit..."
              value={filters.name}
              onChange={(e) => setFilters((f) => ({ ...f, name: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="filter-venue" className="block text-xs font-medium text-slate-600">
              Venue
            </label>
            <input
              id="filter-venue"
              type="text"
              placeholder="e.g. Grand Hall"
              value={filters.venue}
              onChange={(e) => setFilters((f) => ({ ...f, venue: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="filter-category" className="block text-xs font-medium text-slate-600">
              Category
            </label>
            <input
              id="filter-category"
              type="text"
              placeholder="e.g. Music, Conference"
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="filter-min-price" className="block text-xs font-medium text-slate-600">
                Min price ($)
              </label>
              <input
                id="filter-min-price"
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                value={filters.minPrice}
                onChange={(e) => setFilters((f) => ({ ...f, minPrice: e.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="filter-max-price" className="block text-xs font-medium text-slate-600">
                Max price ($)
              </label>
              <input
                id="filter-max-price"
                type="number"
                min="0"
                step="0.01"
                placeholder="500"
                value={filters.maxPrice}
                onChange={(e) => setFilters((f) => ({ ...f, maxPrice: e.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-date-from" className="block text-xs font-medium text-slate-600">
              From date
            </label>
            <input
              id="filter-date-from"
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="filter-date-to" className="block text-xs font-medium text-slate-600">
              To date
            </label>
            <input
              id="filter-date-to"
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters((f) => ({ ...f, dateTo: e.target.value }))}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="filter-sort" className="block text-xs font-medium text-slate-600">
              Sort by
            </label>
            <select
              id="filter-sort"
              value={`${filters.sortBy}:${filters.sortOrder}`}
              onChange={(e) => {
                const [sortBy, sortOrder] = e.target.value.split(":") as [
                  FilterState["sortBy"],
                  FilterState["sortOrder"],
                ];
                setFilters((f) => ({ ...f, sortBy, sortOrder }));
              }}
              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="starts_at:asc">Date (Soonest first)</option>
              <option value="starts_at:desc">Date (Latest first)</option>
              <option value="ticket_price:asc">Price (Low to high)</option>
              <option value="ticket_price:desc">Price (High to low)</option>
              <option value="name:asc">Name (A–Z)</option>
            </select>
          </div>

          <div className="flex items-end justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={filters.onlyAvailable}
                onChange={(e) => setFilters((f) => ({ ...f, onlyAvailable: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              In stock only
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                Search
              </button>
            </div>
          </div>
        </div>
      </form>

      {isLoading && (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
            />
          ))}
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"
        >
          Failed to load events: {(error as Error).message}
        </div>
      )}

      {data && data.items.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-base font-semibold text-slate-900">No upcoming events found</p>
          <p className="mt-1 text-sm text-slate-500">
            Try clearing your search filters or check back later.
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((ev) => {
              const isSoldOut = ev.available_seats <= 0;
              const isPast = new Date(ev.starts_at).getTime() <= Date.now();
              return (
                <article
                  key={ev.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-indigo-200 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600">
                        {ev.event_code}
                      </span>
                      {isSoldOut ? (
                        <StatusBadge status="sold_out" />
                      ) : (
                        <StatusBadge status={ev.status} />
                      )}
                    </div>

                    <h2 className="mt-3 text-lg font-bold text-slate-900">{ev.name}</h2>

                    <dl className="mt-3 space-y-1.5 text-sm text-slate-600">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        <dd>{new Date(ev.starts_at).toLocaleString()}</dd>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        <dd>{ev.venue}</dd>
                      </div>
                      <div className="flex items-center gap-2">
                        <Tag className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        <dd>{ev.category}</dd>
                      </div>
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        <dd>
                          {ev.available_seats} / {ev.capacity} seats left
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="text-xl font-bold text-slate-900">${ev.ticket_price}</span>
                    <Link
                      to={`/events/${ev.id}`}
                      className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                        isSoldOut || isPast
                          ? "border border-slate-300 bg-slate-100 text-slate-600"
                          : "bg-indigo-600 text-white hover:bg-indigo-700"
                      }`}
                    >
                      {isSoldOut ? "Sold Out" : isPast ? "Event Started" : "Book Tickets"}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {data.total_pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 pt-4">
              <p className="text-sm text-slate-600">
                Page {data.page} of {data.total_pages} ({data.total} events)
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= data.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
