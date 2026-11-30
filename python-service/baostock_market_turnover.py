#!/usr/bin/env python3
"""汇总 Baostock 上证综指与深证成指日线成交量、成交额，输出市场量能历史。"""
import argparse
import json
import math
import sys
from contextlib import redirect_stdout
from datetime import date, datetime, timedelta, timezone
from io import StringIO

import baostock as bs


MARKET_TIME_ZONE = timezone(timedelta(hours=8))
SHANGHAI_SYMBOL = "sh.000001"
SHENZHEN_SYMBOL = "sz.399001"
KLINE_FIELDS = "date,volume,amount"
KLINE_FREQUENCY = "d"
NO_ADJUST_FLAG = "3"
MIN_CALENDAR_DAYS = 160
CALENDAR_DAYS_PER_TRADE_DAY = 3


def get_trade_date_range(count, end_date):
    """根据目标交易日数量计算足够覆盖节假日的自然日查询范围。"""
    calendar_days = max(MIN_CALENDAR_DAYS, count * CALENDAR_DAYS_PER_TRADE_DAY)
    start_date = end_date - timedelta(days=calendar_days)
    return start_date.isoformat(), end_date.isoformat()


def parse_turnover_value(value, field_name, symbol, trade_date):
    """校验并转换 Baostock 返回的成交量或成交额。"""
    try:
        turnover_value = float(value)
    except (TypeError, ValueError) as error:
        raise RuntimeError(f"{symbol} 在 {trade_date} 的{field_name}无效") from error
    if not math.isfinite(turnover_value) or turnover_value < 0:
        raise RuntimeError(f"{symbol} 在 {trade_date} 的{field_name}无效")
    return turnover_value


def query_daily_turnovers(symbol, start_date, end_date):
    """读取单个指数每日成交量、成交额，并以交易日作为键返回。"""
    result = bs.query_history_k_data_plus(
        symbol,
        KLINE_FIELDS,
        start_date=start_date,
        end_date=end_date,
        frequency=KLINE_FREQUENCY,
        adjustflag=NO_ADJUST_FLAG,
    )
    if result.error_code != "0":
        raise RuntimeError(f"Baostock 查询 {symbol} 失败: {result.error_msg}")

    daily_turnovers = {}
    while result.next():
        trade_date, volume, amount = result.get_row_data()
        daily_turnovers[trade_date] = {
            "volume": parse_turnover_value(volume, "成交量", symbol, trade_date),
            "amount": parse_turnover_value(amount, "成交额", symbol, trade_date),
        }
    if not daily_turnovers:
        raise RuntimeError(f"Baostock 未返回 {symbol} 的日线成交量和成交额")
    return daily_turnovers


def queryTradingCalendar(startDate, endDate):
    """获取自然日对应的开市状态，并检查交易日历的覆盖范围。"""
    result = bs.query_trade_dates(start_date=startDate, end_date=endDate)
    if result.error_code != "0":
        raise RuntimeError(f"Baostock 查询交易日历失败: {result.error_msg}")

    calendar = {}
    while result.next():
        day, isTradingDay = result.get_row_data()
        if startDate <= day <= endDate and isTradingDay in ("0", "1"):
            calendar[day] = isTradingDay == "1"
    expectedDays = (date.fromisoformat(endDate) - date.fromisoformat(startDate)).days + 1
    if len(calendar) != expectedDays:
        raise RuntimeError(f"Baostock 交易日历未完整覆盖 {startDate} 至 {endDate}")
    return calendar


def build_market_turnover(count, end_date, completedOnly=False):
    """按交易日历合并两市指数成交数据，校验最近指定数量的交易日。"""
    dailyEndDate = (end_date - timedelta(days=1)).isoformat() if completedOnly else end_date.isoformat()
    start_date, end_date = get_trade_date_range(count, end_date)
    with redirect_stdout(StringIO()):
        login_result = bs.login()
        if login_result.error_code != "0":
            raise RuntimeError(f"Baostock 登录失败: {login_result.error_msg}")

        try:
            calendar = queryTradingCalendar(start_date, end_date)
            shanghai_turnovers = query_daily_turnovers(SHANGHAI_SYMBOL, start_date, dailyEndDate)
            shenzhen_turnovers = query_daily_turnovers(SHENZHEN_SYMBOL, start_date, dailyEndDate)
        finally:
            bs.logout()

    sharedDates = shanghai_turnovers.keys() & shenzhen_turnovers.keys()
    # 当天的日线尚未发布时，默认查询返回截至上一交易日的历史。
    if end_date == datetime.now(MARKET_TIME_ZONE).date().isoformat() and end_date not in sharedDates:
        dailyEndDate = (date.fromisoformat(end_date) - timedelta(days=1)).isoformat()
    tradingDates = sorted(day for day, isTradingDay in calendar.items() if isTradingDay and day <= dailyEndDate)[-count:]
    if len(tradingDates) < count:
        raise RuntimeError(f"Baostock 交易日历仅覆盖 {len(tradingDates)} 个交易日，少于请求的 {count} 个")
    missingDates = [day for day in tradingDates if day not in sharedDates]
    if missingDates:
        raise RuntimeError(f"Baostock 缺少交易日成交数据: {', '.join(missingDates)}")

    history = [
        {
            "date": trade_date,
            "volume": round(shanghai_turnovers[trade_date]["volume"] + shenzhen_turnovers[trade_date]["volume"]),
            "amount": round(shanghai_turnovers[trade_date]["amount"] + shenzhen_turnovers[trade_date]["amount"]),
        }
        for trade_date in tradingDates
    ]

    current = history[-1]["amount"]
    previous = history[-2]["amount"] if len(history) > 1 else current
    return {"amount": current, "difference": current - previous, "history": history, "isTradingDay": calendar[end_date]}


def main():
    parser = argparse.ArgumentParser(description="Baostock市场成交量与成交额历史")
    parser.add_argument("--count", type=int, default=60, help="需要的交易日数量")
    parser.add_argument("--end-date", type=lambda value: datetime.strptime(value, "%Y-%m-%d").date(),
                        default=datetime.now(MARKET_TIME_ZONE).date(), help="统计截止日期，格式为YYYY-MM-DD")
    parser.add_argument("--completed-only", action="store_true", help="仅统计截止日期之前的交易日")
    args = parser.parse_args()
    if args.count < 1:
        raise RuntimeError("交易日数量必须大于零")
    print(json.dumps({"status": "success", "data": build_market_turnover(args.count, args.end_date, args.completed_only)}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(json.dumps({"status": "error", "message": str(error)}, ensure_ascii=False), flush=True)
        sys.exit(1)
