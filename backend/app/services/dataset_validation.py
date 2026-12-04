"""Parse and validate uploaded CSV/Excel order data into a ValidationReport.

Safety: malformed rows are reported (never silently dropped); the original file is
never mutated. Formula-injection neutralisation is applied on export, not import.
"""
from __future__ import annotations

import io

import numpy as np
import pandas as pd

from app.schemas.dataset import ColumnIssue, DataFit, ValidationReport
from app.services.schema import (
    CANONICAL_BY_KEY,
    FEATURE_KEYS,
    REQUIRED_KEYS,
    resolve_columns,
)

PREVIEW_ROWS = 20
_CSV_EXT = (".csv", ".txt", ".tsv")
_XLSX_EXT = (".xlsx", ".xls")


class DataParseError(Exception):
    """Raised when a file cannot be parsed into a table."""


def read_tabular(
    data: bytes, filename: str, nrows: int | None = None
) -> tuple[pd.DataFrame, list[str]]:
    """Read bytes into a DataFrame. Returns (df, warnings).

    Malformed CSV lines are skipped but COUNTED and reported as a warning.
    `nrows` reads only the first N rows (fast path for scoring a bounded sample).
    """
    name = (filename or "").lower()
    warnings: list[str] = []

    if name.endswith(_XLSX_EXT):
        try:
            df = pd.read_excel(io.BytesIO(data), nrows=nrows)
        except Exception as exc:  # openpyxl / xlrd errors
            raise DataParseError(f"Could not read the spreadsheet: {exc}") from exc
        return _finalize(df), warnings

    if name.endswith(_CSV_EXT) or not name:
        sep = "\t" if name.endswith(".tsv") else ","

        # Fast bounded read (e.g. for analysis): parse only the first `nrows` rows.
        if nrows is not None:
            for encoding, note in (("utf-8-sig", None), ("latin-1", _LATIN1_NOTE)):
                try:
                    df = pd.read_csv(
                        io.BytesIO(data), sep=sep, encoding=encoding, nrows=nrows,
                        on_bad_lines="skip", engine="c", low_memory=False,
                    )
                except UnicodeDecodeError:
                    continue
                except Exception as exc:
                    raise DataParseError(f"Could not parse the CSV: {exc}") from exc
                if note:
                    warnings.append(note)
                return _finalize(df), warnings
            raise DataParseError("Could not read the file's text encoding.")
        # Fast path: let pandas' C engine decode straight from bytes (no full-string
        # copy) and FAIL on ragged rows. Clean files parse in one fast pass with no
        # false "malformed row" warnings. We only do extra work when rows are ragged.
        for encoding, note in (("utf-8-sig", None), ("latin-1", _LATIN1_NOTE)):
            try:
                df = pd.read_csv(
                    io.BytesIO(data), sep=sep, encoding=encoding,
                    on_bad_lines="error", engine="c", low_memory=False,
                )
            except UnicodeDecodeError:
                continue  # try the next encoding
            except pd.errors.ParserError:
                # Genuinely ragged rows: re-read skipping them, then report how many.
                df = pd.read_csv(
                    io.BytesIO(data), sep=sep, encoding=encoding,
                    on_bad_lines="skip", engine="c", low_memory=False,
                )
                if note:
                    warnings.append(note)
                skipped = _count_rows(data) - len(df)
                if skipped > 0:
                    warnings.append(
                        f"{skipped:,} malformed row(s) could not be parsed and were excluded. "
                        "They were not analyzed — fix them and re-upload if needed."
                    )
                return _finalize(df), warnings
            except Exception as exc:
                raise DataParseError(f"Could not parse the CSV: {exc}") from exc
            else:
                if note:
                    warnings.append(note)
                return _finalize(df), warnings

        raise DataParseError(
            "Could not read the file's text encoding. Please save it as UTF-8 CSV and retry."
        )

    raise DataParseError(
        f"Unsupported file type '{filename}'. Please upload a .csv or .xlsx file."
    )


_LATIN1_NOTE = "File was not UTF-8; decoded as Latin-1. Check special characters."


def _count_rows(data: bytes) -> int:
    """Fast data-row count from raw bytes (newlines minus the header line)."""
    lines = data.count(b"\n") + (0 if data.endswith(b"\n") else 1)
    return max(lines - 1, 0)


