import { useState } from "react";
import {
  CATEGORIES,
  LANGUAGES,
  REPORT_STATUSES,
  type ReportStatus,
} from "@plainsight/shared";
import { QUEUE_PAGE_SIZE, type QueueFilters } from "./api.js";
import { ExportDialog } from "./components/ExportDialog.js";
import { IntegrityPill } from "./components/IntegrityPill.js";
import { Layout } from "./components/Layout.js";
import { ReportRow } from "./components/ReportRow.js";
import type { NavProps } from "./components/Sidebar.js";
import { messages } from "./messages.js";
import { useSession } from "./session.js";
import { useReports, type Failure } from "./useReports.js";

function failureText(failure: Failure): string {
  if (failure === "rejected") return messages.rejected;
  return messages.connectionLost;
}

const NO_FILTERS: QueueFilters = {
  view: "waiting",
  state: "",
  lga: "",
  category: "",
  status: "",
  language: "",
};

const STATUSES_OF_VIEW: Record<QueueFilters["view"], readonly ReportStatus[]> =
  {
    waiting: ["received", "in_review"],
    manual: [],
    reviewed: REPORT_STATUSES.filter(
      (status) => status !== "received" && status !== "in_review",
    ),
  };

interface SelectProps {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}

function FilterSelect({ id, label, value, options, onChange }: SelectProps) {
  return (
    <div className="filter">
      <label className="filter__label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className="filter__select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{messages.filterAll}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function QueuePage(nav: NavProps) {
  const { expire } = useSession();
  const [filters, setFilters] = useState<QueueFilters>(NO_FILTERS);
  const [exporting, setExporting] = useState(false);
  const { state, retry } = useReports(filters, expire);
  const { reports, total, queue, loaded, failure } = state;
  const fullError = !loaded && failure !== null;
  const loading = !loaded && failure === null;
  const notice = loaded && failure !== null ? failureText(failure) : "";
  const counts = queue?.counts ?? null;
  const filtered =
    filters.state !== "" ||
    filters.lga !== "" ||
    filters.category !== "" ||
    filters.status !== "" ||
    filters.language !== "";

  const set = (patch: Partial<QueueFilters>): void =>
    setFilters((prev) => ({ ...prev, ...patch }));
  const tabs: { view: QueueFilters["view"]; label: string }[] = [
    { view: "waiting", label: messages.tabWaiting(counts?.waiting ?? 0) },
    { view: "manual", label: messages.tabManual(counts?.manual ?? 0) },
    { view: "reviewed", label: messages.tabReviewed(counts?.reviewed ?? 0) },
  ];
  const lgas = (queue?.filters.lgas ?? []).filter(
    (item) => filters.state === "" || item.state === filters.state,
  );
  const emptyText = filtered
    ? messages.emptyFiltered
    : filters.view === "manual"
      ? messages.emptyManual
      : filters.view === "reviewed"
        ? messages.emptyReviewed
        : messages.emptyWaiting;

  return (
    <Layout total={counts?.waiting ?? null} {...nav}>
      <header className="page-bar">
        <div className="page-head">
          <h1 className="page-head__title">{messages.pageTitle}</h1>
          <p className="page-head__sub">
            {counts
              ? messages.queueSubtitle(counts.waiting, counts.reviewed)
              : ""}
          </p>
        </div>
        <div className="page-bar__actions">
          <IntegrityPill onNavigate={nav.onNavigate} />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setExporting(true)}
          >
            {messages.exportButton}
          </button>
        </div>
      </header>

      <div className="toolbar">
        <div className="tabs" role="group" aria-label={messages.viewsLabel}>
          {tabs.map((tab) => (
            <button
              key={tab.view}
              type="button"
              className="tab"
              aria-pressed={filters.view === tab.view}
              // A status belongs to a view: leave it behind on a switch.
              onClick={() => set({ view: tab.view, status: "" })}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div
          className="filters"
          role="group"
          aria-label={messages.filtersLabel}
        >
          <FilterSelect
            id="filter-state"
            label={messages.filterState}
            value={filters.state}
            options={(queue?.filters.states ?? []).map((value) => ({
              value,
              label: value,
            }))}
            onChange={(value) => set({ state: value, lga: "" })}
          />
          <FilterSelect
            id="filter-lga"
            label={messages.filterLga}
            value={filters.lga}
            options={lgas.map((item) => ({
              value: item.lga,
              label: item.lga,
            }))}
            onChange={(value) => set({ lga: value })}
          />
          <FilterSelect
            id="filter-category"
            label={messages.filterCategory}
            value={filters.category}
            options={CATEGORIES.map((category) => ({
              value: category.id,
              label: category.label,
            }))}
            onChange={(value) => set({ category: value })}
          />
          {STATUSES_OF_VIEW[filters.view].length > 0 && (
            <FilterSelect
              id="filter-status"
              label={messages.filterStatus}
              value={filters.status}
              options={STATUSES_OF_VIEW[filters.view].map((status) => ({
                value: status,
                label: messages.statusLabels[status],
              }))}
              onChange={(value) => set({ status: value })}
            />
          )}
          <FilterSelect
            id="filter-language"
            label={messages.filterLanguage}
            value={filters.language}
            options={LANGUAGES.map((language) => ({
              value: language.code,
              label: language.name,
            }))}
            onChange={(value) => set({ language: value })}
          />
          {filtered && (
            <button
              type="button"
              className="btn-secondary btn-secondary--small"
              onClick={() => setFilters({ ...NO_FILTERS, view: filters.view })}
            >
              {messages.clearFilters}
            </button>
          )}
        </div>
      </div>

      <div className="notice-slot" role="status">
        {notice !== "" && <p className="notice">{notice}</p>}
      </div>

      {loading && (
        <p className="panel panel--quiet" role="status">
          {messages.loading}
        </p>
      )}

      {fullError && failure !== null && (
        <div className="panel" role="alert">
          {failure === "transient" ? (
            <>
              <p className="panel__title">{messages.loadErrorTitle}</p>
              <p>{messages.loadErrorBody}</p>
            </>
          ) : (
            <p className="panel__title">{failureText(failure)}</p>
          )}
          <button type="button" className="btn-secondary" onClick={retry}>
            {messages.tryAgain}
          </button>
        </div>
      )}

      {loaded && reports.length === 0 && (
        <p className="panel panel--quiet">{emptyText}</p>
      )}

      {reports.length > 0 && (
        <ul className="rows">
          {reports.map((report) => (
            <ReportRow
              key={report.report_id}
              report={report}
              onOpen={nav.onNavigate}
            />
          ))}
        </ul>
      )}

      {loaded && total > reports.length && (
        <p className="foot-note">
          {messages.shownOf(Math.min(reports.length, QUEUE_PAGE_SIZE), total)}
        </p>
      )}
      {loaded && <p className="foot-note">{messages.queueFooter}</p>}

      {exporting && (
        <ExportDialog
          count={counts?.reviewed ?? 0}
          onClose={() => setExporting(false)}
        />
      )}
    </Layout>
  );
}
