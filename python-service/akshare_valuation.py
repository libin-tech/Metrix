#!/usr/bin/env python3
"""提取东方财富个股的日度估值和同日未复权收盘价。"""
import argparse
import contextlib
import json
import math
import re
import sys
from datetime import datetime, timedelta, timezone

HISTORY_LIMIT = 252
MARKET_ZONE = timezone(timedelta(hours=8))
FIELDS = {"close": "当日收盘价", "peTtm": "PE(TTM)", "pb": "市净率", "marketCap": "总市值"}


def finiteNumber(value):
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None


def fetchValuation(symbol):
    if not re.fullmatch(r"[0-9]{6}\.(SH|SZ|BJ)", symbol):
        raise ValueError("请输入完整 A 股代码")

    with contextlib.redirect_stdout(sys.stderr):
        import akshare as ak
        frame = ak.stock_value_em(symbol=symbol.split(".")[0])

    if frame.empty:
        return []

    today = datetime.now(MARKET_ZONE).date()
    rows = (frame[frame["数据日期"] <= today]
            .drop_duplicates("数据日期", keep="last")
            .sort_values("数据日期")
            .tail(HISTORY_LIMIT))
    return [
        {"date": row["数据日期"].isoformat(),
         **{key: finiteNumber(row.get(column)) for key, column in FIELDS.items()}}
        for row in rows.to_dict("records")
    ]


def main():
    parser = argparse.ArgumentParser(description="个股日度估值")
    parser.add_argument("--symbol", required=True)
    args = parser.parse_args()
    try:
        result = {"status": "success", "data": fetchValuation(args.symbol)}
    except Exception as error:
        result = {"status": "error", "message": str(error)}
    print(json.dumps(result, ensure_ascii=False, allow_nan=False), flush=True)


if __name__ == "__main__":
    main()
