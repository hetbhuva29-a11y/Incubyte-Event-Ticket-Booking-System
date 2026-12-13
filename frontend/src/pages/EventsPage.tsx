import { useQuery } from "@tanstack/react-query";
import { MapPin, Search, SlidersHorizontal } from "lucide-react";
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
  const [showAdvanced, setShowAdvanced] = useState(false);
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
      <section className="flex flex-col justify-between gap-4 border-b border-zinc-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
            Live Box Office
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-zinc-950">
            Upcoming Events
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Verified seat inventory with instant ticket receipts.
          </p>
        </div>
        {data && (
          <p className="font-mono text-xs text-zinc-500">
            {data.total} {data.total === 1 ? "event" : "events"} listed
          </p>
        )}
      </section>

      <form
        onSubmit={handleApply}
        aria-label="Search and filter events"
        className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              id="filter-name"
              type="text"
              aria-label="Search by event name"
              placeholder="Search events by name..."
              value={filters.name}
              onChange={(e) => setFilters((f) => ({ ...f, name: e.target.value }))}
              className="w-full rounded-lg border border-zinc-300 py-2 pr-3 pl-9 text-sm focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
            />
          </div>

          <input
            id="filter-category"
            type="text"
            aria-label="Filter by category"
            placeholder="Category"
            value={filters.category}
            onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm sm:w-40 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
          />

          <select
            id="filter-sort"
            aria-label="Sort events"
            value={`${filters.sortBy}:${filters.sortOrder}`}
            onChange={(e) => {
              const [sortBy, sortOrder] = e.target.value.split(":") as [
                FilterState["sortBy"],
                FilterState["sortOrder"],
              ];
              setFilters((f) => ({ ...f, sortBy, sortOrder }));
            }}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
          >
            <option value="starts_at:asc">Soonest first</option>
            <option value="starts_at:desc">Latest first</option>
            <option value="ticket_price:asc">Price: Low to high</option>
            <option value="ticket_price:desc">Price: High to low</option>
            <option value="name:asc">Name: A–Z</option>
          </select>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              Filters
            </button>
            <button
              type="submit"
              className="rounded-lg bg-zinc-950 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
            >
              Search
            </button>
          </div>
        </div>

        {showAdvanced && (
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-zinc-100 pt-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label htmlFor="filter-venue" className="block text-xs font-medium text-zinc-600">
                Venue
              </label>
              <input
                id="filter-venue"
                type="text"
                placeholder="e.g. Grand Hall"
                value={filters.venue}
                onChange={(e) => setFilters((f) => ({ ...f, venue: e.target.value }))}
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="filter-min-price" className="block text-xs font-medium text-zinc-600">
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
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="filter-max-price" className="block text-xs font-medium text-zinc-600">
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
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="filter-date-from" className="block text-xs font-medium text-zinc-600">
                From date
              </label>
              <input
                id="filter-date-from"
                type="date"
                value={filters.dateFrom}
                onChange={(e) => setFilters((f) => ({ ...f, dateFrom: e.target.value }))}
                className="mt-1 block w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div className="flex items-end justify-between gap-2">
              <label className="inline-flex items-center gap-2 pb-1.5 text-sm text-zinc-700">
                <input
                  type="checkbox"
                  checked={filters.onlyAvailable}
                  onChange={(e) => setFilters((f) => ({ ...f, onlyAvailable: e.target.checked }))}
                  className="h-4 w-4 rounded border-zinc-300 text-zinc-900"
                />
                In stock
              </label>
              <button
                type="button"
                onClick={handleReset}
                className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Reset
              </button>
            </div>
          </div>
        )}
      </form>

      {isLoading && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-xl border border-zinc-200 bg-white p-6"
            />
          ))}
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          Failed to load events: {(error as Error).message}
        </div>
      )}

      {data && data.items.length === 0 && (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-12 text-center">
          <p className="text-base font-semibold text-zinc-900">No upcoming events match your search</p>
          <p className="mt-1 text-sm text-zinc-500">
            Clear your filters or check back as new events are published.
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.items.map((ev) => {
              const isSoldOut = ev.available_seats <= 0;
              const isPast = new Date(ev.starts_at).getTime() <= Date.now();
              const dateObj = new Date(ev.starts_at);
              const month = dateObj.toLocaleString("en-US", { month: "short" }).toUpperCase();
              const day = dateObj.getDate();
              const pctRemaining =
                ev.capacity > 0 ? Math.round((ev.available_seats / ev.capacity) * 100) : 0;

              return (
                <article
                  key={ev.id}
                  className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-zinc-400"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50">
                          <span className="font-mono text-[10px] font-bold tracking-wider text-zinc-500">
                            {month}
                          </span>
                          <span className="text-base font-bold leading-none text-zinc-950">
                            {day}
                          </span>
                        </div>
                        <div>
                          <span className="font-mono text-[11px] text-zinc-500">
                            {ev.category} · {ev.event_code}
                          </span>
                          <h2 className="line-clamp-1 text-base font-bold text-zinc-950">
                            {ev.name}
                          </h2>
                        </div>
                      </div>
                      {isSoldOut ? <StatusBadge status="sold_out" /> : null}
                    </div>

                    <div className="mt-4 space-y-2 text-sm text-zinc-600">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                        <span className="truncate">{ev.venue}</span>
                      </p>
                      <p className="font-mono text-xs text-zinc-500">
                        {dateObj.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ·{" "}
                        {dateObj.toLocaleDateString()}
                      </p>
                    </div>

                    <div className="mt-4">
                      <div className="flex justify-between text-xs text-zinc-500">
                        <span>{ev.available_seats} / {ev.capacity} seats left</span>
                        <span className="font-mono">{pctRemaining}%</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                        <div
                          className={`h-full rounded-full ${
                            isSoldOut ? "bg-rose-500" : "bg-emerald-600"
                          }`}
                          style={{ width: `${pctRemaining}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-4">
                    <span className="font-mono text-lg font-bold tabular-nums text-zinc-950">
                      ${ev.ticket_price}
                    </span>
                    <Link
                      to={`/events/${ev.id}`}
                      className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                        isSoldOut || isPast
                          ? "border border-zinc-300 bg-zinc-100 text-zinc-600"
                          : "bg-zinc-950 text-white hover:bg-zinc-800"
                      }`}
                    >
                      {isSoldOut ? "Sold Out" : isPast ? "Started" : "Select Tickets"}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {data.total_pages > 1 && (
            <div className="flex items-center justify-between border-t border-zinc-200 pt-4">
              <p className="font-mono text-xs text-zinc-600">
                Page {data.page} of {data.total_pages}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= data.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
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
