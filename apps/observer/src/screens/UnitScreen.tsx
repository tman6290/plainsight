import { useEffect, useState } from "react";
import type { PollingUnit } from "@plainsight/shared";
import { IconBack, IconChevron, IconSearch } from "../components/icons.js";
import { t } from "../i18n/index.js";
import {
  filterUnits,
  lgasOf,
  loadPollingUnits,
  setChosenUnit,
  statesOf,
  wardsOf,
} from "../lib/pollingUnits.js";
import { navigate } from "../router.js";

type Load =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; units: PollingUnit[] };

const RESULT_LIMIT = 50;

export function UnitScreen({ hasChosen }: { hasChosen: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load>({ status: "loading" });

  useEffect(() => {
    let live = true;
    loadPollingUnits().then(
      (units) => {
        if (live) setLoad({ status: "ready", units });
      },
      () => {
        if (live) setLoad({ status: "error" });
      },
    );
    return () => {
      live = false;
    };
  }, [attempt]);

  function retry(): void {
    setLoad({ status: "loading" });
    setAttempt((value) => value + 1);
  }

  return (
    <div className="page page--narrow">
      <header className="page__head page__head--back">
        {hasChosen && (
          <button
            type="button"
            className="iconbtn"
            aria-label={t("unit.back")}
            onClick={() => navigate("/")}
          >
            <IconBack size={24} />
          </button>
        )}
        <h1 className="page__title">{t("unit.title")}</h1>
      </header>
      <div className="page__body">
        {load.status === "loading" && (
          <p role="status" className="notice">
            {t("unit.loading")}
          </p>
        )}
        {load.status === "error" && (
          <div className="panel" role="alert">
            <p className="panel__title">{t("unit.loadFailed")}</p>
            <p className="panel__text">{t("unit.loadFailedHelp")}</p>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={retry}
            >
              {t("unit.tryAgain")}
            </button>
          </div>
        )}
        {load.status === "ready" && <UnitPicker units={load.units} />}
        <p className="fine">{t("unit.note")}</p>
      </div>
    </div>
  );
}

function UnitPicker({ units }: { units: PollingUnit[] }) {
  const [state, setState] = useState<string | null>(null);
  const [lga, setLga] = useState<string | null>(null);
  const [ward, setWard] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<PollingUnit | null>(null);

  const searching = query.trim().length > 0;
  const crumbs = [state, lga, ward].filter(
    (value): value is string => value !== null,
  );

  function stepBackTo(level: 0 | 1 | 2): void {
    if (level <= 0) setState(null);
    if (level <= 1) setLga(null);
    setWard(null);
    setPicked(null);
  }

  function choose(unit: PollingUnit): void {
    setChosenUnit(unit);
    navigate("/");
  }

  let heading: string;
  let body: React.ReactNode;
  if (searching) {
    const found = filterUnits(
      units,
      { state, lga, ward, query },
      RESULT_LIMIT + 1,
    );
    const shown = found.slice(0, RESULT_LIMIT);
    heading =
      shown.length === 1
        ? t("unit.resultsOne")
        : t("unit.results", { count: shown.length });
    body =
      shown.length === 0 ? (
        <p role="status" className="notice">
          {t("unit.noResults")}
        </p>
      ) : (
        <>
          <UnitOptions units={shown} picked={picked} onPick={setPicked} />
          {found.length > RESULT_LIMIT && (
            <p className="fine">
              {t("unit.moreResults", { count: RESULT_LIMIT })}
            </p>
          )}
        </>
      );
  } else if (!state) {
    heading = t("unit.pickState");
    body = <StepList values={statesOf(units)} onPick={setState} />;
  } else if (!lga) {
    heading = t("unit.pickLga");
    body = <StepList values={lgasOf(units, state)} onPick={setLga} />;
  } else if (!ward) {
    heading = t("unit.pickWard");
    body = <StepList values={wardsOf(units, state, lga)} onPick={setWard} />;
  } else {
    const inWard = filterUnits(units, { state, lga, ward }, 500);
    heading = t("unit.inWard", { count: inWard.length });
    body = <UnitOptions units={inWard} picked={picked} onPick={setPicked} />;
  }

  return (
    <>
      <div className="field">
        <label htmlFor="pu-search" className="field__label">
          {t("unit.searchLabel")}
        </label>
        <div className="search">
          <IconSearch size={20} />
          <input
            id="pu-search"
            type="search"
            className="search__input"
            placeholder={t("unit.searchPlaceholder")}
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPicked(null);
            }}
          />
        </div>
      </div>

      {crumbs.length > 0 && (
        <ul className="crumbs" aria-label={t("unit.crumbs")}>
          {crumbs.map((name, index) => (
            <li key={name}>
              <button
                type="button"
                className="crumb"
                aria-label={t("unit.crumbAria", { name })}
                onClick={() => stepBackTo(index as 0 | 1 | 2)}
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      )}

      <section className="choices" aria-label={heading}>
        <h2 className="choices__title">{heading}</h2>
        {body}
      </section>

      <div className="stack-end">
        <button
          type="button"
          className="btn btn--primary"
          disabled={!picked}
          onClick={() => picked && choose(picked)}
        >
          {picked ? t("unit.use", { id: picked.pu_id }) : t("unit.useNone")}
        </button>
      </div>
    </>
  );
}

function StepList({
  values,
  onPick,
}: {
  values: string[];
  onPick: (value: string) => void;
}) {
  return (
    <ul className="steplist">
      {values.map((value) => (
        <li key={value}>
          <button
            type="button"
            className="steprow"
            onClick={() => onPick(value)}
          >
            <span>{value}</span>
            <IconChevron size={20} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function UnitOptions({
  units,
  picked,
  onPick,
}: {
  units: PollingUnit[];
  picked: PollingUnit | null;
  onPick: (unit: PollingUnit) => void;
}) {
  return (
    <fieldset className="unitlist">
      <legend className="sr-only">{t("unit.label")}</legend>
      {units.map((unit) => {
        const selected = picked?.pu_id === unit.pu_id;
        return (
          <label
            key={unit.pu_id}
            className={selected ? "unitopt is-selected" : "unitopt"}
          >
            <input
              type="radio"
              name="pu"
              checked={selected}
              onChange={() => onPick(unit)}
            />
            <span className="unitopt__text">
              <span className="unitopt__id">{unit.pu_id}</span>
              <span className="unitopt__meta">
                {unit.ward} · {unit.settlement} · {unit.network_coverage}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