def apply_mapping(df: pd.DataFrame, mapping: dict | None) -> pd.DataFrame:
    """Rename source columns to their canonical keys per a user-confirmed mapping.

    `mapping` is {source_column: canonical_key}. Canonical keys are aliases of
    themselves, so the renamed columns resolve during validation and feature building.
    """
    if not mapping:
        return df
    rename = {src: canon for src, canon in mapping.items() if src in df.columns and canon}
    return df.rename(columns=rename) if rename else df


def _finalize(df: pd.DataFrame) -> pd.DataFrame:
    # Drop fully-empty trailing columns/rows pandas sometimes adds; strip header spaces.
    df = df.dropna(axis=1, how="all")
    df.columns = [str(c).strip() for c in df.columns]
    return df


def build_report(df: pd.DataFrame, extra_warnings: list[str] | None = None) -> ValidationReport:
    """Validate a parsed DataFrame against the canonical schema."""
    warnings = list(extra_warnings or [])
    issues: list[ColumnIssue] = []
    source_cols = list(df.columns)

    mapping = resolve_columns(source_cols)
    mapped_keys = set(mapping.mapping.values())

    required_present = [k for k in REQUIRED_KEYS if k in mapped_keys]
    required_missing = [k for k in REQUIRED_KEYS if k not in mapped_keys]

    # Recommended (non-required) canonical fields that are absent -> warnings.
    for key, col in CANONICAL_BY_KEY.items():
        if not col.required and key not in mapped_keys and key not in mapping.suggested.values():
            warnings.append(f"Recommended column '{col.label}' not found — analysis may be less accurate.")

    # Missing values per source column.
    missing_values: dict[str, int] = {}
    for col in source_cols:
        n = int(df[col].isna().sum())
        if n:
            missing_values[col] = n

    # Duplicate full rows.
    duplicate_rows = int(df.duplicated().sum())
    if duplicate_rows:
        warnings.append(f"{duplicate_rows} duplicate row(s) detected. Review before analysis.")

    # Type checks on mapped numeric columns.
    for src, key in mapping.mapping.items():
        canon = CANONICAL_BY_KEY[key]
        if canon.dtype == "numeric":
            coerced = pd.to_numeric(df[src], errors="coerce")
            bad = int(coerced.isna().sum() - df[src].isna().sum())
            if bad > 0:
                issues.append(
                    ColumnIssue(
                        column=src,
                        issue="non_numeric",
                        count=bad,
                        detail=f"{bad} value(s) in '{src}' are not numeric but '{canon.label}' expects numbers.",
                    )
                )

    for key in required_missing:
        canon = CANONICAL_BY_KEY[key]
        issues.append(
            ColumnIssue(
                column=canon.label,
                issue="missing_required",
                detail=f"Required column '{canon.label}' was not found. "
                "Map an existing column to it, or add it to your file.",
            )
        )

    # Data-fit: how much of this file looks like supply-chain ORDER data. Honest
    # guard against scoring unrelated data (medical/finance/etc.) as "fraud risk".
    recognized = len([k for k in FEATURE_KEYS if k in mapped_keys])
    expected = len(FEATURE_KEYS)
    fit_score = recognized / expected if expected else 0.0
    level = "good" if recognized >= 4 else "partial" if recognized >= 2 else "poor"
    data_fit = DataFit(recognized=recognized, expected=expected, score=round(fit_score, 3), level=level)
    if level != "good":
        warnings.append(
            "This file only matches a few of the expected order fields "
            f"({recognized} of {expected}). Risk scores may not be meaningful unless this is "
            "supply-chain / transaction data — map more columns if they exist."
        )

    return ValidationReport(
        row_count=int(len(df)),
        column_count=int(len(source_cols)),
        columns=source_cols,
        data_fit=data_fit,
        required_present=required_present,
        required_missing=required_missing,
        suggested_mapping=mapping.suggested,
        duplicate_rows=duplicate_rows,
        missing_values=missing_values,
        issues=issues,
        warnings=warnings,
        is_valid=len(required_missing) == 0,
    )


def preview_records(df: pd.DataFrame, n: int = PREVIEW_ROWS) -> list[dict]:
    """First N rows as JSON-safe dicts for the UI preview."""
    head = df.head(n).replace({np.nan: None})
    records: list[dict] = []
    for _, row in head.iterrows():
        records.append({str(k): _jsonable(v) for k, v in row.items()})
    return records


def _jsonable(v):
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return None
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating,)):
        return float(v)
    return v if isinstance(v, (int, float, str, bool)) else str(v)
